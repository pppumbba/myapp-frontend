import type { PointerEvent as ReactPointerEvent } from "react";

/* Column widths a person drags on a table's headings (grids, a form's lines), kept in this browser. */

/** Where a grid keeps the column widths dragged on it. */
export const gridWidthsKey = (metaId: number) => `grid_widths_${metaId}`;
/** Where a form's lines (by their line form) keep the column widths dragged on them. */
export const lineWidthsKey = (lineFormId: number) => `line_widths_${lineFormId}`;
/** The narrowest a column can be dragged to, in px. */
const MIN_COLUMN_WIDTH = 60;

/** The column widths this person dragged on a table, in this browser, by field. */
export function readColumnWidths(key: string): Record<string, number> {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

export function saveColumnWidths(key: string, widths: Record<string, number>) {
  try {
    if (Object.keys(widths).length) localStorage.setItem(key, JSON.stringify(widths));
    else localStorage.removeItem(key);
  } catch {
    // Storage can be blocked; the widths still hold for this visit.
  }
}

/**
 * The handle on a column heading's right edge: drag it to change the column's width (onResize
 * while dragging, onDone at the end), double-click it to go back to the builder's width. Pointer
 * only; the builder sets widths for everyone in the column's settings.
 */
export function ColumnResizer({ onResize, onDone, onReset }: { onResize: (width: number) => void; onDone: (width: number) => void; onReset: () => void }) {
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    // Keep the heading from taking it as a press to sort.
    e.stopPropagation();
    e.preventDefault();
    const handle = e.currentTarget;
    const start = handle.closest("th")!.getBoundingClientRect().width;
    const x = e.clientX;
    const widthAt = (ev: PointerEvent) => Math.round(Math.max(MIN_COLUMN_WIDTH, start + ev.clientX - x));
    const move = (ev: PointerEvent) => onResize(widthAt(ev));
    const up = (ev: PointerEvent) => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      onDone(widthAt(ev));
    };
    handle.setPointerCapture(e.pointerId);
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
  };
  return (
    <div
      aria-hidden="true"
      onPointerDown={onPointerDown}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onReset();
      }}
      className="absolute inset-y-0 right-0 z-[1] w-2 cursor-col-resize touch-none after:absolute after:inset-y-2 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:rounded-full after:bg-transparent after:transition-colors hover:after:bg-brand-solid"
    />
  );
}
