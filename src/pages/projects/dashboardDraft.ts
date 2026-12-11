import { useEffect, useReducer } from "react";
import { saveTogether } from "../../lib/api";
import { metaApi, type MetaParam } from "../../lib/metaApi";
import { clearRenderCache } from "../../render/definitions";
import { chartParams, placement } from "../../render/DashboardView";
import { usePendingSave } from "../metas/PendingSaves";

/** A chart made with its card (the canvas's "Drop a chart"): made when the card is saved. */
export interface NewChart {
  code: string;
  name: string;
  typeId: number;
  /** The project it is put in, beside the dashboard. */
  projectId: number;
  parentId: number | null;
  projectOrder: number;
}

/** A chart on a dashboard, as shown: id once saved, chart null while its new chart is unsaved. */
export interface Card {
  key: string;
  id?: number;
  chart: number | null;
  label: string | null;
  field: string;
  w: number;
  h: number;
  /** The rest of its json_config, kept as it was. */
  config: Record<string, unknown>;
  newChart?: NewChart;
}

type Entry = {
  saved: Card[] | null;
  draft: Card[] | null;
  version: number;
  listeners: Set<() => void>;
  loading?: Promise<void>;
};

/**
 * Dashboards' layouts as changed and not saved yet, shared by the canvas and the right
 * panel's Layout list so both show the same and either can change it. Saved with the page's
 * Save button (one transaction), or shortly after a change where there is none.
 */
const store = new Map<number, Entry>();

function entry(metaId: number): Entry {
  let e = store.get(metaId);
  if (!e)
    store.set(
      metaId,
      (e = { saved: null, draft: null, version: 0, listeners: new Set() }),
    );
  return e;
}

function tell(e: Entry) {
  e.version++;
  e.listeners.forEach((l) => l());
}

const cardOf = (p: MetaParam & { ref_meta_id: number }): Card => {
  const { w, h } = placement(p);
  return {
    key: `p${p.id}`,
    id: p.id,
    chart: p.ref_meta_id,
    label: p.label_name,
    field: p.field_path ?? "",
    w,
    h,
    config: p.json_config ?? {},
  };
};

/** Loaded from the server; again only when nothing waits to be saved (force: even then). */
function load(metaId: number, force = false): Promise<void> {
  const e = entry(metaId);
  if (e.loading) return e.loading;
  if (e.saved && !force && planDashboard(metaId, e.saved, e.draft ?? []).count)
    return Promise.resolve();
  e.loading = metaApi
    .params(metaId)
    .then((list) => {
      const cards = chartParams(list)
        .sort((a, b) => a.order_number - b.order_number)
        .map(cardOf);
      // Kept with its order as the server has it, to see what moved.
      e.saved = cards.map((c, i) => ({
        ...c,
        config: {
          ...c.config,
          _order: list.find((p) => p.id === c.id)?.order_number ?? i + 1,
        },
      }));
      e.draft = cards;
      tell(e);
    })
    .finally(() => {
      e.loading = undefined;
    });
  return e.loading;
}

const chartRef = (c: Card) => `chart-${c.key}`;

/** What saving takes: charts and cards to make, cards moved or resized, cards taken off. */
function planDashboard(metaId: number, saved: Card[], draft: Card[]) {
  const was = new Map(saved.map((c) => [c.key, c]));
  const now = new Set(draft.map((c) => c.key));
  const creates = draft
    .filter((c) => !c.id)
    .map((c, _i) => ({ card: c, order: draft.indexOf(c) + 1 }));
  const updates: { id: number; patch: Partial<MetaParam> }[] = [];
  draft.forEach((c, i) => {
    const before = c.id ? was.get(c.key) : undefined;
    if (!before || !c.id) return;
    const patch: Partial<MetaParam> = {};
    if (before.config._order !== i + 1) patch.order_number = i + 1;
    if (before.w !== c.w || before.h !== c.h)
      patch.json_config = { ...c.config, w: c.w, h: c.h };
    if (Object.keys(patch).length) updates.push({ id: c.id, patch });
  });
  const deletes = saved
    .filter((c) => c.id && !now.has(c.key))
    .map((c) => c.id!);
  void metaId;
  return {
    creates,
    updates,
    deletes,
    count: creates.length + updates.length + deletes.length,
  };
}

async function save(metaId: number) {
  const e = entry(metaId);
  if (!e.saved || !e.draft) return;
  const draft = e.draft;
  const plan = planDashboard(metaId, e.saved, draft);
  if (!plan.count) return;
  // Called in order (see saveTogether): new charts, then their cards and project rows, then the rest.
  const charts = new Map<string, Promise<{ id: number }>>();
  const cards = new Map<string, Promise<{ id: number }>>();
  const calls: Promise<unknown>[] = [];
  for (const { card } of plan.creates) {
    if (!card.newChart) continue;
    const n = card.newChart;
    const made = metaApi.create(
      {
        code: n.code,
        name: n.name,
        type_id: n.typeId,
        json_config: { type: "kpi" },
      },
      chartRef(card),
    );
    charts.set(card.key, made);
    calls.push(
      made,
      metaApi.createParam(n.projectId, {
        label_name: n.name,
        param_name: n.code,
        field_path: n.code,
        data_type: "string",
        ref_meta_id: `@ref:${chartRef(card)}` as unknown as number,
        parent_id: n.parentId,
        order_number: n.projectOrder,
        is_show: true,
      }),
    );
  }
  for (const { card, order } of plan.creates) {
    const made = metaApi.createParam(metaId, {
      label_name: card.label,
      param_name: card.field,
      field_path: card.field,
      data_type: "chart",
      ref_meta_id: (card.newChart
        ? `@ref:${chartRef(card)}`
        : card.chart) as number,
      json_config: { ...card.config, w: card.w, h: card.h },
      order_number: order,
      is_show: true,
    });
    cards.set(card.key, made);
    calls.push(made);
  }
  for (const u of plan.updates) calls.push(metaApi.updateParam(u.id, u.patch));
  for (const id of plan.deletes) calls.push(metaApi.removeParam(id));
  await Promise.all(calls);

  // Saved: the cards made get their ids and charts (same keys), and what was sent is the server's now.
  const ids = new Map<string, number>();
  const chartIds = new Map<string, number>();
  for (const [key, p] of cards) ids.set(key, (await p).id);
  for (const [key, p] of charts) chartIds.set(key, (await p).id);
  const settle = (c: Card): Card => {
    const id = ids.get(c.key) ?? c.id;
    const chart = chartIds.get(c.key) ?? c.chart;
    return chartIds.has(c.key) || ids.has(c.key)
      ? { ...c, id, chart, newChart: undefined }
      : c;
  };
  e.saved = draft.map((c, i) => ({
    ...settle(c),
    config: { ...c.config, _order: i + 1 },
  }));
  e.draft = (e.draft ?? []).map(settle);
  clearRenderCache();
  tell(e);
}

/** A dashboard's cards as shown (null while loading), and how to change them. */
export function useDashboardDraft(metaId: number, reloadKey?: number) {
  const e = entry(metaId);
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    e.listeners.add(redraw);
    void load(metaId);
    return () => void e.listeners.delete(redraw);
  }, [metaId, e]);
  useEffect(() => {
    if (reloadKey) void load(metaId);
  }, [metaId, reloadKey]);

  const plan =
    e.saved && e.draft ? planDashboard(metaId, e.saved, e.draft) : null;
  const dirty = !!plan && plan.count > 0;
  const held = usePendingSave(
    `dashboard:${metaId}`,
    dirty,
    () => save(metaId),
    e.version,
    plan && {
      added: plan.creates.length,
      changed: plan.updates.length,
      deleted: plan.deletes.length,
    },
  );
  // With no Save button (a meta's own page): saved shortly after each change.
  useEffect(() => {
    if (held || !dirty) return;
    const timer = window.setTimeout(
      () => void saveTogether([() => save(metaId)]),
      400,
    );
    return () => window.clearTimeout(timer);
  }, [held, dirty, metaId, e.version]);

  return {
    cards: e.draft,
    /** Changes the cards as shown (saved with the rest). */
    change(update: (cards: Card[]) => Card[]) {
      if (!e.draft) return;
      e.draft = update(e.draft);
      tell(e);
    },
  };
}

let fresh = 0;
/** A key for a card not saved yet. */
export const newCardKey = () => `n${Date.now().toString(36)}${fresh++}`;

/** Changes a dashboard's cards as shown, from outside its canvas (e.g. a chart clicked on the left). */
export function changeDashboard(
  metaId: number,
  update: (cards: Card[]) => Card[],
) {
  const e = entry(metaId);
  if (!e.draft) return;
  e.draft = update(e.draft);
  tell(e);
}

/** The field names a dashboard's cards use, saved or not (for a new one to be different). */
export function dashboardFields(metaId: number): Set<string> {
  const e = entry(metaId);
  return new Set([...(e.saved ?? []), ...(e.draft ?? [])].map((c) => c.field));
}
