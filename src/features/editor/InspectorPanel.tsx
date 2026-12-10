import {
  removeAnnotation,
  beginAnnotationEdit,
  endAnnotationEdit,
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

const inputClass =
  'min-h-11 w-full rounded-md border border-outline-variant bg-surface px-3 py-2 text-sm text-on-surface';
const labelClass = 'mb-1 block text-xs font-medium uppercase tracking-wide text-on-surface-variant';

export function InspectorPanel() {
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

  if (!owner || !state.document) {
    return (
      <aside
        aria-label="Inspector"
        className="w-72 border-l border-outline-variant bg-surface-container-low p-4 lg:w-80"
      >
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

  // Keystrokes update live (no history flood); focus/blur brackets the
  // whole edit session into ONE undo entry.
  const patch = (partial: Partial<Annotation>): void => {
    updateAnnotationLive(pageId, annotation.id, partial);
  };
  const patchStyle = (partial: AnnotationStyle): void => {
    patch({ style: { ...style, ...partial } });
  };

  const kind = annotation.kind;
  const hasStrokeControls = SHAPE_KINDS.has(kind);
  const strokeColor = style.color ?? '#000000';
  const strokeWidth = style.strokeWidth ?? 2;
  const opacity = style.opacity ?? 1;

  return (
    <aside
      aria-label="Inspector"
      className="w-72 space-y-4 border-l border-outline-variant bg-surface-container-low p-4 lg:w-80"
    >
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

      {kind === 'stamp' && (
        <div>
          <span className={labelClass}>Stamp preset</span>
          <div className="flex flex-wrap gap-2">
            {STAMP_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                aria-pressed={annotation.text === preset}
                onClick={() => patch({ text: preset })}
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
              onClick={() => patch({ text: new Date().toISOString().slice(0, 10) })}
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
            onChange={(event) => patch({ checked: event.target.checked })}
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

      {hasStrokeControls && (
        <>
          <div>
            <span className={labelClass}>Color</span>
            <div className="flex flex-wrap gap-2">
              {COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch.value}
                  type="button"
                  aria-label={`Color: ${swatch.name}`}
                  aria-pressed={strokeColor === swatch.value}
                  title={`Color: ${swatch.name}`}
                  onClick={() => patchStyle({ color: swatch.value })}
                  style={{ backgroundColor: swatch.value }}
                  className={`m3-state h-8 w-8 rounded-full ${
                    strokeColor === swatch.value ? 'outline-2 outline-offset-2 outline-primary' : ''
                  }`}
                />
              ))}
            </div>
          </div>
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
              onChange={(event) => patchStyle({ strokeWidth: Number(event.target.value) })}
              className="w-full"
            />
          </div>
        </>
      )}

      {(kind === 'signature' || kind === 'image') && (
        <div>
          <label className={labelClass} htmlFor="inspector-replace-image">
            Replace image
          </label>
          <input
            id="inspector-replace-image"
            type="file"
            accept="image/png,image/jpeg"
            aria-label="Replace image"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => patch({ dataUrl: String(reader.result) });
              reader.readAsDataURL(file);
            }}
            className="w-full text-sm text-on-surface"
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
          onChange={(event) => patchStyle({ opacity: Number(event.target.value) })}
          className="w-full"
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
