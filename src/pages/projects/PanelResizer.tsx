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
 * panel's edge it sits on; dragging away from the panel widens it. Arrow keys move it too and
 * a double click puts the width back.
 */
export function PanelResizer({
  side,
  width,
  limits,
  onResize,
  label,
}: {
  side: "left" | "right";
  width: number;
  limits: Limits;
  onResize: (width: number) => void;
  label: string;
}) {
  const start = useRef<{ x: number; width: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const dir = side === "right" ? 1 : -1;

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, width };
    setDragging(true);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (start.current)
      onResize(start.current.width + (e.clientX - start.current.x) * dir);
  };
  const up = () => {
    start.current = null;
    setDragging(false);
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 48 : 16;
    if (e.key === "ArrowLeft") onResize(width - step * dir);
    else if (e.key === "ArrowRight") onResize(width + step * dir);
    else if (e.key === "Home") onResize(limits.min);
    else if (e.key === "End") onResize(limits.max);
    else return;
    e.preventDefault();
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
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
        "group absolute inset-y-0 z-20 flex w-2 cursor-col-resize touch-none justify-center outline-none",
        side === "right" ? "-right-1" : "-left-1",
      )}
    >
      <span
        className={cx(
          "h-full w-0.5 transition-colors motion-reduce:transition-none",
          dragging
            ? "bg-brand-solid"
            : "group-hover:bg-brand-solid/60 group-focus-visible:bg-brand-solid",
        )}
      />
    </div>
  );
}
