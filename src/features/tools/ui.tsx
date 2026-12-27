import { useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, ReactNode } from 'react';
import { Icon } from '../../components/icons';
import { formatBytes } from './actions';

/**
 * Small M3 form kit shared by every toolbox panel: labelled fields, a file
 * picker with drag & drop, buttons, and a result/error strip. Keeping these
 * in one place is what lets each panel stay a short description of its own
 * options.
 */

export function ToolField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-medium uppercase tracking-wide text-on-surface-variant">
        {label}
      </span>
      {children}
      {hint && <span className="text-xs text-on-surface-variant">{hint}</span>}
    </label>
  );
}

const INPUT_CLASS =
  'h-11 rounded-md border border-outline-variant bg-surface px-3 text-sm text-on-surface outline-none focus-visible:border-primary';

export function ToolInput(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'password' | 'number';
  placeholder?: string;
  hint?: string;
  min?: number;
  'data-testid'?: string;
}) {
  const { label, value, onChange, type = 'text', placeholder, hint, min, ...rest } = props;
  return (
    <ToolField label={label} {...(hint ? { hint } : {})}>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        min={min}
        onChange={(event) => onChange(event.target.value)}
        className={INPUT_CLASS}
        data-testid={rest['data-testid']}
      />
    </ToolField>
  );
}

export function ToolSelect<T extends string>({
  label,
  value,
  options,
  onChange,
  hint,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  hint?: string;
}) {
  return (
    <ToolField label={label} {...(hint ? { hint } : {})}>
      <div className="relative">
        <select
          value={value}
          onChange={(event) => onChange(event.target.value as T)}
          className={`${INPUT_CLASS} w-full appearance-none pr-9`}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <Icon
          name="chevron-down"
          size={18}
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant"
        />
      </div>
    </ToolField>
  );
}

export function ToolToggle({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
}) {
  return (
    <label className="flex items-start gap-3">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--md-sys-primary)]"
      />
      <span className="flex flex-col">
        <span className="text-sm text-on-surface">{label}</span>
        {hint && <span className="text-xs text-on-surface-variant">{hint}</span>}
      </span>
    </label>
  );
}

export function ToolButton({
  children,
  onClick,
  variant = 'filled',
  disabled,
  type = 'button',
  ...rest
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'filled' | 'outlined';
  disabled?: boolean;
  type?: 'button' | 'submit';
  'data-testid'?: string;
}) {
  const tone =
    variant === 'filled'
      ? 'bg-primary text-on-primary'
      : 'border border-outline-variant text-on-surface-variant';
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`m3-state inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-medium disabled:opacity-40 ${tone}`}
      data-testid={rest['data-testid']}
    >
      {children}
    </button>
  );
}

/** Result strip: download affordances for the action's outputs. */
export function ToolResults({
  outputs,
  onDownload,
}: {
  outputs: Array<{ name: string; detail?: string; bytes: Uint8Array }>;
  onDownload: (index: number) => void;
}) {
  if (outputs.length === 0) return null;
  return (
    <div className="flex flex-col gap-2" data-testid="tool-results">
      {outputs.map((output, index) => (
        <div
          key={output.name}
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-outline-variant bg-surface-container-low px-4 py-3"
        >
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-on-surface">{output.name}</p>
            <p className="text-xs text-on-surface-variant">
              {formatBytes(output.bytes.length)}
              {output.detail ? ` · ${output.detail}` : ''}
            </p>
          </div>
          <ToolButton variant="filled" onClick={() => onDownload(index)}>
            <Icon name="download" size={18} /> Save
          </ToolButton>
        </div>
      ))}
    </div>
  );
}

export function ToolAlert({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-md border border-error bg-error-container px-4 py-3 text-sm text-on-error-container"
    >
      {children}
    </div>
  );
}

export interface PickedFile {
  id?: string;
  name: string;
  bytes: Uint8Array;
}

let pickedFileSequence = 0;

/**
 * Multi-file picker with drag & drop. Reads every file into bytes eagerly so
 * panels never have to touch the filesystem themselves.
 */
export function FilePicker({
  files,
  onFiles,
  accept,
  multiple = false,
  label = 'Choose file',
  hint,
}: {
  files: PickedFile[];
  onFiles: (files: PickedFile[]) => void;
  accept: string;
  multiple?: boolean;
  label?: string;
  hint?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(false);

  const readFiles = async (list: FileList | null): Promise<void> => {
    if (!list || list.length === 0) return;
    setReading(true);
    try {
      const picked = await Promise.all(
        Array.from(list).map(async (file) => ({
          id: `picked-${++pickedFileSequence}`,
          name: file.name,
          bytes: new Uint8Array(await file.arrayBuffer()),
        })),
      );
      onFiles(multiple ? [...files, ...picked] : picked.slice(0, 1));
    } finally {
      setReading(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setDragging(false);
    void readFiles(event.dataTransfer?.files ?? null);
  };

  return (
    <div className="flex flex-col gap-2">
      <div
        role="button"
        tabIndex={0}
        aria-label={label}
        data-testid="tool-file-picker"
        data-dragging={dragging ? 'true' : 'false'}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed px-4 py-4 transition-colors ease-emphasized ${
          dragging
            ? 'border-primary bg-primary-container text-on-primary-container'
            : 'border-outline-variant bg-surface-container-low'
        }`}
      >
        <Icon name="upload" size={22} />
        <span className="min-w-0">
          <span className="block text-sm font-medium text-on-surface">
            {reading ? 'Reading…' : label}
          </span>
          <span className="block text-xs text-on-surface-variant">
            {hint ?? 'Drag & drop, or browse — the file never leaves this device'}
          </span>
        </span>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        aria-hidden="true"
        tabIndex={-1}
        data-testid="tool-file-input"
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          void readFiles(event.target.files);
          event.target.value = '';
        }}
      />
      {files.length > 0 && (
        <ul className="flex flex-col gap-1" data-testid="tool-file-list">
          {files.map((file, index) => (
            <li
              key={file.id ?? `${file.name}-${index}`}
              className="flex items-center justify-between gap-2 rounded-md bg-surface-container px-3 py-2 text-xs"
            >
              <span className="truncate text-on-surface">{file.name}</span>
              <span className="flex shrink-0 items-center gap-2 text-on-surface-variant">
                {formatBytes(file.bytes.length)}
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => onFiles(files.filter((entry) => entry !== file))}
                  className="m3-state flex h-7 w-7 items-center justify-center rounded-full"
                >
                  <Icon name="close" size={14} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
