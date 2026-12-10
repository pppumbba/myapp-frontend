import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { cx } from "@/utils/cx";
import { t } from "@/i18n";

type Limits = { initial: number; min: number; max: number };

/** A panel width kept per browser under this key, within its limits. */
export function usePanelWidth(key: string, { initial, min, max }: Limits) {
  const [width, setWidth] = useState(() => {
    const saved = Number(localStorage.getItem(key));
    return saved ? Math.min(max, Math.max(min, saved)) : initial;
  });
  useEffect(() => localStorage.setItem(key, String(width)), [key, width]);
  const set = (w: number) =>
    setWidth(Math.round(Math.min(max, Math.max(min, w))));
  return [width, set] as const;
}

/**
 * The draggable edge of a side panel (put it in the panel, which is `relative`). side: the
 * panel's edge it sits on; dragging away from the panel widens it (top: a bottom panel, dragged
 * up to grow taller; width is then its height). Arrow keys move it too and a double click puts
 * the width back.
 */
export function PanelResizer({
  side,
  width,
  limits,
  onResize,
  label,
}: {
  side: "left" | "right" | "top";
  width: number;
  limits: Limits;
  onResize: (width: number) => void;
  label: string;
}) {
  const start = useRef<{ x: number; y: number; width: number } | null>(null);
  const top = side === "top";
  const [dragging, setDragging] = useState(false);
  const dir = side === "right" ? 1 : -1;

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, y: e.clientY, width };
    setDragging(true);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (start.current)
      onResize(
        top
          ? start.current.width - (e.clientY - start.current.y)
          : start.current.width + (e.clientX - start.current.x) * dir,
      );
  };
  const up = () => {
    start.current = null;
    setDragging(false);
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 48 : 16;
    if (top && e.key === "ArrowUp") onResize(width + step);
    else if (top && e.key === "ArrowDown") onResize(width - step);
    else if (!top && e.key === "ArrowLeft") onResize(width - step * dir);
    else if (!top && e.key === "ArrowRight") onResize(width + step * dir);
    else if (e.key === "Home") onResize(limits.min);
    else if (e.key === "End") onResize(limits.max);
    else return;
    e.preventDefault();
  };

  return (
    <div
      role="separator"
      aria-orientation={top ? "horizontal" : "vertical"}
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={limits.min}
      aria-valuemax={limits.max}
      tabIndex={0}
      title={t("Drag to resize, double-click to reset")}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={() => onResize(limits.initial)}
      onKeyDown={key}
      className={cx(
        "group absolute z-20 flex touch-none justify-center outline-none",
        top
          ? "inset-x-0 -top-1 h-2 cursor-row-resize flex-col"
          : "inset-y-0 w-2 cursor-col-resize",
        side === "right" ? "-right-1" : side === "left" ? "-left-1" : "",
      )}
    >
      <span
        className={cx(
          top
            ? "h-0.5 w-full transition-colors motion-reduce:transition-none"
            : "h-full w-0.5 transition-colors motion-reduce:transition-none",
          dragging
            ? "bg-brand-solid"
            : "group-hover:bg-brand-solid/60 group-focus-visible:bg-brand-solid",
        )}
      />
    </div>
  );
}
