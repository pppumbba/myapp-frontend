import { useCallback, useEffect, useRef, useState } from "react";
import { metaApi, type MetaOption, type MetaParam } from "../../lib/metaApi";
import {
  ChartCard,
  DashboardGrid,
  HEIGHTS,
  WIDTHS,
  cardHeight,
  chartParams,
  placement,
  spanClass,
} from "../../render/DashboardView";
import { clearRenderCache } from "../../render/definitions";
import { EmptyArt } from "../../components/EmptyArt";
import { cx } from "@/utils/cx";
import { t } from "@/i18n";

type Size = { w: number; h: number };
type Edge = "x" | "y" | "xy";

/** The allowed value nearest to v. */
const nearest = (list: readonly number[], v: number) =>
  list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

/**
 * A dashboard on the project canvas: its charts as dashboards show them, each resized by
 * dragging its right edge, bottom edge or corner. Widths snap to the grid's sizes (of 12
 * columns), heights to its rows; the size is saved when the drag ends. Charts dropped on
 * the canvas are placed by the page (the canvas's own drop).
 */
export function DashboardCanvas({
  meta,
  onChanged,
}: {
  meta: MetaOption;
  /** After a size is saved: the right panel loads the layout again. */
  onChanged: () => void;
}) {
  const [params, setParams] = useState<MetaParam[] | null>(null);
  const [failed, setFailed] = useState(false);
  // The card being resized and its size so far (drawn, not yet saved).
  const [sizing, setSizing] = useState<{ id: number; size: Size } | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  // A card being moved, and the card under the pointer it would swap places with.
  const [moving, setMoving] = useState<{
    id: number;
    over: number | null;
  } | null>(null);

  const load = useCallback(
    () =>
      metaApi.params(meta.id).then(
        (list) => setParams(list),
        () => setFailed(true),
      ),
    [meta.id],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const placed = chartParams(params ?? []).sort(
    (a, b) => a.order_number - b.order_number,
  );

  function startResize(e: React.PointerEvent, p: MetaParam, edge: Edge) {
    e.preventDefault();
    e.stopPropagation();
    const from = placement(p);
    const x0 = e.clientX;
    const y0 = e.clientY;
    // One of the 12 columns, gaps included.
    const col = (grid.current?.clientWidth ?? 1200) / 12;
    const h0 = cardHeight(from.h);
    let size = from;
    const move = (ev: PointerEvent) => {
      const w =
        edge === "y"
          ? from.w
          : nearest(WIDTHS, from.w + (ev.clientX - x0) / col);
      const px = h0 + (ev.clientY - y0);
      const h =
        edge === "x"
          ? from.h
          : HEIGHTS.reduce((a, b) =>
              Math.abs(cardHeight(b) - px) < Math.abs(cardHeight(a) - px)
                ? b
                : a,
            );
      size = { w, h };
      setSizing({ id: p.id, size });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      if (size.w === from.w && size.h === from.h) return setSizing(null);
      void metaApi
        .updateParam(p.id, {
          json_config: { ...(p.json_config ?? {}), w: size.w, h: size.h },
        })
        .then(load)
        .then(() => {
          clearRenderCache();
          onChanged();
        })
        .finally(() => setSizing(null));
    };
    document.body.style.cursor =
      edge === "x" ? "ew-resize" : edge === "y" ? "ns-resize" : "nwse-resize";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  /** Drags a card by its body; let go over another card and the two swap places. */
  function startMove(e: React.PointerEvent, p: MetaParam) {
    if (
      e.button !== 0 ||
      (e.target as Element).closest(
        "button, a, input, select, [role=separator]",
      )
    )
      return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let started = false;
    let over: number | null = null;
    const move = (ev: PointerEvent) => {
      if (!started && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      started = true;
      document.body.style.cursor = "grabbing";
      const card = document
        .elementFromPoint(ev.clientX, ev.clientY)
        ?.closest<HTMLElement>("[data-dash-param]");
      const id = card ? Number(card.dataset.dashParam) : null;
      over = id !== p.id ? id : null;
      setMoving({ id: p.id, over });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      const other = placed.find((x) => x.id === over);
      if (!started || !other) return setMoving(null);
      // Swapped in the list, then every place written again so the numbers stay distinct.
      const list = [...placed];
      const a = list.findIndex((x) => x.id === p.id);
      const b = list.findIndex((x) => x.id === other.id);
      [list[a], list[b]] = [list[b], list[a]];
      setParams(
        (all) =>
          all &&
          all.map((x) => {
            const k = list.findIndex((y) => y.id === x.id);
            return k < 0 ? x : { ...x, order_number: k + 1 };
          }),
      );
      void Promise.all(
        list.map((x, k) =>
          x.order_number === k + 1
            ? null
            : metaApi.updateParam(x.id, { order_number: k + 1 }),
        ),
      )
        .then(load)
        .then(() => {
          clearRenderCache();
          onChanged();
        })
        .finally(() => setMoving(null));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  if (failed)
    return (
      <p className="p-6 text-sm text-tertiary">
        {t("Its settings could not be loaded.")}
      </p>
    );
  if (!params)
    return (
      <div className="p-6">
        <div className="h-60 animate-pulse rounded-xl bg-secondary motion-reduce:animate-none" />
      </div>
    );

  return (
    <div className="p-6">
      <h2 className="mb-4 text-lg font-semibold text-primary">{meta.name}</h2>
      {placed.length ? (
        <div ref={grid}>
          <DashboardGrid>
            {placed.map((p) => {
              const { w, h } = sizing?.id === p.id ? sizing.size : placement(p);
              const on = sizing?.id === p.id;
              const handle = (edge: Edge, className: string, label: string) => (
                <div
                  role="separator"
                  aria-label={label}
                  title={label}
                  onPointerDown={(e) => startResize(e, p, edge)}
                  className={cx(
                    "absolute z-10 opacity-0 transition-opacity group-hover:opacity-100",
                    on && "opacity-100",
                    className,
                  )}
                />
              );
              return (
                <div
                  key={p.id}
                  data-dash-param={p.id}
                  title={t("Drag onto another chart to swap their places")}
                  onPointerDown={(e) => startMove(e, p)}
                  className={cx(
                    "group relative cursor-grab rounded-xl select-none",
                    spanClass(w),
                    (on || moving?.over === p.id) && "ring-2 ring-brand",
                    moving?.id === p.id && moving.over !== null && "opacity-50",
                  )}
                >
                  <ChartCard
                    metaId={p.ref_meta_id}
                    title={p.label_name}
                    height={cardHeight(h)}
                  />
                  {handle(
                    "x",
                    "top-3 -right-1.5 bottom-3 flex w-3 cursor-ew-resize items-center justify-center after:h-8 after:w-1 after:rounded-full after:bg-fg-brand-primary",
                    t("Drag to change its width"),
                  )}
                  {handle(
                    "y",
                    "-bottom-1.5 left-3 right-3 flex h-3 cursor-ns-resize items-center justify-center after:h-1 after:w-8 after:rounded-full after:bg-fg-brand-primary",
                    t("Drag to change its height"),
                  )}
                  {handle(
                    "xy",
                    "-right-1.5 -bottom-1.5 size-4 cursor-nwse-resize rounded-full bg-fg-brand-primary",
                    t("Drag to change its size"),
                  )}
                  {on && (
                    <span className="pointer-events-none absolute top-3 right-3 z-10 rounded-md bg-brand-solid px-2 py-0.5 text-xs font-semibold text-white">
                      {`${w}/12 · ${[t("Short"), t("Medium"), t("Tall")][h - 1]}`}
                    </span>
                  )}
                </div>
              );
            })}
          </DashboardGrid>
        </div>
      ) : (
        <div className="rounded-xl bg-primary px-6 py-12 text-center shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]">
          <EmptyArt kind="pie" className="mb-4" />
          <p className="text-md font-semibold text-primary">
            {t("No charts on this dashboard yet")}
          </p>
          <p className="mt-1 text-sm text-tertiary">
            {t("Drag charts here from the left.")}
          </p>
        </div>
      )}
    </div>
  );
}
