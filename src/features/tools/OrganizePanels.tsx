import { useState } from 'react';
import { Icon } from '../../components/icons';
import { ToolAlert, ToolButton, ToolInput, ToolResults, ToolSelect, FilePicker } from './ui';
import { useToolRun } from './run';
import { runCompress, runMerge, runSplit } from './actions';
import type { CompressionLevel } from '../../lib/pdf/types';
import type { SplitMode } from './actions';
import type { PickedFile } from './ui';

/**
 * Organize + optimize tools: combine documents (Merge), take them apart
 * (Split / Extract), and shrink them (Compress with live before/after sizes).
 */

const PDF_ACCEPT = 'application/pdf,.pdf';

export function MergePanel() {
  const [files, setFiles] = useState<PickedFile[]>([]);
  /** Per-file passwords, keyed by stable file id so they follow reordering. */
  const [passwords, setPasswords] = useState<Record<string, string>>({});
  const [fallbackPassword, setFallbackPassword] = useState('');
  const { outputs, error, busy, run, reset, save } = useToolRun();

  const handleFiles = (next: PickedFile[]): void => {
    setFiles(next);
    reset();
  };

  /**
   * Files carry their own password because a merge can legitimately mix
   * differently-locked documents. Using `file.id` (without list index) ensures
   * moving a file up or down never drops or swaps its password.
   */
  const keyOf = (file: PickedFile): string =>
    file.id ?? `${file.name}#${file.bytes.length}`;

  const move = (index: number, delta: number): void => {
    const target = index + delta;
    if (target < 0 || target >= files.length) return;
    const next = [...files];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved!);
    setFiles(next);
    reset();
  };

  const remove = (index: number): void => {
    const removed = files[index];
    setFiles(files.filter((_, position) => position !== index));
    if (removed) {
      const k = keyOf(removed);
      setPasswords((prev) => {
        if (!(k in prev)) return prev;
        const copy = { ...prev };
        delete copy[k];
        return copy;
      });
    }
    reset();
  };

  const effectivePassword = (file: PickedFile): string =>
    (passwords[keyOf(file)] ?? '').trim() || fallbackPassword.trim();

  return (
    <form
      className="flex flex-col gap-5"
      aria-label="Merge PDFs"
      onSubmit={(event) => {
        event.preventDefault();
        void run(() =>
          runMerge(
            files.map((file) => {
              const password = effectivePassword(file);
              return password ? { ...file, password } : file;
            }),
          ),
        );
      }}
    >
      <FilePicker
        files={files}
        onFiles={handleFiles}
        accept={PDF_ACCEPT}
        multiple
        label="Add PDFs to merge"
        hint="Add two or more — merge order follows this list"
      />

      {files.length > 0 && (
        <ol className="flex flex-col gap-2" data-testid="merge-order">
          {files.map((file, index) => (
            <li
              key={file.id ?? `${file.name}-${index}`}
              className="flex flex-col gap-2 rounded-lg bg-surface-container px-3 py-2"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate">
                  <span className="mr-2 font-medium text-on-surface">{index + 1}.</span>
                  {file.name}
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Move ${file.name} earlier`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                    className="m3-state flex h-8 w-8 items-center justify-center rounded-full disabled:opacity-30"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${file.name} later`}
                    disabled={index === files.length - 1}
                    onClick={() => move(index, 1)}
                    className="m3-state flex h-8 w-8 items-center justify-center rounded-full disabled:opacity-30"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${file.name}`}
                    onClick={() => remove(index)}
                    className="m3-state flex h-8 w-8 items-center justify-center rounded-full"
                  >
                    <Icon name="close" size={14} />
                  </button>
                </span>
              </div>
              <input
                type="password"
                aria-label={`Password for ${file.name}`}
                placeholder="Password, if this file is locked"
                value={passwords[keyOf(file)] ?? ''}
                onChange={(event) =>
                  setPasswords({ ...passwords, [keyOf(file)]: event.target.value })
                }
                className="h-10 rounded-md border border-outline-variant bg-surface px-3 text-xs text-on-surface outline-none focus-visible:border-primary"
              />
            </li>
          ))}
        </ol>
      )}

      <ToolInput
        label="Password for every file without its own"
        type="password"
        value={fallbackPassword}
        onChange={setFallbackPassword}
        placeholder="Leave empty if nothing is encrypted"
        hint="Useful when several locked files share one password."
      />
      {error && <ToolAlert>{error}</ToolAlert>}
      <ToolResults outputs={outputs} onDownload={save} />
      <ToolButton
        type="submit"
        disabled={files.length < 2 || busy}
        data-testid="merge-run"
      >
        {busy ? 'Merging…' : `Merge ${files.length > 1 ? files.length : ''} PDFs`}
      </ToolButton>
    </form>
  );
}

export function SplitPanel() {
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [mode, setMode] = useState<SplitMode['kind']>('ranges');
  const [ranges, setRanges] = useState('1-3, 5');
  const [every, setEvery] = useState('1');
  const { outputs, error, busy, run, reset, save } = useToolRun();
  const file = files[0];

  const handleFiles = (next: PickedFile[]): void => {
    setFiles(next);
    reset();
  };

  const buildMode = (): SplitMode => {
    if (mode === 'ranges') return { kind: 'ranges', ranges };
    if (mode === 'every') return { kind: 'every', every: Number.parseInt(every, 10) };
    return { kind: 'odd-even' };
  };

  return (
    <form
      className="flex flex-col gap-5"
      aria-label="Split PDF"
      onSubmit={(event) => {
        event.preventDefault();
        if (!file) return;
        void run(() => runSplit(file, buildMode()));
      }}
    >
      <FilePicker files={files} onFiles={handleFiles} accept={PDF_ACCEPT} label="Choose a PDF to split" />
      <ToolSelect
        label="Split by"
        value={mode}
        onChange={(value) => setMode(value)}
        options={[
          { value: 'ranges', label: 'Custom page ranges — one file per range' },
          { value: 'every', label: 'Every N pages' },
          { value: 'odd-even', label: 'Odd and even pages' },
        ]}
      />
      {mode === 'ranges' && (
        <ToolInput
          label="Page ranges"
          value={ranges}
          onChange={setRanges}
          placeholder="1-3, 5, 8-12"
          hint='Comma-separated pages or ranges. "1-3, 5" gives two files.'
          data-testid="split-ranges"
        />
      )}
      {mode === 'every' && (
        <ToolInput
          label="Pages per file"
          type="number"
          min={1}
          value={every}
          onChange={setEvery}
          data-testid="split-every"
        />
      )}
      {error && <ToolAlert>{error}</ToolAlert>}
      <ToolResults outputs={outputs} onDownload={save} />
      <ToolButton type="submit" disabled={!file || busy} data-testid="split-run">
        {busy ? 'Splitting…' : 'Split PDF'}
      </ToolButton>
    </form>
  );
}

const LEVELS: ReadonlyArray<{ value: CompressionLevel; label: string }> = [
  { value: 'low', label: 'Low — safe recompression, works everywhere' },
  { value: 'medium', label: 'Medium — object streams, smaller file' },
  { value: 'high', label: 'High — maximum saving, slowest' },
];

export function CompressPanel() {
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [level, setLevel] = useState<CompressionLevel>('medium');
  const { outputs, error, busy, run, reset, save } = useToolRun();
  const file = files[0];

  const handleFiles = (next: PickedFile[]): void => {
    setFiles(next);
    reset();
  };

  return (
    <form
      className="flex flex-col gap-5"
      aria-label="Compress PDF"
      onSubmit={(event) => {
        event.preventDefault();
        if (!file) return;
        void run(() => runCompress(file, level));
      }}
    >
      <FilePicker files={files} onFiles={handleFiles} accept={PDF_ACCEPT} label="Choose a PDF to compress" />
      <ToolSelect
        label="Preset"
        value={level}
        onChange={(value) => setLevel(value)}
        options={LEVELS}
      />
      {error && <ToolAlert>{error}</ToolAlert>}
      <ToolResults outputs={outputs} onDownload={save} />
      <ToolButton type="submit" disabled={!file || busy} data-testid="compress-run">
        {busy ? 'Compressing…' : 'Compress PDF'}
      </ToolButton>
    </form>
  );
}
