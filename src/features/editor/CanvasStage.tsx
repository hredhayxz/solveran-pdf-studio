import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getDocumentInfo, loadPdfjs, pdfDocumentOptions } from '../../lib/pdf/pdfDocumentService';
import {
  deriveUnrotatedDims,
  normalizeRect,
  pageToScreen,
  renderedSize,
  screenToPage,
} from './coordinates';
import type { PageDims } from './coordinates';
import {
  addAnnotation,
  addAnnotations,
  getAnnotationsFor,
  getEditorState,
  getSourceBytesFor,
  getSourcePassword,
  removeAnnotation,
  selectAnnotation,
  setError,
  setZoom,
  updateAnnotation,
  useEditor,
} from './store';
import { nextAnnotationId, normalizeRotation } from './types';
import { getPageTextItems, hitTestTextItem } from './pageTextItems';
import type { PageTextItem } from './pageTextItems';
import type { Annotation, Point, ToolId } from './types';

/**
 * Editor canvas stage: renders every editor page onto a <canvas>, drawing the
 * pdf.js raster (when a real 2D context exists) plus the annotation overlay in
 * screen space, and routes pointer events into the annotation store.
 *
 * Render pipeline per page (PageCanvas):
 * 1. The pdf.js raster of the source page is drawn by an effect ONLY when
 *    `canvas.getContext('2d')` is available — under jsdom it returns null and
 *    every paint path skips silently, so tests stay DOM-only.
 * 2. Annotations (and the live drag preview) are painted on the same canvas
 *    after the raster, mapped through `pageToScreen` so they land exactly
 *    where the export's un-rotated page-space coordinates will end up.
 *
 * Interactions mirror the export contract (exportService.ts):
 * - line/arrow draw from (x, y + height) to (x + width, y) — bottom-left start.
 * - pen/highlighter keep raw points[] plus their bbox in x/y/width/height.
 * - redact paints black, whiteout paints white.
 *
 * Live drags are held in local state (`preview`) and committed to the store
 * once, on pointerup, so undo history records one entry per gesture.
 */

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type ShapeKind = Extract<ToolId, 'rect' | 'ellipse' | 'line' | 'arrow' | 'whiteout' | 'redact'>;
type InkKind = 'pen' | 'highlighter';

/** Tools that commit a default-size box in a single click (no drag). */
const CLICK_TOOLS: ReadonlySet<ToolId> = new Set([
  'text',
  'comment',
  'stamp',
  'link',
  'form-text',
  'form-check',
  'form-radio',
  'form-select',
  'signature',
  'image',
]);

const A4_DIMS: PageDims = { width: 595.28, height: 841.89 };
const EMPTY_ANNOTATIONS: Annotation[] = [];
/** Drag-drawn box tools (the rest of the drawing tools are click commits). */
const SHAPE_TOOL_SET: ReadonlySet<ToolId> = new Set(['rect', 'ellipse', 'line', 'arrow', 'whiteout', 'redact']);

/** Fallback ink — matches exportService's rgb(0.04, 0.34, 0.82). */
const DEFAULT_INK_COLOR = '#0a57d1';
const DEFAULT_TEXT_COLOR = '#1f1f1f';
const DEFAULT_STAMP_COLOR = '#b22626';
const DEFAULT_LINK_COLOR = '#0a57d1';
const DEFAULT_FIELD_COLOR = '#444746';

/** Decoded annotation images (signature/image data URLs), shared across pages. */
const imageCache = new Map<string, HTMLImageElement>();

function devicePixelRatioCapped(): number {
  const raw = typeof window !== 'undefined' ? window.devicePixelRatio : 1;
  return Math.min(raw > 0 ? raw : 1, 2);
}

function cssColor(hex: string | undefined, fallback: string): string {
  if (!hex) return fallback;
  const raw = hex.replace('#', '');
  const expanded = raw.length === 3 ? Array.from(raw, (c) => c + c).join('') : raw;
  return /^[0-9a-fA-F]{6}$/.test(expanded) ? `#${expanded}` : fallback;
}

/** CSS stack matching a standard-font family choice. */
function cssFontFamily(family: string | undefined): string {
  if (family === 'times') return 'Times New Roman, Times, serif';
  if (family === 'courier') return 'Courier New, Courier, monospace';
  return 'Helvetica, Arial, sans-serif';
}

/** Decoded image for a data URL, or null until it has loaded. */
function getLoadedImage(dataUrl: string, onLoad: () => void): HTMLImageElement | null {
  if (!dataUrl) return null;
  const cached = imageCache.get(dataUrl);
  if (cached) return cached.complete && cached.naturalWidth > 0 ? cached : null;
  if (typeof Image !== 'function') return null; // jsdom: Image never loads.
  const image = new Image();
  image.onload = () => onLoad();
  image.src = dataUrl;
  imageCache.set(dataUrl, image);
  return null;
}

function boundingRectOfPoints(points: Point[]): Rect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function penAnnotation(id: string, kind: InkKind, points: Point[]): Annotation {
  return {
    id,
    kind,
    createdAt: Date.now(),
    ...boundingRectOfPoints(points),
    points: [...points],
  } as Annotation;
}

function shapeAnnotation(id: string, kind: ShapeKind, start: Point, end: Point): Annotation {
  return {
    id,
    kind,
    createdAt: Date.now(),
    ...normalizeRect(start, end),
    ...(kind === 'line' || kind === 'arrow'
      ? { start: { ...start }, end: { ...end } }
      : {}),
  } as Annotation;
}

function withinBounds(point: Point, annotation: Annotation): boolean {
  const padX = annotation.width < 8 ? 6 : 0;
  const padY = annotation.height < 8 ? 6 : 0;
  return (
    point.x >= annotation.x - padX &&
    point.x <= annotation.x + annotation.width + padX &&
    point.y >= annotation.y - padY &&
    point.y <= annotation.y + annotation.height + padY
  );
}

function clampToPage(x: number, y: number, width: number, height: number, dims: PageDims): Point {
  return {
    x: Math.max(0, Math.min(x, Math.max(0, dims.width - width))),
    y: Math.max(0, Math.min(y, Math.max(0, dims.height - height))),
  };
}

function isEditableTarget(target: HTMLElement): boolean {
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/** Click-committed default boxes; contents are edited later by the Inspector. */
function createClickAnnotation(tool: ToolId, point: Point, dims: PageDims): Annotation | null {
  const place = (width: number, height: number) => {
    const pos = clampToPage(point.x, point.y, width, height, dims);
    return { id: nextAnnotationId(), createdAt: Date.now(), x: pos.x, y: pos.y, width, height };
  };
  switch (tool) {
    case 'text':
      return { ...place(120, 28), kind: 'text', text: '' };
    case 'comment':
      return { ...place(120, 28), kind: 'comment', text: '' };
    case 'stamp':
      return { ...place(90, 22), kind: 'stamp', text: 'APPROVED' };
    case 'link':
      return { ...place(120, 16), kind: 'link', url: 'https://' };
    case 'form-text': {
      const box = place(120, 24);
      return {
        ...box,
        kind: 'form-text',
        name: `field-${box.id.slice(0, 8)}`,
        value: '',
      };
    }
    case 'form-check': {
      const box = place(16, 16);
      return {
        ...box,
        kind: 'form-check',
        name: `field-${box.id.slice(0, 8)}`,
        checked: false,
      };
    }
    case 'form-radio': {
      const box = place(140, 52);
      return {
        ...box,
        kind: 'form-radio',
        name: `choice-${box.id.slice(0, 8)}`,
        options: ['Option 1', 'Option 2'],
        value: '',
      };
    }
    case 'form-select': {
      const box = place(160, 24);
      return {
        ...box,
        kind: 'form-select',
        name: `select-${box.id.slice(0, 8)}`,
        options: ['Option 1', 'Option 2', 'Option 3'],
        value: 'Option 1',
      };
    }
    case 'signature':
    case 'image': {
      // 1-click reuse: the SignatureDialog stores the picked signature in
      // localStorage ('solveran-last-signature'); attach it on commit.
      let dataUrl = '';
      try {
        dataUrl = localStorage.getItem('solveran-last-signature') ?? '';
      } catch {
        dataUrl = '';
      }
      if (tool === 'signature' && !dataUrl) {
        // Without a saved signature this would place an invisible annotation.
        setError('Draw, type or upload a signature first, then click the page.');
        return null;
      }
      return { ...place(150, 60), kind: tool, dataUrl };
    }
    default:
      return null;
  }
}

interface DrawOptions {
  dims: PageDims;
  rotation: number;
  zoom: number;
  /** Called when a lazily decoded signature/image finishes loading. */
  onImageLoad: () => void;
}

/** Page-space bbox → screen-space (canvas CSS px) rect, rotation-aware. */
function screenBox(annotation: Annotation, opts: DrawOptions): Rect {
  const p1 = pageToScreen(
    { x: annotation.x, y: annotation.y },
    opts.dims,
    opts.rotation,
    opts.zoom,
  );
  const p2 = pageToScreen(
    { x: annotation.x + annotation.width, y: annotation.y + annotation.height },
    opts.dims,
    opts.rotation,
    opts.zoom,
  );
  return {
    x: Math.min(p1.x, p2.x),
    y: Math.min(p1.y, p2.y),
    width: Math.abs(p2.x - p1.x),
    height: Math.abs(p2.y - p1.y),
  };
}

function drawAnnotationOnCanvas(
  ctx: CanvasRenderingContext2D,
  annotation: Annotation,
  opts: DrawOptions,
): void {
  const style = annotation.style ?? {};
  const strokeWidth = (style.strokeWidth ?? 2) * opts.zoom;
  ctx.save();
  try {
    switch (annotation.kind) {
      case 'pen':
      case 'highlighter': {
        const highlighter = annotation.kind === 'highlighter';
        ctx.strokeStyle = cssColor(style.color, DEFAULT_INK_COLOR);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.globalAlpha = highlighter ? (style.opacity ?? 0.35) : (style.opacity ?? 1);
        ctx.lineWidth = (highlighter ? (style.strokeWidth ?? 8) * 3 : (style.strokeWidth ?? 2)) * opts.zoom;
        const points = annotation.points;
        if (points.length === 1) {
          const only = pageToScreen(points[0]!, opts.dims, opts.rotation, opts.zoom);
          ctx.beginPath();
          ctx.fillStyle = ctx.strokeStyle;
          ctx.arc(only.x, only.y, ctx.lineWidth / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          const first = pageToScreen(points[0]!, opts.dims, opts.rotation, opts.zoom);
          ctx.moveTo(first.x, first.y);
          for (let i = 1; i < points.length; i++) {
            const next = pageToScreen(points[i]!, opts.dims, opts.rotation, opts.zoom);
            ctx.lineTo(next.x, next.y);
          }
          ctx.stroke();
        }
        break;
      }
      case 'rect': {
        const box = screenBox(annotation, opts);
        ctx.strokeStyle = cssColor(style.color, DEFAULT_INK_COLOR);
        ctx.globalAlpha = style.opacity ?? 1;
        ctx.lineWidth = strokeWidth;
        ctx.strokeRect(box.x, box.y, box.width, box.height);
        break;
      }
      case 'ellipse': {
        const box = screenBox(annotation, opts);
        ctx.strokeStyle = cssColor(style.color, DEFAULT_INK_COLOR);
        ctx.globalAlpha = style.opacity ?? 1;
        ctx.lineWidth = strokeWidth;
        ctx.beginPath();
        ctx.ellipse(
          box.x + box.width / 2,
          box.y + box.height / 2,
          Math.max(box.width / 2, 0.5),
          Math.max(box.height / 2, 0.5),
          0,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
        break;
      }
      case 'line':
      case 'arrow': {
        const startPt = annotation.start ?? { x: annotation.x, y: annotation.y + annotation.height };
        const endPt = annotation.end ?? { x: annotation.x + annotation.width, y: annotation.y };
        const start = pageToScreen(startPt, opts.dims, opts.rotation, opts.zoom);
        const end = pageToScreen(endPt, opts.dims, opts.rotation, opts.zoom);
        ctx.strokeStyle = cssColor(style.color, DEFAULT_INK_COLOR);
        ctx.globalAlpha = style.opacity ?? 1;
        ctx.lineWidth = strokeWidth;
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();
        if (annotation.kind === 'arrow' && Math.hypot(end.x - start.x, end.y - start.y) > 0) {
          const angle = Math.atan2(end.y - start.y, end.x - start.x);
          const head = 10 * opts.zoom;
          for (const spread of [Math.PI * 0.85, -Math.PI * 0.85]) {
            ctx.beginPath();
            ctx.moveTo(end.x, end.y);
            ctx.lineTo(end.x + Math.cos(angle + spread) * head, end.y + Math.sin(angle + spread) * head);
            ctx.stroke();
          }
        }
        break;
      }
      case 'whiteout':
      case 'redact': {
        const box = screenBox(annotation, opts);
        ctx.globalAlpha = 1;
        ctx.fillStyle = annotation.kind === 'whiteout' ? '#ffffff' : '#000000';
        ctx.fillRect(box.x, box.y, box.width, box.height);
        break;
      }
      case 'text':
      case 'comment': {
        const fontSize = style.fontSize ?? (annotation.kind === 'comment' ? 10 : 14);
        const isPlaceholder = annotation.text.trim() === '';
        ctx.fillStyle = isPlaceholder ? '#747775' : cssColor(style.color, DEFAULT_TEXT_COLOR);
        ctx.globalAlpha = isPlaceholder ? 0.8 : (style.opacity ?? 1);
        ctx.font = `${fontSize * opts.zoom}px ${cssFontFamily(style.fontFamily)}`;
        ctx.textBaseline = 'alphabetic';
        const displayText = isPlaceholder
          ? (annotation.kind === 'comment' ? 'Comment…' : 'Type in Inspector…')
          : annotation.text;
        let baseline = annotation.y + annotation.height - fontSize;
        for (const line of displayText.split('\n')) {
          const at = pageToScreen({ x: annotation.x, y: baseline }, opts.dims, opts.rotation, opts.zoom);
          ctx.fillText(line, at.x, at.y);
          baseline -= fontSize * 1.3;
        }
        break;
      }
      case 'stamp': {
        const color = cssColor(style.color, DEFAULT_STAMP_COLOR);
        const fontSize = style.fontSize ?? 22;
        const box = screenBox(annotation, opts);
        ctx.globalAlpha = style.opacity ?? 1;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2 * opts.zoom;
        ctx.strokeRect(box.x, box.y, box.width, box.height);
        ctx.fillStyle = color;
        ctx.font = `${fontSize * opts.zoom}px Helvetica, Arial, sans-serif`;
        ctx.textBaseline = 'alphabetic';
        const at = pageToScreen(
          { x: annotation.x + 8, y: annotation.y + annotation.height / 2 - fontSize / 2.6 },
          opts.dims,
          opts.rotation,
          opts.zoom,
        );
        ctx.fillText(annotation.text, at.x, at.y);
        break;
      }
      case 'signature':
      case 'image': {
        const image = getLoadedImage(annotation.dataUrl, opts.onImageLoad);
        if (!image) break;
        const box = screenBox(annotation, opts);
        ctx.globalAlpha = style.opacity ?? 1;
        ctx.drawImage(image, box.x, box.y, box.width, box.height);
        break;
      }
      case 'link': {
        const fontSize = (style.fontSize ?? 12) * opts.zoom;
        ctx.globalAlpha = style.opacity ?? 1;
        ctx.fillStyle = cssColor(style.color, DEFAULT_LINK_COLOR);
        ctx.font = `${fontSize}px Helvetica, Arial, sans-serif`;
        ctx.textBaseline = 'alphabetic';
        const at = pageToScreen({ x: annotation.x, y: annotation.y }, opts.dims, opts.rotation, opts.zoom);
        ctx.fillText(annotation.url, at.x, at.y);
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = Math.max(1, opts.zoom);
        ctx.beginPath();
        ctx.moveTo(at.x, at.y + 2);
        ctx.lineTo(at.x + ctx.measureText(annotation.url).width, at.y + 2);
        ctx.stroke();
        break;
      }
      case 'form-text': {
        const box = screenBox(annotation, opts);
        ctx.globalAlpha = style.opacity ?? 1;
        ctx.strokeStyle = DEFAULT_FIELD_COLOR;
        ctx.lineWidth = Math.max(1, opts.zoom);
        ctx.strokeRect(box.x, box.y, box.width, box.height);
        if (annotation.value) {
          ctx.fillStyle = DEFAULT_TEXT_COLOR;
          ctx.font = `${12 * opts.zoom}px Helvetica, Arial, sans-serif`;
          ctx.textBaseline = 'alphabetic';
          const at = pageToScreen(
            { x: annotation.x + 3, y: annotation.y + annotation.height - 4 },
            opts.dims,
            opts.rotation,
            opts.zoom,
          );
          ctx.fillText(annotation.value, at.x, at.y);
        }
        break;
      }
      case 'form-check': {
        const box = screenBox(annotation, opts);
        ctx.globalAlpha = style.opacity ?? 1;
        ctx.strokeStyle = DEFAULT_FIELD_COLOR;
        ctx.lineWidth = Math.max(1, opts.zoom);
        ctx.strokeRect(box.x, box.y, box.width, box.height);
        if (annotation.checked) {
          ctx.fillStyle = DEFAULT_FIELD_COLOR;
          const inset = Math.max(2, box.width * 0.2);
          ctx.fillRect(
            box.x + inset,
            box.y + inset,
            Math.max(box.width - inset * 2, 0),
            Math.max(box.height - inset * 2, 0),
          );
        }
        break;
      }
      case 'form-radio': {
        const box = screenBox(annotation, opts);
        ctx.globalAlpha = style.opacity ?? 1;
        ctx.strokeStyle = DEFAULT_FIELD_COLOR;
        ctx.fillStyle = DEFAULT_FIELD_COLOR;
        ctx.lineWidth = Math.max(1, opts.zoom);
        const options = annotation.options ?? [];
        const rowHeight = options.length > 0 ? box.height / options.length : box.height;
        options.forEach((option, index) => {
          const centreY = box.y + rowHeight * index + rowHeight / 2;
          const radius = Math.min(6, rowHeight / 2 - 1);
          ctx.beginPath();
          ctx.arc(box.x + radius + 1, centreY, Math.max(radius, 1), 0, Math.PI * 2);
          ctx.stroke();
          if (annotation.value === option) {
            ctx.beginPath();
            ctx.arc(box.x + radius + 1, centreY, Math.max(radius / 2, 1), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.font = `${9 * opts.zoom}px Helvetica, Arial, sans-serif`;
          ctx.textBaseline = 'middle';
          ctx.fillText(option, box.x + radius * 2 + 6, centreY);
        });
        break;
      }
      case 'form-select': {
        const box = screenBox(annotation, opts);
        ctx.globalAlpha = style.opacity ?? 1;
        ctx.strokeStyle = DEFAULT_FIELD_COLOR;
        ctx.fillStyle = DEFAULT_TEXT_COLOR;
        ctx.lineWidth = Math.max(1, opts.zoom);
        ctx.strokeRect(box.x, box.y, box.width, box.height);
        ctx.font = `${10 * opts.zoom}px Helvetica, Arial, sans-serif`;
        ctx.textBaseline = 'middle';
        ctx.fillText(annotation.value ?? '', box.x + 4, box.y + box.height / 2);
        // Chevron
        ctx.beginPath();
        ctx.moveTo(box.x + box.width - 12, box.y + box.height / 2 - 2);
        ctx.lineTo(box.x + box.width - 8, box.y + box.height / 2 + 3);
        ctx.lineTo(box.x + box.width - 4, box.y + box.height / 2 - 2);
        ctx.stroke();
        break;
      }

    }
  } finally {
    ctx.restore();
  }
}

interface ActiveDrag {
  startPage: Point;
  /** Tool captured at pointerdown (the active tool may change mid-drag). */
  kind: ToolId;
  previewId: string;
  /** Select-drag: the annotation being moved (preview carries the same id). */
  original?: Annotation;
  /** Pen/highlighter accumulation in page space. */
  penPoints?: Point[];
}

export function PageCanvas({ pageId, dims }: { pageId: string; dims: PageDims }) {
  const state = useEditor();
  const { zoom, tool } = state;
  const page = state.document?.pages.find((candidate) => candidate.id === pageId) ?? null;
  const rotation = page?.rotation ?? 0;
  const annotations = page?.annotations ?? EMPTY_ANNOTATIONS;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rasterRef = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef<() => void>(() => undefined);
  const dragRef = useRef<ActiveDrag | null>(null);
  const [preview, setPreview] = useState<Annotation | null>(null);
  /**
   * Image tool: clicking the page opens a file picker and places the chosen
   * image at that point, instead of dropping an invisible empty box the user
   * has to discover how to fill.
   */
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const pendingImagePoint = useRef<Point | null>(null);

  const size = renderedSize(dims, rotation, zoom);
  const dpr = devicePixelRatioCapped();

  /** Redraw trigger: any content or viewport change bumps this string. */
  const annotationsSignature = useMemo(() => JSON.stringify(annotations), [annotations]);

  const source = page?.source ?? null;
  // Includes the document id: two different PDFs with the same page layout
  // must never share a cached text layer.
  const sourceKey = source
    ? `${state.document?.id ?? 0}:${source.kind}:${source.pageIndex}:${source.docIndex ?? -1}`
    : 'none';

  /**
   * Text already on the page, resolved once per source page. Pointer-down
   * with the text tool hit-tests these boxes so clicking real text edits it
   * instead of dropping an empty box on top.
   */
  const [textItems, setTextItems] = useState<PageTextItem[] | null>(null);
  useEffect(() => {
    if (!source || source.kind === 'blank') {
      setTextItems(null);
      return;
    }
    const resolved = getSourceBytesFor(source);
    if (!resolved) return;
    let cancelled = false;
    void getPageTextItems(
      sourceKey,
      resolved.bytes,
      resolved.pageIndex,
      getSourcePassword() ?? undefined,
    ).then((items) => {
      if (!cancelled) setTextItems(items);
    });
    return () => {
      cancelled = true;
    };
  }, [sourceKey]);

  drawRef.current = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return; // jsdom / headless: no 2D backend, stay DOM-only.
    const ratio = devicePixelRatioCapped();
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, size.width, size.height);
    if (page?.source.kind === 'blank') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size.width, size.height);
    } else if (rasterRef.current) {
      ctx.drawImage(rasterRef.current, 0, 0, size.width, size.height);
    }
    // The live preview replaces its committed twin (select-drag) or joins the
    // list (fresh strokes); nothing here touches the store.
    const settled = preview ? annotations.filter((a) => a.id !== preview.id) : annotations;
    const items = preview ? [...settled, preview] : settled;
    const options: DrawOptions = {
      dims,
      rotation,
      zoom,
      onImageLoad: () => drawRef.current(),
    };
    for (const annotation of items) {
      drawAnnotationOnCanvas(ctx, annotation, options);
      if (annotation.id === state.selectedAnnotationId) {
        const box = screenBox(annotation, options);
        ctx.save();
        ctx.strokeStyle = '#0b57d0';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(box.x - 2, box.y - 2, Math.max(box.width + 4, 16), Math.max(box.height + 4, 16));
        ctx.restore();
      }
    }
  };

  useEffect(() => {
    drawRef.current();
  }, [annotationsSignature, preview, rotation, zoom, size.width, size.height, state.selectedAnnotationId]);

  // pdf.js raster — best-effort and skipped entirely without a 2D backend.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !source || source.kind === 'blank') return;
    if (!canvas.getContext('2d')) return;
    let cancelled = false;
    void (async () => {
      try {
        const resolved = getSourceBytesFor(source);
        if (!resolved || cancelled) return;
        const pdfjs = await loadPdfjs();
        if (cancelled) return;
        const password = getSourcePassword() ?? undefined;
        // pdf.js v6 exposes teardown on the loading task, not the proxy.
        const task = pdfjs.getDocument(pdfDocumentOptions(resolved.bytes, password));
        try {
          if (cancelled) return;
          const doc = await task.promise;
          const pdfPage = await doc.getPage(resolved.pageIndex + 1);
          // `rotation` is the TOTAL (intrinsic /Rotate + user extra) and
          // replaces pdf.js's default — never add the intrinsic again.
          const viewport = pdfPage.getViewport({
            scale: zoom * devicePixelRatioCapped(),
            rotation: normalizeRotation(rotation),
          });
          // Render offscreen so the annotation overlay stays layered on top
          // once the raster is ready.
          const offscreen = document.createElement('canvas');
          offscreen.width = Math.max(1, Math.round(viewport.width));
          offscreen.height = Math.max(1, Math.round(viewport.height));
          const offCtx = offscreen.getContext('2d');
          if (!offCtx || cancelled) return;
          await pdfPage
            .render({ canvas: offscreen, canvasContext: offCtx, viewport } as Parameters<typeof pdfPage.render>[0])
            .promise;
          if (cancelled) return;
          rasterRef.current = offscreen;
          drawRef.current();
        } finally {
          await task.destroy().catch(() => undefined);
        }
      } catch {
        // A failed raster degrades to annotation-only paint; never throw at paint time.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sourceKey, zoom, rotation]);

  // Delete/Backspace removes the selected annotation. Only the page that owns
  // the selection acts, so multi-page mounts record a single history entry.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      if (event.target instanceof HTMLElement && isEditableTarget(event.target)) return;
      const selectedId = getEditorState().selectedAnnotationId;
      if (!selectedId) return;
      if (!getAnnotationsFor(pageId).some((a) => a.id === selectedId)) return;
      event.preventDefault();
      removeAnnotation(pageId, selectedId);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pageId]);

  const pointerToPage = (event: React.PointerEvent<HTMLCanvasElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    return screenToPage(
      { x: event.clientX - rect.left, y: event.clientY - rect.top },
      dims,
      rotation,
      zoom,
    );
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // jsdom / no active pointer: capture is a nicety, not a requirement.
    }
    const pagePoint = pointerToPage(event);

    if (tool === 'select') {
      for (let i = annotations.length - 1; i >= 0; i--) {
        const candidate = annotations[i]!;
        if (withinBounds(pagePoint, candidate)) {
          selectAnnotation(candidate.id);
          dragRef.current = { startPage: pagePoint, kind: tool, previewId: candidate.id, original: candidate };
          return;
        }
      }
      selectAnnotation(null);
      return;
    }

    // Editing text that is already on the page: lay a whiteout over the run
    // and put an editable copy of the same string on top of it. Both land in
    // one history entry.
    if (tool === 'text' && textItems && textItems.length > 0) {
      const hit = hitTestTextItem(textItems, pagePoint);
      if (hit) {
        const pad = Math.max(1, hit.fontSize * 0.15);
        const whiteout: Annotation = {
          id: nextAnnotationId(),
          kind: 'whiteout',
          createdAt: Date.now(),
          x: hit.x - pad,
          y: hit.y - pad,
          width: hit.width + pad * 2,
          height: hit.height + pad * 2,
        } as Annotation;
        const editable: Annotation = {
          id: nextAnnotationId(),
          kind: 'text',
          createdAt: Date.now(),
          x: hit.x,
          y: hit.y,
          width: hit.width,
          height: hit.height,
          text: hit.text,
          style: {
            fontSize: hit.fontSize,
            fontFamily: hit.fontFamily,
            ...(hit.color ? { color: hit.color } : {}),
          },
        } as Annotation;
        addAnnotations(pageId, [whiteout, editable]);
        return;
      }
    }

    if (tool === 'image') {
      pendingImagePoint.current = pagePoint;
      imageInputRef.current?.click();
      return;
    }

    if (CLICK_TOOLS.has(tool)) {
      const annotation = createClickAnnotation(tool, pagePoint, dims);
      if (annotation) addAnnotation(pageId, annotation);
      return;
    }

    // Drag tools open a local preview; the store only sees the final commit.
    const previewId = nextAnnotationId();
    if (tool === 'pen' || tool === 'highlighter') {
      const penPoints = [pagePoint];
      dragRef.current = { startPage: pagePoint, kind: tool, previewId, penPoints };
      setPreview(penAnnotation(previewId, tool, penPoints));
      return;
    }
    if (SHAPE_TOOL_SET.has(tool)) {
      dragRef.current = { startPage: pagePoint, kind: tool, previewId };
      setPreview(shapeAnnotation(previewId, tool as ShapeKind, pagePoint, pagePoint));
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const pagePoint = pointerToPage(event);

    if (drag.original) {
      const dx = pagePoint.x - drag.startPage.x;
      const dy = pagePoint.y - drag.startPage.y;
      const original = drag.original;
      if (original.kind === 'pen' || original.kind === 'highlighter') {
        setPreview({
          ...original,
          x: original.x + dx,
          y: original.y + dy,
          points: original.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
        } as Annotation);
      } else if (original.kind === 'line' || original.kind === 'arrow') {
        setPreview({
          ...original,
          x: original.x + dx,
          y: original.y + dy,
          ...(original.start ? { start: { x: original.start.x + dx, y: original.start.y + dy } } : {}),
          ...(original.end ? { end: { x: original.end.x + dx, y: original.end.y + dy } } : {}),
        } as Annotation);
      } else {
        setPreview({ ...original, x: original.x + dx, y: original.y + dy } as Annotation);
      }
      return;
    }

    if (drag.penPoints) {
      drag.penPoints.push(pagePoint);
      setPreview(penAnnotation(drag.previewId, drag.kind as InkKind, drag.penPoints));
      return;
    }
    if (SHAPE_TOOL_SET.has(drag.kind)) {
      setPreview(shapeAnnotation(drag.previewId, drag.kind as ShapeKind, drag.startPage, pagePoint));
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    const pagePoint = pointerToPage(event);

    if (drag.original) {
      // Select-drag: one history entry with the final position.
      const dx = pagePoint.x - drag.startPage.x;
      const dy = pagePoint.y - drag.startPage.y;
      const original = drag.original;
      if (dx !== 0 || dy !== 0) {
        const patch =
          original.kind === 'pen' || original.kind === 'highlighter'
            ? {
                x: original.x + dx,
                y: original.y + dy,
                points: original.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
              }
            : original.kind === 'line' || original.kind === 'arrow'
              ? {
                  x: original.x + dx,
                  y: original.y + dy,
                  ...(original.start ? { start: { x: original.start.x + dx, y: original.start.y + dy } } : {}),
                  ...(original.end ? { end: { x: original.end.x + dx, y: original.end.y + dy } } : {}),
                }
              : { x: original.x + dx, y: original.y + dy };
        updateAnnotation(pageId, original.id, patch);
      }
      setPreview(null);
      return;
    }

    if (drag.penPoints) {
      if (drag.penPoints.length >= 2) {
        addAnnotation(pageId, penAnnotation(drag.previewId, drag.kind as InkKind, drag.penPoints));
      }
    } else if (SHAPE_TOOL_SET.has(drag.kind)) {
      addAnnotation(pageId, shapeAnnotation(drag.previewId, drag.kind as ShapeKind, drag.startPage, pagePoint));
    }
    setPreview(null);
  };

  const handleImagePicked = (event: React.ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = '';
    const point = pendingImagePoint.current;
    pendingImagePoint.current = null;
    if (!file || !point) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      if (!dataUrl.startsWith('data:image/')) return;
      const image = new Image();
      image.onload = () => {
        // Keep the aspect ratio, give tiny images a usable size, and clamp inside page bounds.
        const width = Math.min(240, Math.max(120, image.naturalWidth || 120));
        const height =
          width * ((image.naturalHeight || 120) / (image.naturalWidth || 120));
        const pos = clampToPage(point.x, point.y - height, width, height, dims);
        addAnnotation(pageId, {
          id: nextAnnotationId(),
          kind: 'image',
          createdAt: Date.now(),
          x: pos.x,
          y: pos.y,
          width,
          height,
          dataUrl,
        } as Annotation);
      };
      image.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  if (!page) return null;

  return (
    <>
    <input
      ref={imageInputRef}
      type="file"
      accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
      className="sr-only"
      aria-hidden="true"
      tabIndex={-1}
      data-testid="page-image-input"
      onChange={handleImagePicked}
    />
    <canvas
      ref={canvasRef}
      data-testid="page-canvas"
      data-page-id={pageId}
      className="block touch-none rounded-[var(--md-shape-md)] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.3)]"
      style={{ width: `${size.width}px`, height: `${size.height}px` }}
      width={Math.max(1, Math.round(size.width * dpr))}
      height={Math.max(1, Math.round(size.height * dpr))}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    />
    </>
  );
}

export function CanvasStage() {
  const state = useEditor();
  const document = state.document;
  const [dimsByPageId, setDimsByPageId] = useState<Record<string, PageDims>>({});

  // Page geometry lives in the source documents, not the editor state — load
  // it once per page set (blank pages inherit their neighbor's size, like the
  // export pipeline does).
  const pagesKey = document
    ? document.pages
        .map((page) => `${page.id}:${page.source.kind}:${page.source.pageIndex}:${page.source.docIndex ?? -1}`)
        .join('|')
    : '';

  useEffect(() => {
    if (!document) {
      setDimsByPageId({});
      return;
    }
    let cancelled = false;
    void (async () => {
      const next: Record<string, PageDims> = {};
      const infoCache = new Map<string, Awaited<ReturnType<typeof getDocumentInfo>> | null>();
      let previous: PageDims | null = null;
      for (const page of document.pages) {
        const resolved = getSourceBytesFor(page.source);
        let dims: PageDims | null = null;
        if (resolved) {
          const key = `${page.source.kind}:${page.source.docIndex ?? 'primary'}`;
          if (!infoCache.has(key)) {
            infoCache.set(
              key,
              await getDocumentInfo(resolved.bytes, getSourcePassword() ?? undefined).catch(() => null),
            );
          }
          if (cancelled) return;
          const size = infoCache.get(key)?.pageSizes[page.source.pageIndex];
          if (size) {
            // pdf.js reports ROTATED dims — store the UN-ROTATED size the
            // coordinate math and export pipeline expect.
            dims = deriveUnrotatedDims(
              { width: size.width, height: size.height },
              size.rotation,
            );
          }
        }
        dims ??= previous ?? A4_DIMS;
        next[page.id] = dims;
        previous = dims;
      }
      if (!cancelled) setDimsByPageId(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [document, pagesKey]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const fitToken = state.fitToken;
  /** Document signature already offered the automatic fit pass. */
  const autoFittedRef = useRef<string | null>(null);
  /** Zoom value this stage chose itself; null once the user takes over. */
  const autoZoomRef = useRef<number | null>(null);

  const stageWidth = useMemo((): number => {
    const activePage =
      document?.pages.find((candidate) => candidate.id === state.selectedPageId) ??
      document?.pages[0];
    if (!activePage) return 0;
    const rawDims = dimsByPageId[activePage.id];
    return rawDims ? renderedSize(rawDims, activePage.rotation, 1).width : 0;
  }, [document, state.selectedPageId, dimsByPageId]);

  const fitToWidth = useCallback((): void => {
    const container = containerRef.current;
    if (!container || stageWidth <= 0) return;
    const available = container.clientWidth - 32; // px-4 padding both sides
    if (available <= 0) return;
    const targetZoom = Math.min(4, Math.max(0.25, Math.round((available / stageWidth) * 100) / 100));
    autoZoomRef.current = targetZoom;
    setZoom(targetZoom);
  }, [stageWidth]);

  /**
   * Fit-to-width. An explicit "Fit width" click always wins and runs once per
   * token increment. Failing that, a document whose first page is wider than
   * the viewport is fitted once when it opens.
   */
  const handledFitTokenRef = useRef(fitToken);
  useEffect(() => {
    if (!fitToken || fitToken === handledFitTokenRef.current) return;
    handledFitTokenRef.current = fitToken;
    fitToWidth();
  }, [fitToken, fitToWidth]);

  useEffect(() => {
    if (!document || stageWidth <= 0) return;
    if (autoFittedRef.current === pagesKey) return;
    autoFittedRef.current = pagesKey;
    const container = containerRef.current;
    if (!container) return;
    const available = container.clientWidth - 32;
    if (available > 0 && stageWidth > available) fitToWidth();
  }, [document, stageWidth, pagesKey, fitToWidth]);

  /**
   * Keep an auto-fitted page fitting when the stage changes size (phone
   * rotation, window resize, split view) — but never fight a zoom the user
   * set. We only adjust while the current zoom is still the default 100% or
   * the value we chose ourselves.
   */
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !document || stageWidth <= 0) return;
    // jsdom has no ResizeObserver; the fit pass still runs on open and on the
    // explicit button, so a missing observer only costs the resize follow-up.
    if (typeof ResizeObserver === 'undefined') return;
    const handleResize = (): void => {
      const zoomNow = getEditorState().zoom;
      const mine = autoZoomRef.current;
      const isAuto = zoomNow === 1 || (mine !== null && zoomNow === mine);
      if (!isAuto) {
        autoZoomRef.current = null; // the user has taken over
        return;
      }
      const available = container.clientWidth - 32;
      if (available <= 0 || stageWidth <= 0) return;
      if (stageWidth > available) {
        fitToWidth();
      } else if (mine !== null) {
        autoZoomRef.current = null;
        setZoom(1);
      }
    };
    const observer = new ResizeObserver(handleResize);
    observer.observe(container);
    return () => observer.disconnect();
  }, [document, stageWidth, fitToWidth]);

  if (!document) return null;

  return (
    <div
      ref={containerRef}
      data-testid="canvas-stage"
      className="h-full overflow-auto bg-surface-container-highest px-4 pb-6 pt-16 xl:pt-4"
    >
      <div className="flex flex-col items-center gap-4">
        {document.pages.map((page) => (
          <PageCanvas
            key={page.id}
            pageId={page.id}
            dims={dimsByPageId[page.id] ?? A4_DIMS}
          />
        ))}
      </div>
    </div>
  );
}
