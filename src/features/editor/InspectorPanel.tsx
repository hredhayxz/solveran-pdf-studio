import {
  removeAnnotation,
  beginAnnotationEdit,
  endAnnotationEdit,
  updateAnnotation,
  updateAnnotationLive,
  useEditor,
} from './store';
import type {
  Annotation,
  AnnotationStyle,
} from './types';

/**
 * Right-side inspector: per-kind property controls for the selected
 * annotation, a geometry readout, and the delete action. The owning page is
 * resolved by scanning all pages so selection survives page operations.
 */

const COLOR_SWATCHES: readonly { name: string; value: string }[] = [
  { name: 'Black', value: '#000000' },
  { name: 'Red', value: '#B3261E' },
  { name: 'Blue', value: '#0B57D0' },
  { name: 'Green', value: '#188038' },
  { name: 'Amber', value: '#F9AB00' },
];

const STAMP_PRESETS: readonly string[] = ['APPROVED', 'CONFIDENTIAL', 'DRAFT', 'FINAL'];

const SHAPE_KINDS: ReadonlySet<Annotation['kind']> = new Set([
  'pen',
  'highlighter',
  'rect',
  'ellipse',
  'line',
  'arrow',
]);

const COLORED_TEXT_KINDS: ReadonlySet<Annotation['kind']> = new Set([
  'text',
  'comment',
  'stamp',
  'link',
]);

const FONT_FAMILIES: ReadonlyArray<{ value: NonNullable<AnnotationStyle['fontFamily']>; label: string }> = [
  { value: 'helvetica', label: 'Sans (Helvetica)' },
  { value: 'times', label: 'Serif (Times)' },
  { value: 'courier', label: 'Mono (Courier)' },
];

const inputClass =
  'min-h-11 w-full rounded-md border border-outline-variant bg-surface px-3 py-2 text-sm text-on-surface';
const labelClass = 'mb-1 block text-xs font-medium uppercase tracking-wide text-on-surface-variant';

export function InspectorPanel({ onClose }: { onClose?: () => void } = {}) {
  const state = useEditor();

  let owner: { pageId: string; annotation: Annotation } | null = null;
  if (state.document && state.selectedAnnotationId) {
    for (const page of state.document.pages) {
      const found = page.annotations.find((a) => a.id === state.selectedAnnotationId);
      if (found) {
        owner = { pageId: page.id, annotation: found };
        break;
      }
    }
  }

  const closeHeader = onClose ? (
    <div className="flex items-center justify-between pb-1">
      <h2 className="text-sm font-medium text-on-surface">Properties</h2>
      <button
        type="button"
        aria-label="Close inspector"
        onClick={onClose}
        className="m3-state flex min-h-10 items-center rounded-full px-3 text-sm font-medium text-on-surface-variant"
      >
        Close
      </button>
    </div>
  ) : null;

  if (!owner || !state.document) {
    return (
      <aside
        aria-label="Inspector"
        className="flex h-full w-full flex-col gap-3 overflow-y-auto bg-surface-container-low p-4 xl:w-80 xl:border-l xl:border-outline-variant"
      >
        {closeHeader}
        <div data-testid="inspector-empty" className="text-sm text-on-surface-variant">
          <p>Select an annotation to edit its properties</p>
          {state.tool === 'stamp' && (
            <p className="mt-2">
              The Stamp tool is active — click the page to place a stamp, then pick a preset here.
            </p>
          )}
        </div>
      </aside>
    );
  }

  const { annotation, pageId } = owner;
  const style: AnnotationStyle = annotation.style ?? {};

  // Keystrokes/sliders update live (no history flood); discrete button/toggle
  // actions record one undo entry directly via `commit`.
  const patch = (partial: Partial<Annotation>): void => {
    updateAnnotationLive(pageId, annotation.id, partial);
  };
  const commit = (partial: Partial<Annotation>): void => {
    updateAnnotation(pageId, annotation.id, partial);
  };
  const patchStyle = (partial: AnnotationStyle): void => {
    patch({ style: { ...style, ...partial } });
  };
  const commitStyle = (partial: AnnotationStyle): void => {
    commit({ style: { ...style, ...partial } });
  };

  const kind = annotation.kind;
  const hasStrokeControls = SHAPE_KINDS.has(kind);
  const hasColorSwatches = hasStrokeControls || COLORED_TEXT_KINDS.has(kind);
  const strokeColor =
    style.color ??
    (kind === 'stamp' ? '#B3261E' : kind === 'link' ? '#0B57D0' : '#000000');
  const strokeWidth = style.strokeWidth ?? 2;
  const fontSize =
    style.fontSize ??
    (kind === 'stamp' ? 22 : kind === 'link' ? 12 : kind === 'comment' ? 10 : 14);
  const fontFamily = style.fontFamily ?? 'helvetica';
  const opacity = style.opacity ?? 1;

  return (
    <aside
      aria-label="Inspector"
      className="flex h-full w-full flex-col gap-4 overflow-y-auto bg-surface-container-low p-4 xl:w-80 xl:border-l xl:border-outline-variant"
    >
      {closeHeader}
      <div>
        <h2 className="text-sm font-medium text-on-surface capitalize">{kind} annotation</h2>
        <p data-testid="annotation-geometry" className="mt-1 text-xs tabular-nums text-on-surface-variant">
          {`x ${Math.round(annotation.x)} · y ${Math.round(annotation.y)} · w ${Math.round(
            annotation.width,
          )} · h ${Math.round(annotation.height)}`}
        </p>
      </div>

      {(kind === 'text' || kind === 'comment') && (
        <div>
          <label className={labelClass} htmlFor="inspector-annotation-text">
            Text
          </label>
          <textarea
            id="inspector-annotation-text"
            aria-label="Annotation text"
            rows={3}
            value={annotation.text}
            onFocus={() => beginAnnotationEdit()}
            onChange={(event) => patch({ text: event.target.value })}
            onBlur={() => endAnnotationEdit()}
            className={inputClass}
          />
        </div>
      )}

      {kind === 'text' && (
        <div>
          <label className={labelClass} htmlFor="inspector-font-family">
            Font family
          </label>
          <select
            id="inspector-font-family"
            aria-label="Font family"
            value={fontFamily}
            onChange={(event) =>
              commitStyle({
                fontFamily: event.target.value as NonNullable<AnnotationStyle['fontFamily']>,
              })
            }
            className={inputClass}
          >
            {FONT_FAMILIES.map((entry) => (
              <option key={entry.value} value={entry.value}>
                {entry.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {COLORED_TEXT_KINDS.has(kind) && (
        <div>
          <label className={labelClass} htmlFor="inspector-font-size">
            Font size ({Math.round(fontSize)} pt)
          </label>
          <input
            id="inspector-font-size"
            type="range"
            aria-label="Font size"
            min={8}
            max={72}
            step={1}
            value={fontSize}
            onPointerDown={() => beginAnnotationEdit()}
            onChange={(event) => patchStyle({ fontSize: Number(event.target.value) })}
            onPointerUp={() => endAnnotationEdit()}
            onBlur={() => endAnnotationEdit()}
            className="w-full accent-[var(--md-sys-primary)]"
          />
        </div>
      )}

      {kind === 'stamp' && (
        <div>
          <span className={labelClass}>Stamp preset</span>
          <div className="flex flex-wrap gap-2">
            {STAMP_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                aria-pressed={annotation.text === preset}
                onClick={() => commit({ text: preset })}
                className={`m3-state min-h-11 rounded-full px-3 text-sm ${
                  annotation.text === preset
                    ? 'bg-primary text-on-primary'
                    : 'bg-secondary-container text-on-secondary-container'
                }`}
              >
                {preset}
              </button>
            ))}
            <button
              type="button"
              onClick={() => commit({ text: new Date().toISOString().slice(0, 10) })}
              className="m3-state min-h-11 rounded-full bg-secondary-container px-3 text-sm text-on-secondary-container"
            >
              {new Date().toISOString().slice(0, 10)}
            </button>
          </div>
        </div>
      )}

      {kind === 'link' && (
        <div>
          <label className={labelClass} htmlFor="inspector-link-url">
            URL
          </label>
          <input
            id="inspector-link-url"
            type="url"
            aria-label="Link URL"
            value={annotation.url}
            onFocus={() => beginAnnotationEdit()}
            onChange={(event) => patch({ url: event.target.value })}
            onBlur={() => endAnnotationEdit()}
            className={inputClass}
          />
        </div>
      )}

      {kind === 'form-text' && (
        <>
          <div>
            <label className={labelClass} htmlFor="inspector-field-name">
              Field name
            </label>
            <input
              id="inspector-field-name"
              type="text"
              aria-label="Field name"
              value={annotation.name}
              onFocus={() => beginAnnotationEdit()}
              onChange={(event) => patch({ name: event.target.value })}
              onBlur={() => endAnnotationEdit()}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="inspector-field-value">
              Field value
            </label>
            <input
              id="inspector-field-value"
              type="text"
              aria-label="Field value"
              value={annotation.value ?? ''}
              onFocus={() => beginAnnotationEdit()}
              onChange={(event) => patch({ value: event.target.value })}
              onBlur={() => endAnnotationEdit()}
              className={inputClass}
            />
          </div>
        </>
      )}

      {kind === 'form-check' && (
        <label className="flex min-h-11 items-center gap-2 text-sm text-on-surface">
          <input
            type="checkbox"
            aria-label="Checked"
            checked={annotation.checked ?? false}
            onChange={(event) => commit({ checked: event.target.checked })}
            className="h-5 w-5 accent-[var(--md-sys-primary)]"
          />
          Checked
        </label>
      )}

      {(kind === 'form-radio' || kind === 'form-select') && (
        <>
          <div>
            <label className={labelClass} htmlFor="inspector-choice-name">
              Field name
            </label>
            <input
              id="inspector-choice-name"
              type="text"
              aria-label="Field name"
              value={annotation.name}
              onFocus={() => beginAnnotationEdit()}
              onChange={(event) => patch({ name: event.target.value })}
              onBlur={() => endAnnotationEdit()}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="inspector-choice-options">
              Options (one per line)
            </label>
            <textarea
              id="inspector-choice-options"
              aria-label="Field options"
              rows={3}
              value={(annotation.options ?? []).join('\n')}
              onFocus={() => beginAnnotationEdit()}
              onChange={(event) =>
                patch({
                  options: event.target.value
                    .split('\n')
                    .map((option) => option.trim())
                    .filter(Boolean),
                })
              }
              onBlur={() => endAnnotationEdit()}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="inspector-choice-selected">
              Selected
            </label>
            <select
              id="inspector-choice-selected"
              aria-label="Selected option"
              value={annotation.value ?? ''}
              onFocus={() => beginAnnotationEdit()}
              onChange={(event) => patch({ value: event.target.value })}
              onBlur={() => endAnnotationEdit()}
              className={inputClass}
            >
              <option value="">—</option>
              {(annotation.options ?? []).map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
        </>
      )}

      {hasColorSwatches && (
        <div>
          <span className={labelClass}>Color</span>
          <div className="flex flex-wrap gap-2">
            {COLOR_SWATCHES.map((swatch) => (
              <button
                key={swatch.value}
                type="button"
                aria-label={`Color: ${swatch.name}`}
                aria-pressed={strokeColor.toLowerCase() === swatch.value.toLowerCase()}
                title={`Color: ${swatch.name}`}
                onClick={() => commitStyle({ color: swatch.value })}
                style={{ backgroundColor: swatch.value }}
                className={`m3-state h-8 w-8 rounded-full ${
                  strokeColor.toLowerCase() === swatch.value.toLowerCase()
                    ? 'outline-2 outline-offset-2 outline-primary'
                    : ''
                }`}
              />
            ))}
          </div>
        </div>
      )}

      {hasStrokeControls && (
        <div>
          <label className={labelClass} htmlFor="inspector-stroke-width">
            Stroke width ({strokeWidth})
          </label>
          <input
            id="inspector-stroke-width"
            type="range"
            aria-label="Stroke width"
            min={1}
            max={12}
            step={1}
            value={strokeWidth}
            onPointerDown={() => beginAnnotationEdit()}
            onChange={(event) => patchStyle({ strokeWidth: Number(event.target.value) })}
            onPointerUp={() => endAnnotationEdit()}
            onBlur={() => endAnnotationEdit()}
            className="w-full accent-[var(--md-sys-primary)]"
          />
        </div>
      )}

      {(kind === 'signature' || kind === 'image') && (
        <div>
          <label className={labelClass} htmlFor="inspector-replace-image">
            Replace image
          </label>
          <input
            id="inspector-replace-image"
            type="file"
            accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
            aria-label="Replace image"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => commit({ dataUrl: String(reader.result) });
              reader.readAsDataURL(file);
            }}
            className="w-full text-xs text-on-surface-variant file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-secondary-container file:px-3.5 file:py-2 file:text-xs file:font-medium file:text-on-secondary-container"
          />
        </div>
      )}

      <div>
        <label className={labelClass} htmlFor="inspector-opacity">
          Opacity ({Math.round(opacity * 100)}%)
        </label>
        <input
          id="inspector-opacity"
          type="range"
          aria-label="Opacity"
          min={0.1}
          max={1}
          step={0.05}
          value={opacity}
          onPointerDown={() => beginAnnotationEdit()}
          onChange={(event) => patchStyle({ opacity: Number(event.target.value) })}
          onPointerUp={() => endAnnotationEdit()}
          onBlur={() => endAnnotationEdit()}
          className="w-full accent-[var(--md-sys-primary)]"
        />
      </div>

      <button
        type="button"
        aria-label="Delete annotation"
        onClick={() => removeAnnotation(pageId, annotation.id)}
        className="m3-state min-h-11 w-full rounded-full bg-error-container px-4 text-sm font-medium text-on-error-container"
      >
        Delete
      </button>
    </aside>
  );
}
