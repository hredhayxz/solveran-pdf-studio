import { TOOLS } from '../../lib/tools';
import { Icon } from '../icons';
import { Reveal } from '../motion/Reveal';
import { TOOLBOX_BY_CATALOG_TOOL, requestToolbox } from '../../features/tools/catalog';
import type { ToolboxToolId } from '../../features/tools/catalog';

/**
 * Landing "features" section: the full tool catalog as an M3 card grid.
 *
 * Every card is data-driven from `TOOLS` (src/lib/tools.ts), so the landing
 * grid, quick-launch chips and the editor launcher stay in sync from one
 * catalog.
 *
 * Cards whose tool has a toolbox screen are actions — clicking one opens that
 * tool. The rest describe editor capabilities and stay presentational, which
 * is why they render as `article` rather than a button that goes nowhere.
 *
 * A11y contract:
 * - Exactly one `h2` for the section; card titles are `h3`.
 * - Each card exposes its tool name as its accessible name, so screen-reader
 *   users can navigate the grid card-by-card; the decorative icon is
 *   `aria-hidden`.
 * - Scroll reveals are enhancement only — cards render fully without
 *   JavaScript-driven animation (strict LazyMotion `m.*` renders plain
 *   elements until the feature bundle streams in).
 */
export function FeaturesGrid({ onOpenTool }: { onOpenTool?: (tool: ToolboxToolId) => void }) {
  return (
    <section id="features" className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 sm:py-24">
      <p className="inline-flex h-8 items-center gap-2 rounded-full bg-secondary-container px-4 text-xs font-medium text-on-secondary-container">
        Everything in one studio
      </p>
      <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
        Every PDF tool, zero uploads
      </h2>
      <p className="mt-3 max-w-2xl text-on-surface-variant">
        The complete suite runs locally in your browser: edit, secure, organize, optimize and
        convert PDFs without a server — your documents never leave your device.
      </p>
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {TOOLS.map((tool, i) => {
          const toolboxId = TOOLBOX_BY_CATALOG_TOOL[tool.id];
          const cardClass =
            'm3-state h-full w-full rounded-lg border border-outline-variant bg-surface-container-low p-6 text-left transition-colors ease-emphasized hover:bg-surface-container';
          const body = (
            <>
              <div className="flex h-12 w-12 items-center justify-center rounded-md bg-primary-container text-on-primary-container">
                <Icon name={tool.icon} size={24} />
              </div>
              <h3 className="mt-4 text-lg font-semibold">{tool.name}</h3>
              <p className="mt-2 text-sm leading-relaxed text-on-surface-variant">
                {tool.description}
              </p>
              <p className="mt-4 flex flex-wrap items-center gap-2">
                <span className="inline-flex h-7 items-center rounded-full bg-surface-container-high px-3 text-xs font-medium text-on-surface-variant">
                  {tool.category}
                </span>
                {toolboxId && (
                  <span className="inline-flex h-7 items-center gap-1 rounded-full bg-primary-container px-3 text-xs font-medium text-on-primary-container">
                    Open tool
                  </span>
                )}
              </p>
            </>
          );
          return (
            <Reveal key={tool.id} delay={(i % 3) * 0.06}>
              {toolboxId ? (
                <button
                  type="button"
                  data-tool-id={tool.id}
                  aria-label={`Open the ${tool.name} tool`}
                  onClick={() => {
                    if (onOpenTool) onOpenTool(toolboxId);
                    else requestToolbox(toolboxId);
                  }}
                  className={cardClass}
                >
                  {body}
                </button>
              ) : (
                <article data-tool-id={tool.id} aria-label={tool.name} className={cardClass}>
                  {body}
                </article>
              )}
            </Reveal>
          );
        })}
      </div>
      <p className="mt-8 text-center text-sm text-on-surface-variant">
        No file limits. No page limits. No sign-up.
      </p>
    </section>
  );
}
