import { useRef, useState } from "react";
import type { MetaOption } from "../../lib/metaApi";
import {
  ChartCard,
  DashboardGrid,
  HEIGHTS,
  WIDTHS,
  cardHeight,
  spanClass,
} from "../../render/DashboardView";
import { EmptyArt } from "../../components/EmptyArt";
import { ButtonUtility } from "@/components/base/buttons/button-utility";
import { cx } from "@/utils/cx";
import { Plus, XClose } from "@untitledui/icons";
import { t } from "@/i18n";
import { useDashboardDraft, type Card } from "./dashboardDraft";

import { SkeletonCanvas } from '@/components/Skeletons';
type Size = { w: number; h: number };
type Edge = "x" | "y" | "xy";

/** The allowed value nearest to v. */
const nearest = (list: readonly number[], v: number) =>
  list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

/**
 * A dashboard on the project canvas: its charts as dashboards show them. A card is resized by
 * dragging its right edge, bottom edge or corner (widths snap to the 12-column grid's sizes,
 * heights to its rows), moved by dragging it onto another (they swap), and taken off with its
 * ✕. Changes show at once and are saved with the page's Save button (see dashboardDraft).
 */
export function DashboardCanvas({
  meta,
  onAddCard,
  reloadKey,
}: {
  meta: MetaOption;
  /** Given: the end slot ("Drop a chart") is a button that adds a new card (figure) chart. */
  onAddCard?: () => void;
  /** Changes when the page wants it loaded again (when nothing waits to be saved). */
  reloadKey?: number;
}) {
  const { cards, change } = useDashboardDraft(meta.id, reloadKey);
  // The card being resized and its size so far (drawn; set when the drag ends).
  const [sizing, setSizing] = useState<{ key: string; size: Size } | null>(
    null,
  );
  const grid = useRef<HTMLDivElement>(null);
  // A card being moved, and the card under the pointer it would swap places with.
  const [moving, setMoving] = useState<{
    key: string;
    over: string | null;
  } | null>(null);

  const addSlot = (className?: string) => (
    <button
      type="button"
      disabled={!onAddCard}
      onClick={() => onAddCard?.()}
      style={{ minHeight: cardHeight(1) }}
      className={cx(
        "flex items-center justify-center rounded-xl border border-dashed border-primary px-4 text-sm text-tertiary outline-focus-ring focus-visible:outline-2",
        onAddCard &&
          "hover:border-brand hover:bg-primary_hover hover:text-secondary",
        className,
      )}
    >
      <Plus className="mr-1 size-4" />
      {t("Drop a chart")}
    </button>
  );

  function startResize(e: React.PointerEvent, card: Card, edge: Edge) {
    e.preventDefault();
    e.stopPropagation();
    const from = { w: card.w, h: card.h };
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
      setSizing({ key: card.key, size });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      setSizing(null);
      if (size.w !== from.w || size.h !== from.h)
        change((list) =>
          list.map((c) => (c.key === card.key ? { ...c, ...size } : c)),
        );
    };
    document.body.style.cursor =
      edge === "x" ? "ew-resize" : edge === "y" ? "ns-resize" : "nwse-resize";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  /** Drags a card by its body; let go over another card and the two swap places. */
  function startMove(e: React.PointerEvent, card: Card) {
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
    let over: string | null = null;
    const move = (ev: PointerEvent) => {
      if (!started && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      started = true;
      document.body.style.cursor = "grabbing";
      const under = document
        .elementFromPoint(ev.clientX, ev.clientY)
        ?.closest<HTMLElement>("[data-dash-card]");
      const key = under?.dataset.dashCard ?? null;
      over = key !== card.key ? key : null;
      setMoving({ key: card.key, over });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      setMoving(null);
      if (!started || !over) return;
      const other = over;
      change((list) => {
        const next = [...list];
        const a = next.findIndex((x) => x.key === card.key);
        const b = next.findIndex((x) => x.key === other);
        if (a < 0 || b < 0) return list;
        [next[a], next[b]] = [next[b], next[a]];
        return next;
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  if (!cards)
    return (
      <div className="p-6">
        <SkeletonCanvas className="h-60" />
      </div>
    );

  return (
    <div className="p-6">
      <h2 className="mb-4 text-lg font-semibold text-primary">{meta.name}</h2>
      {cards.length ? (
        <div ref={grid}>
          <DashboardGrid>
            {cards.map((card) => {
              const { w, h } = sizing?.key === card.key ? sizing.size : card;
              const on = sizing?.key === card.key;
              const handle = (edge: Edge, className: string, label: string) => (
                <div
                  role="separator"
                  aria-label={label}
                  title={label}
                  onPointerDown={(e) => startResize(e, card, edge)}
                  className={cx(
                    "absolute z-10 opacity-0 transition-opacity group-hover:opacity-100",
                    on && "opacity-100",
                    className,
                  )}
                />
              );
              return (
                <div
                  key={card.key}
                  data-dash-card={card.key}
                  title={t("Drag onto another chart to swap their places")}
                  onPointerDown={(e) => startMove(e, card)}
                  className={cx(
                    "group relative cursor-grab rounded-xl select-none",
                    spanClass(w),
                    (on || moving?.over === card.key) && "ring-2 ring-brand",
                    moving?.key === card.key &&
                      moving.over !== null &&
                      "opacity-50",
                  )}
                >
                  {card.chart ? (
                    <ChartCard
                      metaId={card.chart}
                      title={card.label}
                      height={cardHeight(h)}
                    />
                  ) : (
                    // A chart made with the card: drawn once it is saved.
                    <div
                      style={{ height: cardHeight(h) }}
                      className="flex flex-col rounded-xl bg-primary p-4 shadow-xs ring-1 ring-secondary"
                    >
                      <p className="text-sm font-semibold text-primary">
                        {card.label ?? card.newChart?.name}
                      </p>
                      <p className="mt-1 text-sm text-tertiary">
                        {t("A new figure, made when you save.")}
                      </p>
                    </div>
                  )}
                  <div className="absolute top-2 right-2 z-20 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                    <ButtonUtility
                      size="xs"
                      color="tertiary"
                      icon={XClose}
                      tooltip={t("Remove from dashboard")}
                      aria-label={t("Remove from dashboard")}
                      onPress={() =>
                        change((list) => list.filter((c) => c.key !== card.key))
                      }
                    />
                  </div>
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
            {addSlot(spanClass(3))}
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
          {onAddCard && addSlot("mx-auto mt-6 w-56")}
        </div>
      )}
    </div>
  );
}
