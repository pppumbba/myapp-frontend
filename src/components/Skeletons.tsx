import { cx } from "@/utils/cx";
import { t } from "@/i18n";

/**
 * Loading skeletons drawn like what will come: a list's rows, a table, cards, setting rows, a
 * chart or a designer's canvas. Bones pulse (not with reduced motion); widths vary row to row so
 * it reads as content, the same every time. className sizes or places the whole skeleton.
 * Meta cards and app tiles have their own (MetaCardSkeleton, AppTileSkeleton).
 */

/** Bones in this pulse, together. */
const PULSE = "motion-safe:[&_.bone]:animate-pulse";
/** One bone. */
const BONE = "bone rounded bg-tertiary";
/** The app's card: no lines, a soft shadow (a faint light glow in dark mode). */
export const SKELETON_CARD =
  "rounded-xl bg-primary shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]";

/** A lined box, as the lists and tables in modals have. */
const RING = "overflow-hidden rounded-xl ring-1 ring-secondary";

const WIDTHS = ["w-2/5", "w-1/3", "w-1/2", "w-1/4", "w-3/5", "w-2/5"];
const SUB_WIDTHS = ["w-1/4", "w-1/5", "w-1/3", "w-1/6", "w-1/4", "w-1/5"];
const width = (list: string[], i: number) => list[i % list.length];

/**
 * The wrapper every skeleton has: busy, labelled, pulsing. data-skeleton: drawn like its content,
 * so a modal shows it as it is instead of covering its body with generic bones (useModalLoaded).
 */
function Busy({
  className,
  children,
  label = t("Loading"),
}: {
  className?: string;
  children: React.ReactNode;
  label?: string;
}) {
  return (
    <div
      aria-busy="true"
      data-skeleton=""
      aria-label={label}
      className={cx(PULSE, className)}
    >
      {children}
    </div>
  );
}

/** One row of a list: an icon, a name and a line under it, something small at the end. */
export function SkeletonRow({
  index = 0,
  icon = "square",
  trailing = true,
  className,
}: {
  index?: number;
  icon?: "square" | "round" | false;
  trailing?: boolean;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cx("flex items-center gap-3 px-4 py-3", className)}
    >
      {icon && (
        <div
          className={cx(
            "bone size-9 shrink-0 bg-tertiary",
            icon === "round" ? "rounded-full" : "rounded-lg",
          )}
        />
      )}
      <div className="min-w-0 flex-1 space-y-2">
        <div className={cx(BONE, "h-3.5", width(WIDTHS, index))} />
        <div className={cx(BONE, "h-2.5", width(SUB_WIDTHS, index))} />
      </div>
      {trailing && <div className={cx(BONE, "h-5 w-16 rounded-full")} />}
    </div>
  );
}

/**
 * A list: rows in a card. card: false for a list already inside one (a modal, a panel); ring for a
 * lined box instead of a card (lists in modals: import previews, lookups).
 */
export function SkeletonList({
  rows = 5,
  card = true,
  ring = false,
  icon = "square",
  trailing = true,
  className,
}: {
  rows?: number;
  card?: boolean;
  ring?: boolean;
  icon?: "square" | "round" | false;
  trailing?: boolean;
  className?: string;
}) {
  const boxed = card || ring;
  return (
    <Busy
      className={cx(
        "divide-y divide-secondary",
        ring ? RING : card && cx(SKELETON_CARD, "overflow-hidden"),
        className,
      )}
    >
      {Array.from({ length: rows }, (_, i) => (
        <SkeletonRow
          key={i}
          index={i}
          icon={icon}
          trailing={trailing}
          className={boxed ? undefined : "px-0"}
        />
      ))}
    </Busy>
  );
}

/** A table: a shaded header row and rows of cells. ring: a lined box instead of a card (lookups). */
export function SkeletonTable({
  rows = 6,
  cols = 5,
  card = true,
  ring = false,
  className,
}: {
  rows?: number;
  cols?: number;
  card?: boolean;
  ring?: boolean;
  className?: string;
}) {
  const cells = Array.from({ length: cols }, (_, c) => c);
  return (
    <Busy
      className={cx(
        "overflow-hidden",
        ring ? RING : card && SKELETON_CARD,
        className,
      )}
    >
      {/* A table's heights: header text-xs over py-2.5, rows text-sm over py-3. */}
      <div className="flex gap-4 bg-secondary px-4 py-2.5">
        {cells.map((c) => (
          <div key={c} className="flex h-[18px] flex-1 items-center">
            <div className={cx(BONE, "h-2.5 w-1/2")} />
          </div>
        ))}
      </div>
      <div className="divide-y divide-secondary">
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="flex gap-4 px-4 py-3">
            {cells.map((c) => (
              <div key={c} className="flex h-5 flex-1 items-center">
                <div
                  className={cx(
                    BONE,
                    "h-3",
                    width(["w-3/4", "w-1/2", "w-2/3", "w-2/5"], r + c),
                  )}
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    </Busy>
  );
}

/** One card: an icon, a title and two lines. className sets its height (h-24, h-36…). */
export function SkeletonCard({
  index = 0,
  className,
}: {
  index?: number;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cx(SKELETON_CARD, "flex flex-col gap-3 p-4", className)}
    >
      <div className="flex items-center gap-3">
        <div className="bone size-9 shrink-0 rounded-lg bg-tertiary" />
        <div
          className={cx(
            BONE,
            "h-3.5",
            width(["w-1/2", "w-2/5", "w-3/5"], index),
          )}
        />
      </div>
      <div className="space-y-2">
        <div className={cx(BONE, "h-2.5 w-full")} />
        <div
          className={cx(
            BONE,
            "h-2.5",
            width(["w-2/3", "w-1/2", "w-3/4"], index),
          )}
        />
      </div>
    </div>
  );
}

/** A grid of cards. cardClass sets each card's height. */
export function SkeletonCards({
  count = 6,
  min = "16rem",
  cardClass,
  className,
}: {
  count?: number;
  min?: string;
  cardClass?: string;
  className?: string;
}) {
  return (
    <Busy className={className}>
      <div
        className="grid gap-4"
        style={{
          gridTemplateColumns: `repeat(auto-fill, minmax(min(${min}, 100%), 1fr))`,
        }}
      >
        {Array.from({ length: count }, (_, i) => (
          <SkeletonCard key={i} index={i} className={cardClass} />
        ))}
      </div>
    </Busy>
  );
}

/** A figure on a card: a small label over a number (overview tiles). */
export function SkeletonStat({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cx(SKELETON_CARD, "space-y-3 p-4", PULSE, className)}
    >
      <div className={cx(BONE, "h-2.5 w-1/3")} />
      <div className={cx(BONE, "h-6 w-1/2")} />
    </div>
  );
}

/** Setting rows (SettingRow): a name and a hint, its control beside (or under, stacked). */
export function SkeletonSettings({
  rows = 3,
  stacked = false,
  className,
}: {
  rows?: number;
  stacked?: boolean;
  className?: string;
}) {
  return (
    <Busy className={cx("divide-y divide-secondary", className)}>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className={
            stacked
              ? "grid gap-y-2 py-3 first:pt-0 last:pb-0"
              : "grid gap-x-8 gap-y-3 py-5 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]"
          }
        >
          <div className="space-y-2">
            <div
              className={cx(
                BONE,
                "h-3.5",
                width(["w-1/3", "w-2/5", "w-1/4"], i),
              )}
            />
            {!stacked && (
              <div
                className={cx(
                  BONE,
                  "h-2.5",
                  width(["w-2/3", "w-1/2", "w-3/5"], i),
                )}
              />
            )}
          </div>
          <div className="bone h-10 max-w-lg rounded-lg bg-secondary ring-1 ring-secondary ring-inset" />
        </div>
      ))}
    </Busy>
  );
}

/** A chart's kind (lib/chartApi ChartType), for a skeleton drawn like it. */
export type SkeletonChartKind = 'column' | 'bar' | 'line' | 'area' | 'pie' | 'donut' | 'kpi' | 'table';

const COLUMN_HEIGHTS = [45, 70, 55, 85, 60, 95, 50, 75];
const BAR_WIDTHS = [90, 72, 64, 48, 36, 24];
/** A line's points across a 100×40 box (y down), rising overall as most series do. */
const LINE = 'M0,30 L14,24 L28,27 L42,17 L57,20 L71,11 L85,14 L100,6';

/**
 * A chart drawn like the one to come: kind picks columns, bars, a line, an area, a pie or donut,
 * a big number (kpi) or a table; columns when unknown. title: a bone for its heading (off inside a
 * card that has its own). className sets its height (h-40, h-60, h-full…).
 */
export function SkeletonChart({ kind = 'column', card = false, title = true, className }: { kind?: SkeletonChartKind; card?: boolean; title?: boolean; className?: string }) {
  return (
    <Busy className={cx('flex min-h-24 flex-col gap-3', card && cx(SKELETON_CARD, 'p-4'), className)}>
      {title && kind !== 'kpi' && <div className={cx(BONE, 'h-3 w-1/4')} />}
      <ChartBones kind={kind} />
    </Busy>
  );
}

function ChartBones({ kind }: { kind: SkeletonChartKind }) {
  switch (kind) {
    case 'kpi':
      // The figure, and the line under it.
      return (
        <div className="flex min-h-0 flex-1 flex-col justify-center gap-2.5">
          <div className={cx(BONE, 'h-9 w-1/2 rounded-md')} />
          <div className={cx(BONE, 'h-2.5 w-1/3')} />
        </div>
      );
    case 'pie':
    case 'donut':
      // The circle (a ring for a donut), its legend beside it.
      return (
        <div className="flex min-h-0 flex-1 items-center justify-center gap-6">
          <div className="relative aspect-square h-full max-h-48 min-h-16">
            <div className="bone absolute inset-0 rounded-full bg-tertiary" />
            {kind === 'donut' && <div className="absolute inset-[28%] rounded-full bg-primary" />}
          </div>
          <div className="w-24 space-y-2.5">
            {['w-full', 'w-3/4', 'w-5/6', 'w-2/3'].map((w) => (
              <div key={w} className="flex items-center gap-2">
                <div className="bone size-2.5 shrink-0 rounded-full bg-tertiary" />
                <div className={cx(BONE, 'h-2.5', w)} />
              </div>
            ))}
          </div>
        </div>
      );
    case 'line':
    case 'area':
      // A line across faint grid lines; an area fills under it.
      return (
        <div className="relative min-h-0 flex-1 border-b border-secondary">
          <div className="absolute inset-0 flex flex-col justify-between">
            {[0, 1, 2].map((i) => (
              <div key={i} className="border-t border-dashed border-secondary" />
            ))}
          </div>
          <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="bone absolute inset-0 size-full" aria-hidden="true">
            {kind === 'area' && <path d={`${LINE} L100,40 L0,40 Z`} style={{ fill: 'var(--color-bg-tertiary)' }} />}
            <path d={LINE} fill="none" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" style={{ stroke: 'var(--color-bg-quaternary)' }} />
          </svg>
        </div>
      );
    case 'bar':
      // Bars from the left, a label bone before each.
      return (
        <div className="flex min-h-0 flex-1 flex-col justify-around gap-2">
          {BAR_WIDTHS.map((w, i) => (
            <div key={i} className="flex min-h-0 flex-1 items-center gap-3">
              <div className={cx(BONE, 'h-2.5 w-14 shrink-0')} />
              <div className="h-full max-h-6 min-h-2 flex-1">
                <div className="bone h-full rounded-r-md bg-tertiary" style={{ width: `${w}%` }} />
              </div>
            </div>
          ))}
        </div>
      );
    case 'table':
      // A header row and rows, as the chart's table shows them.
      return (
        <div className="min-h-0 flex-1 overflow-hidden">
          {[0, 1, 2, 3, 4, 5].map((r) => (
            <div key={r} className={cx('flex gap-4 border-b border-secondary py-2.5', r === 0 && 'bg-secondary px-2')}>
              {[0, 1, 2].map((c) => (
                <div key={c} className={cx('flex-1', c > 0 && 'flex justify-end')}>
                  <div className={cx(BONE, 'h-2.5', width(['w-3/4', 'w-1/2', 'w-2/3'], r + c))} />
                </div>
              ))}
            </div>
          ))}
        </div>
      );
    default:
      // Columns rising from a baseline.
      return (
        <div className="flex min-h-0 flex-1 items-end gap-3 border-b border-secondary pb-px">
          {COLUMN_HEIGHTS.map((h, i) => (
            <div key={i} className="bone flex-1 rounded-t-md bg-tertiary" style={{ height: `${h}%` }} />
          ))}
        </div>
      );
  }
}

/**
 * A designer's canvas (flows, pages, queries, documents, drawings): its dotted surface with a few
 * boxes on it, joined by lines. className sets its size and place.
 */
export function SkeletonCanvas({ className }: { className?: string }) {
  return (
    <Busy
      className={cx(
        "relative min-h-48 overflow-hidden rounded-xl bg-secondary",
        className,
      )}
      // The canvases' dot grid, faint.
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(var(--color-border-secondary)_1px,transparent_1px)] [background-size:16px_16px]"
      />
      <div
        aria-hidden="true"
        className="absolute top-[22%] left-[8%] h-px w-[22%] bg-border-primary"
      />
      <div
        aria-hidden="true"
        className="absolute top-[22%] left-[42%] h-[36%] w-px bg-border-primary"
      />
      <div
        aria-hidden="true"
        className="absolute top-[58%] left-[42%] h-px w-[26%] bg-border-primary"
      />
      {[
        "top-[12%] left-[6%]",
        "top-[12%] left-[30%]",
        "top-[48%] left-[30%]",
        "top-[48%] left-[64%]",
      ].map((place, i) => (
        <div
          key={i}
          aria-hidden="true"
          className={cx(
            "absolute w-[22%] min-w-28 space-y-2 rounded-lg bg-primary p-3 shadow-sm",
            place,
          )}
        >
          <div
            className={cx(
              BONE,
              "h-3",
              width(["w-2/3", "w-1/2", "w-3/4", "w-3/5"], i),
            )}
          />
          <div className={cx(BONE, "h-2.5 w-1/3")} />
        </div>
      ))}
    </Busy>
  );
}

/**
 * A printed page (documents, reports, a file's preview): a sheet with a heading, lines of text and a
 * small table. className sets its size and place (mx-auto h-[60vh] max-w-xl…).
 */
export function SkeletonPage({ className }: { className?: string }) {
  return (
    <Busy
      className={cx(
        "flex flex-col gap-5 rounded-lg bg-primary p-8 shadow-md ring-1 ring-secondary dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-6">
        <div className="w-1/2 space-y-2">
          <div className={cx(BONE, "h-5 w-3/4")} />
          <div className={cx(BONE, "h-2.5 w-1/2")} />
        </div>
        <div className="bone size-12 shrink-0 rounded-lg bg-tertiary" />
      </div>
      <div className="space-y-2">
        {["w-full", "w-11/12", "w-4/5"].map((w) => (
          <div key={w} className={cx(BONE, "h-2.5", w)} />
        ))}
      </div>
      <div className="divide-y divide-secondary overflow-hidden rounded-md ring-1 ring-secondary">
        {[0, 1, 2, 3].map((r) => (
          <div
            key={r}
            className={cx("flex gap-4 px-3 py-2.5", r === 0 && "bg-secondary")}
          >
            {[0, 1, 2].map((c) => (
              <div key={c} className="flex-1">
                <div
                  className={cx(
                    BONE,
                    "h-2.5",
                    width(["w-3/4", "w-1/2", "w-2/3"], r + c),
                  )}
                />
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="mt-auto flex justify-end">
        <div className={cx(BONE, "h-3 w-1/4")} />
      </div>
    </Busy>
  );
}

/**
 * A workspace (WorkspaceView): the record's header card (its name over a row of fields), the
 * section tabs, then the first section's table (most sections are grids).
 */
export function SkeletonWorkspace({ className }: { className?: string }) {
  return (
    <Busy className={cx("space-y-6", className)}>
      <div className={cx(SKELETON_CARD, "p-5")}>
        <div className="space-y-2">
          <div className={cx(BONE, "h-2.5 w-16")} />
          <div className={cx(BONE, "h-6 w-1/3")} />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="space-y-1.5">
              <div className={cx(BONE, "h-2.5 w-1/2")} />
              <div
                className={cx(
                  BONE,
                  "h-3.5",
                  width(["w-3/4", "w-2/3", "w-4/5"], i),
                )}
              />
            </div>
          ))}
        </div>
      </div>
      <div className="flex gap-6 border-b border-secondary pb-2.5">
        {["w-20", "w-16", "w-24"].map((w) => (
          <div key={w} className={cx(BONE, "h-3.5", w)} />
        ))}
      </div>
      <div className={cx(SKELETON_CARD, "overflow-hidden")}>
        <div className="flex gap-4 bg-secondary px-4 py-2.5">
          {[0, 1, 2, 3].map((c) => (
            <div key={c} className="flex h-[18px] flex-1 items-center">
              <div className={cx(BONE, "h-2.5 w-1/2")} />
            </div>
          ))}
        </div>
        <div className="divide-y divide-secondary">
          {[0, 1, 2].map((r) => (
            <div key={r} className="flex gap-4 px-4 py-3">
              {[0, 1, 2, 3].map((c) => (
                <div key={c} className="flex h-5 flex-1 items-center">
                  <div
                    className={cx(
                      BONE,
                      "h-3",
                      width(["w-3/4", "w-1/2", "w-2/3", "w-2/5"], r + c),
                    )}
                  />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </Busy>
  );
}
