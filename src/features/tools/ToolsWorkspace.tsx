import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { Icon } from '../../components/icons';
import { CompressPanel, MergePanel, SplitPanel } from './OrganizePanels';
import {
  ExtractPanel,
  ImagesToPdfPanel,
  OcrPanel,
  PageNumbersPanel,
  PdfToImagesPanel,
  WatermarkPanel,
} from './ConvertPanels';
import { ProtectPanel, UnlockPanel } from './SecurityPanels';
import { TOOLBOX_CATEGORY_ORDER, TOOLBOX_TOOLS } from './catalog';
import type { ToolboxToolId } from './catalog';

/**
 * Toolbox: the quick-action tools that work on a file directly, without
 * opening the editor — unlock, protect, merge, split, extract, compress,
 * images→PDF, watermark and page numbers.
 *
 * Each entry runs an existing engine service (`src/lib/pdf/*`,
 * `src/lib/convert/*`), so this screen is a thin, honest surface over code
 * that already had unit tests but no way for a user to reach it.
 *
 * The catalogue itself lives in `catalog.ts` so the landing page can link
 * into a tool without importing any panel (and the PDF engines behind it).
 */

/** Panel component per tool — the only heavy part of this module. */
const PANELS: Record<ToolboxToolId, () => ReactElement> = {
  unlock: UnlockPanel,
  protect: ProtectPanel,
  merge: MergePanel,
  split: SplitPanel,
  extract: ExtractPanel,
  compress: CompressPanel,
  'images-to-pdf': ImagesToPdfPanel,
  'pdf-to-images': PdfToImagesPanel,
  watermark: WatermarkPanel,
  'page-numbers': PageNumbersPanel,
  ocr: OcrPanel,
};

export function ToolsWorkspace({
  initialTool = 'unlock',
  onClose,
}: {
  initialTool?: ToolboxToolId;
  /** Leave the toolbox (back to the landing page). */
  onClose?: () => void;
}) {
  const [activeId, setActiveId] = useState<ToolboxToolId>(initialTool);
  const [railOpen, setRailOpen] = useState(false);

  useEffect(() => {
    setActiveId(initialTool);
  }, [initialTool]);
  const active = TOOLBOX_TOOLS.find((entry) => entry.id === activeId) ?? TOOLBOX_TOOLS[0]!;

  const rail = (
    <nav aria-label="Toolbox tools" className="flex flex-col gap-4">
      {TOOLBOX_CATEGORY_ORDER.map((category) => {
        const entries = TOOLBOX_TOOLS.filter((entry) => entry.category === category);
        if (entries.length === 0) return null;
        return (
          <div key={category} className="flex flex-col gap-1">
            <p className="px-3 text-[11px] font-medium uppercase tracking-wide text-on-surface-variant">
              {category}
            </p>
            {entries.map((entry) => {
              const selected = entry.id === active.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  aria-current={selected ? 'page' : undefined}
                  onClick={() => {
                    setActiveId(entry.id);
                    setRailOpen(false);
                  }}
                  className={`m3-state flex min-h-11 items-center gap-3 rounded-full px-3 text-left text-sm ${
                    selected
                      ? 'bg-secondary-container font-medium text-on-secondary-container'
                      : 'text-on-surface-variant'
                  }`}
                >
                  <Icon name={entry.icon} size={18} />
                  <span className="truncate">{entry.name}</span>
                </button>
              );
            })}
          </div>
        );
      })}
    </nav>
  );

  const Panel = PANELS[active.id];

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6" data-testid="tools-workspace">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Toolbox</h1>
          <p className="mt-1 max-w-2xl text-sm text-on-surface-variant">
            Quick actions that run entirely on this device. No uploads, no page
            limits, no sign-up — the file is read, changed and saved in your
            browser.
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="m3-state inline-flex min-h-11 items-center gap-2 rounded-full border border-outline-variant px-5 text-sm font-medium text-on-surface-variant"
          >
            <Icon name="close" size={18} /> Back to home
          </button>
        )}
      </div>

      <div className="mt-6 flex flex-col gap-4 lg:flex-row lg:gap-8">
        {/* Tool rail: inline list on wide screens, disclosure on phones. */}
        <aside className="hidden w-60 shrink-0 lg:block">{rail}</aside>
        <button
          type="button"
          aria-expanded={railOpen}
          onClick={() => setRailOpen((open) => !open)}
          className="m3-state flex min-h-11 items-center gap-2 self-start rounded-full bg-surface-container-high px-4 text-sm font-medium text-on-surface lg:hidden"
        >
          <Icon name={active.icon} size={18} />
          {active.name}
          <Icon name={railOpen ? 'chevron-up' : 'chevron-down'} size={18} />
        </button>
        {railOpen && (
          <div className="rounded-lg border border-outline-variant bg-surface-container-low p-2 lg:hidden">
            {rail}
          </div>
        )}

        <section
          aria-label={active.name}
          className="min-w-0 flex-1 rounded-lg border border-outline-variant bg-surface-container-low p-4 sm:p-6"
        >
          <h2 className="text-lg font-semibold text-on-surface">{active.name}</h2>
          <p className="mt-1 text-sm text-on-surface-variant">{active.description}</p>
          <div className="mt-5 max-w-2xl">
            <Panel />
          </div>
        </section>
      </div>
    </main>
  );
}
