import { useState } from 'react';
import { ToolAlert, ToolButton, ToolInput, ToolResults, ToolSelect, ToolToggle, FilePicker } from './ui';
import { useToolRun } from './run';
import {
  runExtract,
  runImagesToPdf,
  runOcrSearchable,
  runPageNumbers,
  runPdfToImages,
  runWatermark,
} from './actions';
import type { PageNumberOptions } from '../../lib/pdf/types';
import type { ImageFormat } from '../../lib/convert/imageExportService';
import type { PageSizePreset } from '../../lib/convert/imageImportService';
import type { PickedFile } from './ui';

/**
 * Convert & stamp tools: build a PDF from images, extract pages, and stamp
 * watermarks or page numbers. Every output is produced locally.
 */

const PDF_ACCEPT = 'application/pdf,.pdf';
const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp';

export function ImagesToPdfPanel() {
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [pageSize, setPageSize] = useState<PageSizePreset>('a4');
  const [orientation, setOrientation] = useState<'auto' | 'portrait' | 'landscape'>('auto');
  const [margin, setMargin] = useState('24');
  const { outputs, error, busy, run, reset, save } = useToolRun();

  const handleFiles = (next: PickedFile[]): void => {
    setFiles(next);
    reset();
  };

  return (
    <form
      className="flex flex-col gap-5"
      aria-label="Images to PDF"
      onSubmit={(event) => {
        event.preventDefault();
        void run(() =>
          runImagesToPdf(
            files.map((file) => ({ name: file.name, bytes: file.bytes })),
            {
              pageSize,
              orientation,
              margin: Math.max(0, Number.parseInt(margin, 10) || 0),
            },
          ),
        );
      }}
    >
      <FilePicker
        files={files}
        onFiles={handleFiles}
        accept={IMAGE_ACCEPT}
        multiple
        label="Add PNG, JPG or WebP images"
        hint="One image per page, in the order listed"
      />
      <ToolSelect
        label="Page size"
        value={pageSize}
        onChange={(value) => setPageSize(value)}
        options={[
          { value: 'a4', label: 'A4' },
          { value: 'letter', label: 'US Letter' },
          { value: 'fit', label: 'Fit to each image' },
        ]}
      />
      {pageSize !== 'fit' && (
        <ToolSelect
          label="Orientation"
          value={orientation}
          onChange={(value) => setOrientation(value)}
          options={[
            { value: 'auto', label: 'Auto — match each image' },
            { value: 'portrait', label: 'Portrait' },
            { value: 'landscape', label: 'Landscape' },
          ]}
        />
      )}
      <ToolInput
        label="Margin (points)"
        type="number"
        min={0}
        value={margin}
        onChange={setMargin}
        hint="72 points = 1 inch. 24 pt is about 8 mm."
      />
      {error && <ToolAlert>{error}</ToolAlert>}
      <ToolResults outputs={outputs} onDownload={save} />
      <ToolButton
        type="submit"
        disabled={files.length === 0 || busy}
        data-testid="images-to-pdf-run"
      >
        {busy ? 'Building PDF…' : 'Create PDF from images'}
      </ToolButton>
    </form>
  );
}

export function PdfToImagesPanel() {
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [format, setFormat] = useState<ImageFormat>('png');
  const [scale, setScale] = useState<'1' | '2' | '3'>('2');
  const [ranges, setRanges] = useState('');
  const [password, setPassword] = useState('');
  const { outputs, error, busy, run, reset, save } = useToolRun();
  const file = files[0];

  const handleFiles = (next: PickedFile[]): void => {
    setFiles(next);
    reset();
  };

  return (
    <form
      className="flex flex-col gap-5"
      aria-label="PDF to Images"
      onSubmit={(event) => {
        event.preventDefault();
        if (!file) return;
        void run(() =>
          runPdfToImages(file, {
            format,
            scale: Number.parseInt(scale, 10) || 2,
            ranges,
            ...(password.trim() ? { password: password.trim() } : {}),
          }),
        );
      }}
    >
      <FilePicker
        files={files}
        onFiles={handleFiles}
        accept={PDF_ACCEPT}
        label="Choose a PDF to export as images"
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <ToolSelect
          label="Image format"
          value={format}
          onChange={(value) => setFormat(value)}
          options={[
            { value: 'png', label: 'PNG — lossless, crisp text' },
            { value: 'jpeg', label: 'JPEG — smaller file size' },
          ]}
        />
        <ToolSelect
          label="Resolution"
          value={scale}
          onChange={(value) => setScale(value)}
          options={[
            { value: '1', label: 'Standard — 72 DPI (1×)' },
            { value: '2', label: 'High — 144 DPI (2×)' },
            { value: '3', label: 'Print — 216 DPI (3×)' },
          ]}
        />
      </div>
      <ToolInput
        label="Pages (optional)"
        value={ranges}
        onChange={setRanges}
        placeholder="Leave empty for every page — e.g. 1-3, 5"
        hint="Pages are packaged into a single ZIP archive in the order listed."
        data-testid="pdf-to-images-ranges"
      />
      <ToolInput
        label="Open password (if encrypted)"
        type="password"
        value={password}
        onChange={setPassword}
        placeholder="Leave empty if unlocked"
      />
      {error && <ToolAlert>{error}</ToolAlert>}
      <ToolResults outputs={outputs} onDownload={save} />
      <ToolButton type="submit" disabled={!file || busy} data-testid="pdf-to-images-run">
        {busy ? 'Rendering images…' : 'Export images (ZIP)'}
      </ToolButton>
    </form>
  );
}

const POSITIONS: ReadonlyArray<{ value: PageNumberOptions['position']; label: string }> = [
  { value: 'bottom-center', label: 'Bottom center' },
  { value: 'bottom-right', label: 'Bottom right' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'top-center', label: 'Top center' },
  { value: 'top-right', label: 'Top right' },
];

export function PageNumbersPanel() {
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [position, setPosition] = useState<PageNumberOptions['position']>('bottom-center');
  const [template, setTemplate] = useState('Page {n} of {total}');
  const [startAt, setStartAt] = useState('1');
  const { outputs, error, busy, run, reset, save } = useToolRun();
  const file = files[0];

  const handleFiles = (next: PickedFile[]): void => {
    setFiles(next);
    reset();
  };

  return (
    <form
      className="flex flex-col gap-5"
      aria-label="Add page numbers"
      onSubmit={(event) => {
        event.preventDefault();
        if (!file) return;
        void run(() =>
          runPageNumbers(file, {
            position,
            template,
            startAt: Math.max(1, Number.parseInt(startAt, 10) || 1),
          }),
        );
      }}
    >
      <FilePicker files={files} onFiles={handleFiles} accept={PDF_ACCEPT} label="Choose a PDF to number" />
      <ToolSelect
        label="Position"
        value={position}
        onChange={(value) => setPosition(value)}
        options={POSITIONS}
      />
      <ToolInput
        label="Format"
        value={template}
        onChange={setTemplate}
        hint="Use {n} for the page number and {total} for the page count."
      />
      <ToolInput
        label="Start numbering at"
        type="number"
        min={1}
        value={startAt}
        onChange={setStartAt}
      />
      {error && <ToolAlert>{error}</ToolAlert>}
      <ToolResults outputs={outputs} onDownload={save} />
      <ToolButton type="submit" disabled={!file || busy} data-testid="page-numbers-run">
        {busy ? 'Numbering…' : 'Add page numbers'}
      </ToolButton>
    </form>
  );
}

export function WatermarkPanel() {
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [mode, setMode] = useState<'text' | 'image'>('text');
  const [text, setText] = useState('CONFIDENTIAL');
  const [angle, setAngle] = useState('45');
  const [opacity, setOpacity] = useState('25');
  const [fontSize, setFontSize] = useState('48');
  const [allPages, setAllPages] = useState(true);
  const [imageFiles, setImageFiles] = useState<PickedFile[]>([]);
  const [imageScale, setImageScale] = useState('40');
  const { outputs, error, busy, run, reset, save } = useToolRun();
  const file = files[0];
  const image = imageFiles[0];

  const handleFiles = (next: PickedFile[]): void => {
    setFiles(next);
    reset();
  };

  return (
    <form
      className="flex flex-col gap-5"
      aria-label="Watermark PDF"
      onSubmit={(event) => {
        event.preventDefault();
        if (!file) return;
        const common = {
          text,
          angle: Number.parseInt(angle, 10) || 0,
          opacity: Math.min(1, Math.max(0, (Number.parseInt(opacity, 10) || 0) / 100)),
          fontSize: Math.max(6, Number.parseInt(fontSize, 10) || 48),
          allPages,
        };
        void run(() =>
          runWatermark(file, {
            ...common,
            ...(mode === 'image' && image
              ? {
                  image: {
                    bytes: image.bytes,
                    scale: Math.min(1, Math.max(0.05, (Number.parseInt(imageScale, 10) || 40) / 100)),
                  },
                }
              : {}),
          }),
        );
      }}
    >
      <FilePicker files={files} onFiles={handleFiles} accept={PDF_ACCEPT} label="Choose a PDF to watermark" />

      <ToolSelect
        label="Watermark type"
        value={mode}
        onChange={(value) => setMode(value)}
        options={[
          { value: 'text', label: 'Text' },
          { value: 'image', label: 'Image (PNG, JPEG or WebP)' },
        ]}
      />

      {mode === 'text' ? (
        <ToolInput
          label="Watermark text"
          value={text}
          onChange={setText}
          data-testid="watermark-text"
        />
      ) : (
        <>
          <FilePicker
            files={imageFiles}
            onFiles={setImageFiles}
            accept={IMAGE_ACCEPT}
            label="Choose the watermark image"
            hint="A transparent PNG works best"
          />
          <ToolInput
            label="Image width (% of page)"
            type="number"
            min={5}
            value={imageScale}
            onChange={setImageScale}
            data-testid="watermark-image-scale"
          />
        </>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <ToolInput label="Angle (°)" type="number" value={angle} onChange={setAngle} />
        <ToolInput label="Opacity (%)" type="number" min={0} value={opacity} onChange={setOpacity} />
        {mode === 'text' && (
          <ToolInput label="Font size" type="number" min={6} value={fontSize} onChange={setFontSize} />
        )}
      </div>

      <ToolToggle
        label="Apply to every page"
        checked={allPages}
        onChange={setAllPages}
        hint="Turn off to stamp only the first page."
      />

      {error && <ToolAlert>{error}</ToolAlert>}
      <ToolResults outputs={outputs} onDownload={save} />
      <ToolButton type="submit" disabled={!file || busy} data-testid="watermark-run">
        {busy ? 'Watermarking…' : 'Add watermark'}
      </ToolButton>
    </form>
  );
}

export function ExtractPanel() {
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [ranges, setRanges] = useState('1-3');
  const { outputs, error, busy, run, reset, save } = useToolRun();
  const file = files[0];

  const handleFiles = (next: PickedFile[]): void => {
    setFiles(next);
    reset();
  };

  return (
    <form
      className="flex flex-col gap-5"
      aria-label="Extract pages"
      onSubmit={(event) => {
        event.preventDefault();
        if (!file) return;
        void run(() => runExtract(file, ranges));
      }}
    >
      <FilePicker files={files} onFiles={handleFiles} accept={PDF_ACCEPT} label="Choose a PDF" />
      <ToolInput
        label="Pages to keep"
        value={ranges}
        onChange={setRanges}
        placeholder="1-3, 5, 8-12"
        hint="One output file containing exactly the pages you list, in your order."
        data-testid="extract-ranges"
      />
      {error && <ToolAlert>{error}</ToolAlert>}
      <ToolResults outputs={outputs} onDownload={save} />
      <ToolButton type="submit" disabled={!file || busy} data-testid="extract-run">
        {busy ? 'Extracting…' : 'Extract pages'}
      </ToolButton>
    </form>
  );
}


const OCR_LANGUAGES = [
  { value: 'eng', label: 'English' },
  { value: 'ben', label: 'Bengali' },
  { value: 'hin', label: 'Hindi' },
  { value: 'ara', label: 'Arabic' },
  { value: 'spa', label: 'Spanish' },
  { value: 'fra', label: 'French' },
  { value: 'deu', label: 'German' },
  { value: 'chi_sim', label: 'Chinese (simplified)' },
  { value: 'jpn', label: 'Japanese' },
] as const;

export function OcrPanel() {
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [language, setLanguage] = useState<string>('eng');
  const [ranges, setRanges] = useState('');
  const { outputs, error, busy, run, reset, save } = useToolRun();
  const file = files[0];

  const handleFiles = (next: PickedFile[]): void => {
    setFiles(next);
    reset();
  };

  return (
    <form
      className="flex flex-col gap-5"
      aria-label="OCR"
      onSubmit={(event) => {
        event.preventDefault();
        if (!file) return;
        // OCR always saves a PDF: a searchable copy of the scan.
        void run(() => runOcrSearchable(file, ranges, { language }));
      }}
    >
      <FilePicker files={files} onFiles={handleFiles} accept={PDF_ACCEPT} label="Choose a scanned PDF" />
      <ToolSelect
        label="Language"
        value={language}
        onChange={(value) => setLanguage(value)}
        options={OCR_LANGUAGES}
      />
      <ToolInput
        label="Pages (optional)"
        value={ranges}
        onChange={setRanges}
        placeholder="Leave empty for every page — e.g. 1-3, 5"
        hint="Recognition runs locally in a Web Worker; the first run downloads language data once."
        data-testid="ocr-ranges"
      />
      <p className="text-sm text-on-surface-variant">
        Output: a searchable PDF — the scan stays as it is, with an invisible text layer
        you can select, search and copy.
      </p>
      {error && <ToolAlert>{error}</ToolAlert>}
      <ToolResults outputs={outputs} onDownload={save} />
      <ToolButton type="submit" disabled={!file || busy} data-testid="ocr-run">
        {busy ? 'Recognizing…' : 'Run OCR'}
      </ToolButton>
    </form>
  );
}
