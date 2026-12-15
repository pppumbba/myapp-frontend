import { useCallback, useContext, useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Globe01, HelpCircle, Plus } from '@untitledui/icons';
import { CodeEditor } from '@/components/CodeEditor';
import { createPortal } from 'react-dom';
import { InspectorSection, InspectorTabs } from '../studio/StudioInspector';
import { ComboField } from '../../components/ComboField';
import { StatusBadge } from '../../render/StatusDialog';
import { Tooltip, TooltipTrigger } from '@/components/base/tooltip/tooltip';
import { CanvasFullscreen, CanvasFullscreenButton } from '../../components/CanvasFullscreen';
import { ApiError } from '../../lib/api';
import type { Meta, MetaOption } from '../../lib/metaApi';
import { PendingSaves, usePendingSave } from './PendingSaves';
import { workflowApi, type Point, type WfmStatus, type WfmTransition, type WorkflowLayout } from '../../lib/workflowApi';
import { Alert } from '../../components/ui';
import { ConfirmDialog, Modal } from '../../components/Modal';
import { Section } from '../../components/form';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { NativeSelect } from '@/components/base/select/select-native';
import { MetaLookupField, metaChoices } from './MetaLookupField';
import { TextArea } from '@/components/base/textarea/textarea';
import { Toggle } from '@/components/base/toggle/toggle';
import { palette } from '../../render/palette';
import { t } from '@/i18n';
import { SaveButton } from '@/components/SaveButton';
import { accessApi, type Role, type StatusPermission } from '../../lib/accessApi';
import { RoleLines } from '../../components/RoleLines';

const NODE_W = 176;
const NODE_H = 56;
const START = 40;
const COLORS = Object.keys(palette);

type Rect = { x: number; y: number; w: number; h: number };

/** Where the line from a box's centre towards (tx, ty) leaves the box. */
function edgePoint(r: Rect, tx: number, ty: number): Point {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const dx = tx - cx;
  const dy = ty - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const s = 1 / Math.max(Math.abs(dx) / (r.w / 2), Math.abs(dy) / (r.h / 2));
  return { x: cx + dx * s, y: cy + dy * s };
}

/** A default spot for a status the layout doesn't place yet: a grid, four across. */
const defaultSpot = (i: number): Point => ({ x: 130 + (i % 4) * 220, y: 50 + Math.floor(i / 4) * 140 });

/**
 * The workflow designer. Statuses are boxes you drag around; drag from a box's dot (or the
 * start circle's) onto another box to add a transition. Double-click a box or an arrow to
 * edit it. Positions are saved in the workflow meta's json_config.layout.
 */
/** fill: the canvas takes the window's height (a full-size modal) instead of a fixed one. */
/** Drag data for a status dropped on the workflow canvas from outside (the project manager's Statuses list): the status as JSON, copied into the workflow. */
export const WFM_STATUS_DRAG = 'application/x-wfm-status';

export function WorkflowDesigner({
  meta,
  options,
  fill = false,
  tipped = false,
  onLoose,
  addSignal,
  onAddRequest,
  propsHost,
  unpick,
  onPick,
  onPartName,
}: {
  meta: Meta;
  options: MetaOption[];
  fill?: boolean;
  /** On the project manager's canvas: no header or Add status; double-click an empty spot adds a status. */
  tipped?: boolean;
  /** Given: the global statuses are reported here, to be dragged onto the canvas from a list (one this workflow hasn't placed isn't drawn). */
  onLoose?: (statuses: WfmStatus[]) => void;
  /** When n changes and id is this workflow: adds a status by that name, or opens Add a status without one. */
  addSignal?: { n: number; id: number; name?: string; global?: boolean; copy?: WfmStatus };
  /** Given: double-clicking the canvas asks for a new status here instead of opening Add a status. */
  onAddRequest?: () => void;
  /** Given (the project manager's right panel): clicking a status shows its settings and permissions there instead of a modal. */
  propsHost?: HTMLElement | null;
  /** Bumped to let go of the picked status. */
  unpick?: number;
  onPick?: (on: boolean) => void;
  onPartName?: (name: string | null) => void;
}) {
  const [statuses, setStatuses] = useState<WfmStatus[]>([]);
  const [transitions, setTransitions] = useState<WfmTransition[]>([]);
  // Changes held for the project page's Save button, drawn at once (before they are saved).
  const [statusLooks, setStatusLooks] = useState<Record<number, Partial<WfmStatus>>>({});
  const [moveLooks, setMoveLooks] = useState<Record<number, boolean>>({});
  const lookFor =
    <T,>(set: (f: (m: Record<number, T>) => Record<number, T>) => void, id: number) =>
    (look: T | null) =>
      set((m) => {
        const next = { ...m };
        if (look === null) delete next[id];
        else next[id] = look;
        return next;
      });
  const [layout, setLayout] = useState<WorkflowLayout>({});
  const [loading, setLoading] = useState(true);
  // On a page with a Save button (the project manager): statuses and moves added or deleted on the
  // canvas, and boxes moved, are drawn at once and saved with the rest. New ones have ids below 0
  // until then. base is what the server has (as loaded or last saved).
  const base = useRef<Shape | null>(null);
  const nextTemp = useRef(-1);
  const now = { statuses, transitions, layout };
  const nowRef = useRef(now);
  nowRef.current = now;
  const plan = base.current ? planWorkflow(base.current, now) : null;
  const holding = usePendingSave(
    `workflow:${meta.id}`,
    !!plan && plan.count > 0,
    () => saveDraft(),
    plan && JSON.stringify([statuses, transitions, layout]),
    plan && { added: plan.newStatuses.length + plan.newMoves.length, changed: plan.layoutChanged ? 1 : 0, deleted: plan.goneStatuses.length + plan.goneMoves.length },
  );

  /** Saves what the canvas holds: new statuses, then moves (to them by @ref), what was deleted, and where boxes sit. */
  async function saveDraft() {
    const from = base.current;
    const draft = nowRef.current;
    if (!from) return;
    const p = planWorkflow(from, draft);
    if (!p.count) return;
    const ref = (id: number | null) => (id !== null && id < 0 ? `@ref:s${-id}` : id);
    const madeStatuses = new Map<number, Promise<WfmStatus>>();
    const madeMoves = new Map<number, Promise<WfmTransition>>();
    const calls: Promise<unknown>[] = [];
    for (const x of p.newStatuses) {
      const call = workflowApi.createStatus(meta.id, { code: x.code, name: x.name, label_name: x.label_name, color: x.color, meta_id: x.meta_id }, `s${-x.id}`);
      madeStatuses.set(x.id, call);
      calls.push(call);
    }
    for (const m of p.newMoves) {
      const call = workflowApi.createTransition(meta.id, {
        prev_status_id: ref(m.prev_status_id) as number | null,
        next_status_id: ref(m.next_status_id) as number,
        is_transition: m.is_transition,
        criteria: m.criteria,
        ...(m.role_ids?.length ? { role_ids: m.role_ids } : {}),
      });
      madeMoves.set(m.id, call);
      calls.push(call);
    }
    for (const m of p.goneMoves) calls.push(workflowApi.removeTransition(m.id));
    for (const x of p.goneStatuses) calls.push(workflowApi.removeStatus(x.id));
    if (p.layoutChanged || p.newStatuses.length) {
      const keyed = Object.fromEntries(Object.entries(draft.layout.statuses ?? {}).map(([k, v]) => [String(ref(Number(k))), v]));
      calls.push(workflowApi.saveLayout(meta.id, { ...draft.layout, statuses: keyed } as WorkflowLayout));
    }
    await Promise.all(calls);

    // Saved: the new ones get their ids, and what was sent is what the server has.
    const ids = new Map<number, number>();
    for (const [tempId, call] of madeStatuses) ids.set(tempId, (await call).id);
    const moves = new Map<number, WfmTransition>();
    for (const [tempId, call] of madeMoves) moves.set(tempId, await call);
    const fix = (id: number | null) => (id !== null && id < 0 ? (ids.get(id) ?? id) : id);
    const settle = (shape: Shape): Shape => ({
      statuses: shape.statuses.map((x) => (ids.has(x.id) ? { ...x, id: ids.get(x.id)! } : x)),
      transitions: shape.transitions.map((m) => (moves.has(m.id) ? { ...m, ...moves.get(m.id)! } : { ...m, prev_status_id: fix(m.prev_status_id), next_status_id: fix(m.next_status_id)! })),
      layout: { ...shape.layout, statuses: Object.fromEntries(Object.entries(shape.layout.statuses ?? {}).map(([k, v]) => [String(fix(Number(k))), v])) },
    });
    base.current = settle(draft);
    setStatuses((list) => settle({ ...nowRef.current, statuses: list }).statuses);
    setTransitions((list) => settle({ ...nowRef.current, transitions: list }).transitions);
    setLayout((l) => settle({ ...nowRef.current, layout: l }).layout);
    setPickedId((id) => (id === null ? null : fix(id)));
    setPickedMoveId((id) => (id !== null && moves.has(id) ? moves.get(id)!.id : id));
  }
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<'saving' | 'saved' | null>(null);

  const canvas = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  // The canvas over the whole page (CanvasFullscreen).
  const [full, setFull] = useState(false);
  const exitFull = useCallback(() => setFull(false), []);
  const drag = useRef<{ id: number | 'start'; dx: number; dy: number; moved: boolean } | null>(null);
  const [drawing, setDrawing] = useState<{ from: number | null; to: Point } | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);

  const [editingStatus, setEditingStatus] = useState<WfmStatus | 'new' | null>(null);
  const [editingTransition, setEditingTransition] = useState<WfmTransition | null>(null);
  // The status shown in the right panel (propsHost given).
  const [pickedId, setPickedId] = useState<number | null>(null);
  // Or the transition shown there.
  const [pickedMoveId, setPickedMoveId] = useState<number | null>(null);
  // Or Start.
  const [startPicked, setStartPicked] = useState(false);
  // Boxes on the meta page; pills, as in a grid's status column, on the project canvas.
  const nodeW = tipped ? 150 : NODE_W;
  const nodeH = tipped ? 30 : NODE_H;
  // A pill is as wide as its text: each one's width, measured once drawn, so arrows meet its ends.
  const [pillW, setPillW] = useState<Record<number, number>>({});
  const measurePill = (id: number) => (el: HTMLDivElement | null) => {
    if (!el) return;
    const w = el.offsetWidth;
    setPillW((m) => (m[id] === w ? m : { ...m, [id]: w }));
  };
  const inPanel = propsHost !== undefined;
  const picked = statuses.find((x) => x.id === pickedId) ?? null;
  const pickedMove = transitions.find((x) => x.id === pickedMoveId) ?? null;
  // The Delete key on the picked status or move (the project canvas), asked first.
  const [keyDelete, setKeyDelete] = useState<{ status?: WfmStatus; move?: WfmTransition } | null>(null);
  const [keyDeleting, setKeyDeleting] = useState(false);
  useEffect(() => {
    if (!inPanel) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 'Delete' && e.key !== 'Backspace') || e.repeat) return;
      // Only with nothing typed into: the page itself or the canvas in focus.
      const focus = document.activeElement;
      if (focus && focus !== document.body && !canvas.current?.contains(focus)) return;
      if (picked) setKeyDelete({ status: picked });
      else if (pickedMove) setKeyDelete({ move: pickedMove });
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inPanel, picked, pickedMove]);
  const pick = (id: number | null) => {
    setPickedId(id);
    setPickedMoveId(null);
    setStartPicked(false);
    onPick?.(id !== null);
  };
  const pickMove = (id: number) => {
    setPickedMoveId(id);
    setPickedId(null);
    setStartPicked(false);
    onPick?.(true);
  };
  const pickStart = () => {
    setStartPicked(true);
    setPickedId(null);
    setPickedMoveId(null);
    onPick?.(true);
  };
  const moveName = (item: WfmTransition) => `${statusName(item.prev_status_id)} → ${statusName(item.next_status_id)}`;
  useEffect(() => {
    onPartName?.(picked ? picked.name : pickedMove ? moveName(pickedMove) : startPicked ? t('Start') : null);
    // moveName reads statuses, which picked/pickedMove follow.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked, pickedMove, startPicked, statuses, onPartName]);
  const firstUnpick = useRef(unpick);
  useEffect(() => {
    if (unpick === firstUnpick.current) return;
    firstUnpick.current = unpick;
    setPickedId(null);
    setPickedMoveId(null);
    setStartPicked(false);
  }, [unpick]);

  const load = useCallback(async () => {
    try {
      const def = await workflowApi.get(meta.id);
      const loaded = Array.isArray(def.layout) ? {} : def.layout;
      setStatuses(def.statuses);
      setTransitions(def.transitions);
      setLayout(loaded);
      base.current = { statuses: def.statuses, transitions: def.transitions, layout: loaded };
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("The workflow could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, [meta.id]);

  useEffect(() => {
    load();
  }, [load]);

  // Statuses no transition touches: listed outside the canvas when onLoose is given.
  // Statuses with no spot of their own yet: listed outside the canvas when onLoose is given.
  // With onLoose, global statuses this workflow hasn't placed yet: listed outside the canvas. Its own are always drawn.
  const looseIds = useMemo(
    () => new Set(onLoose ? statuses.filter((x) => x.workflow_meta_id === null && !layout.statuses?.[x.id]).map((x) => x.id) : []),
    [onLoose, statuses, layout],
  );
  /** Every box's spot to save: placed ones where they are, the rest on their default spot (an unplaced global one left out with onLoose). */
  const spots = (l: WorkflowLayout) =>
    Object.fromEntries(statuses.flatMap((x, i) => (l.statuses?.[x.id] ? [[x.id, l.statuses[x.id]]] : looseIds.has(x.id) ? [] : [[x.id, defaultSpot(i)]])));
  // A new status's name, typed on the canvas where it was double-clicked (the project canvas).
  const [naming, setNaming] = useState<(Point & { name: string }) | null>(null);
  /** A code made from a name (or a code to start from), kept apart from the others. */
  const codeFor = (name: string) => {
    const base = toCode(name) || 'status';
    return freeCode(base);
  };
  const freeCode = (base: string) => {
    const taken = new Set(statuses.map((x) => x.code));
    let code = base;
    for (let i = 2; taken.has(code); i++) code = `${base}_${i}`;
    return code;
  };
  useEffect(() => {
    // The global statuses, offered on the left to drag onto the canvas.
    if (onLoose && !loading) onLoose(statuses.filter((x) => x.workflow_meta_id === null));
  }, [onLoose, statuses, loading]);
  const lastSignal = useRef(addSignal?.n);
  useEffect(() => {
    if (!addSignal || addSignal.n === lastSignal.current) return;
    lastSignal.current = addSignal.n;
    if (addSignal.id !== meta.id) return;
    // A global status's copy, from its menu in the list.
    const c = addSignal.copy;
    if (c)
      return void addStatus({ code: freeCode(c.code), name: c.name, label_name: c.label_name, color: c.color, meta_id: c.meta_id }).catch((err) =>
        setError(err instanceof ApiError ? err.message : t('The status could not be added.')),
      );
    if (!addSignal.name) return setEditingStatus('new');
    // A name typed in a list: its code made from it.
    addStatus({ code: codeFor(addSignal.name), name: addSignal.name, label_name: null, color: null, meta_id: null }, addSignal.global).catch((err) =>
      setError(err instanceof ApiError ? err.message : t('The status could not be added.')),
    );
    // Only a new signal acts; statuses and addStatus are read as they are then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addSignal, meta.id]);

  const pos = useCallback((s: WfmStatus, i: number): Point => layout.statuses?.[s.id] ?? defaultSpot(i), [layout]);
  const start = layout.start ?? { x: 30, y: 58 };
  const rects = useMemo(() => new Map(statuses.flatMap((s, i) => (looseIds.has(s.id) ? [] : [[s.id, { ...pos(s, i), w: tipped ? (pillW[s.id] ?? nodeW) : nodeW, h: nodeH }]]))), [statuses, pos, looseIds, nodeW, nodeH, tipped, pillW]);
  const startRect: Rect = { ...start, w: START, h: START };
  const size = useMemo(() => {
    const all = [...rects.values(), startRect];
    // On the project canvas: just the drawing, with the same margin on every side; it starts at the top left.
    if (tipped) {
      const left = Math.min(...all.map((r) => r.x));
      const top = Math.min(...all.map((r) => r.y));
      return { w: Math.max(...all.map((r) => r.x + r.w)) + left, h: Math.max(...all.map((r) => r.y + r.h)) + top };
    }
    return { w: Math.max(960, ...all.map((r) => r.x + r.w + 80)), h: Math.max(440, ...all.map((r) => r.y + r.h + 80)) };
    // startRect is derived from layout, which rects already follow.
  }, [rects, start.x, start.y, tipped]);

  async function saveLayout(next: WorkflowLayout) {
    // Held: saved with the page's Save button (the layout is already drawn).
    if (holding) return;
    setSaved('saving');
    try {
      await workflowApi.saveLayout(meta.id, next);
      setSaved('saved');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("The layout could not be saved."));
      setSaved(null);
    }
  }

  /** Pointer position on the drawing, wherever it sits in the canvas (scroll included). */
  function point(e: { clientX: number; clientY: number }): Point {
    const r = sheet.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function startDrag(e: ReactPointerEvent, id: number | 'start', at: Point) {
    if (e.button !== 0) return;
    const p = point(e);
    drag.current = { id, dx: p.x - at.x, dy: p.y - at.y, moved: false };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  }

  function onDragMove(e: ReactPointerEvent) {
    const d = drag.current;
    if (!d) return;
    const p = point(e);
    const at = { x: Math.max(0, Math.round(p.x - d.dx)), y: Math.max(0, Math.round(p.y - d.dy)) };
    d.moved = true;
    setLayout((l) => (d.id === 'start' ? { ...l, start: at } : { ...l, statuses: { ...l.statuses, [d.id]: at } }));
  }

  function endDrag() {
    const d = drag.current;
    drag.current = null;
    if (inPanel && d && !d.moved) {
      if (d.id === 'start') pickStart();
      else pick(d.id);
    }
    if (d?.moved) {
      // Save every box's spot, including ones still on their default spot.
      setLayout((l) => {
        const next = { start: l.start ?? start, statuses: spots(l) };
        saveLayout(next);
        return next;
      });
    }
  }

  function startDrawing(e: ReactPointerEvent, from: number | null) {
    if (e.button !== 0) return;
    e.stopPropagation();
    setDrawing({ from, to: point(e) });
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  }

  async function endDrawing(e: ReactPointerEvent) {
    const d = drawing;
    setDrawing(null);
    if (!d) return;
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-status-id]');
    const to = target ? Number(target.getAttribute('data-status-id')) : null;
    if (!to || to === d.from) return;
    try {
      await addMove(d.from, to);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("The transition could not be added."));
    }
  }

  // Arrows between boxes; a pair joined both ways bends apart so both stay visible.
  const edges = transitions.flatMap((item) => {
    const from = item.prev_status_id ? rects.get(item.prev_status_id) : startRect;
    const to = rects.get(item.next_status_id);
    if (!from || !to) return [];
    const fc = { x: from.x + from.w / 2, y: from.y + from.h / 2 };
    const tc = { x: to.x + to.w / 2, y: to.y + to.h / 2 };
    const both = transitions.some((o) => o.prev_status_id === item.next_status_id && o.next_status_id === item.prev_status_id);
    const len = Math.hypot(tc.x - fc.x, tc.y - fc.y) || 1;
    const normal = { x: -(tc.y - fc.y) / len, y: (tc.x - fc.x) / len };
    const bend = both ? 26 : 0;
    const mid = { x: (fc.x + tc.x) / 2 + normal.x * bend, y: (fc.y + tc.y) / 2 + normal.y * bend };
    const a = edgePoint(from, mid.x, mid.y);
    const b = edgePoint(to, mid.x, mid.y);
    const ctrl = { x: 2 * mid.x - (a.x + b.x) / 2, y: 2 * mid.y - (a.y + b.y) / 2 };
    return [{ t: item, d: `M ${a.x} ${a.y} Q ${ctrl.x} ${ctrl.y} ${b.x} ${b.y}`, mid }];
  });

  /** A global status dropped from the list: this workflow gets its own copy, where it fell or beside the box it fell on (with a move from that box). */
  async function dropStatus(e: ReactDragEvent) {
    let from: WfmStatus;
    try {
      from = JSON.parse(e.dataTransfer.getData(WFM_STATUS_DRAG));
    } catch {
      return;
    }
    e.preventDefault();
    const box = (e.target as Element).closest('[data-status-id], [data-wf-start]');
    const prevId = !box ? undefined : box.hasAttribute('data-wf-start') ? null : Number(box.getAttribute('data-status-id'));
    const p = point(e);
    const near = prevId === undefined ? null : prevId ? rects.get(prevId)! : startRect;
    const at = near ? { x: near.x + near.w + 80, y: near.y + near.h / 2 - nodeH / 2 } : { x: Math.max(0, Math.round(p.x - 40)), y: Math.max(0, Math.round(p.y - nodeH / 2)) };
    try {
      const copy = await addStatus({ code: freeCode(from.code), name: from.name, label_name: from.label_name, color: from.color, meta_id: from.meta_id }, false, at);
      if (prevId !== undefined) await addMove(prevId, copy.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('The status could not be added.'));
    }
  }

  /** A move from one status (null: Start) to another; held, it is drawn now and made on Save. */
  async function addMove(prev: number | null, next: number) {
    const item: WfmTransition = holding
      ? { id: nextTemp.current--, prev_status_id: prev, next_status_id: next, criteria: null, prev_id: null, next_id: null, source_id: null, is_transition: true, workflow_meta_id: meta.id, role_ids: [] }
      : await workflowApi.createTransition(meta.id, { prev_status_id: prev, next_status_id: next, is_transition: true });
    setTransitions((list) => [...list, item]);
    return item;
  }

  /** Takes a status off (its moves go with it): held, at once on the canvas; else on the server. */
  async function removeStatusNow(id: number) {
    if (holding) {
      setStatuses((list) => list.filter((x) => x.id !== id));
      setTransitions((list) => list.filter((m) => m.prev_status_id !== id && m.next_status_id !== id));
      setLayout((l) => {
        const rest = { ...(l.statuses ?? {}) };
        delete rest[id];
        return { ...l, statuses: rest };
      });
      pick(null);
      return;
    }
    await workflowApi.removeStatus(id);
    pick(null);
    await load();
  }

  async function removeMoveNow(id: number) {
    if (!holding) await workflowApi.removeTransition(id);
    setTransitions((list) => list.filter((x) => x.id !== id));
  }

  async function addStatus(input: { code: string; name: string; label_name: string | null; color: string | null; meta_id: number | null }, global = false, at?: Point) {
    const s: WfmStatus = global
      ? await workflowApi.createGlobalStatus(input)
      : holding
        ? { id: nextTemp.current--, workflow_meta_id: meta.id, ...input }
        : await workflowApi.createStatus(meta.id, input);
    setStatuses((list) => [...list, s]);
    // A global one is listed outside the canvas (onLoose): no spot until it is dropped on it.
    if (global && onLoose && !at) return s;
    const next = { start: layout.start ?? start, statuses: { ...spots(layout), [s.id]: at ?? defaultSpot(statuses.length) } };
    setLayout(next);
    saveLayout(next);
    return s;
  }

  if (loading) return <div className="h-96 animate-pulse rounded-xl bg-primary shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)] motion-reduce:animate-none" />;

  const forms = options.filter((o) => o.type === 'form');
  const statusName = (id: number | null) => (id ? (statuses.find((s) => s.id === id)?.name ?? `#${id}`) : 'Start');

  // Shown in the header, and again above the canvas when it is full screen.
  const actions = (
    <>
        {saved && <span className="text-xs text-tertiary">{saved === 'saving' ? t("Saving layout…") : t("Layout saved")}</span>}
        {!tipped && (
          <Button size="sm" iconLeading={Plus} onPress={() => setEditingStatus('new')}>
            {t("Add status")}
          </Button>
        )}
    </>
  );

  return (
    <section aria-labelledby="workflow-heading">
      <div className={tipped ? 'sr-only' : 'mb-3 flex flex-wrap items-end justify-between gap-3'}>
        <div>
          <h2 id="workflow-heading" className="flex items-center gap-2 text-lg font-semibold text-primary">
            {t("Workflow")}
            {tipped && (
              <Tooltip title={t("Drag boxes to arrange them. Drag from a box’s dot onto another box to add a transition. Double-click a box or an arrow to edit it.")} placement="bottom">
                <TooltipTrigger
                  aria-label={t('How to use the canvas')}
                  className="cursor-pointer text-fg-quaternary transition duration-200 hover:text-fg-quaternary_hover focus:text-fg-quaternary_hover"
                >
                  <HelpCircle className="size-4" />
                </TooltipTrigger>
              </Tooltip>
            )}
          </h2>
          {!tipped && (
            <p className="text-sm text-tertiary">
              {t("Drag boxes to arrange them. Drag from a box’s dot onto another box to add a transition. Double-click a box or an arrow to edit it.")}
            </p>
          )}
        </div>
        <div className="flex items-center gap-3">{actions}</div>
      </div>

      <CanvasFullscreen full={full} onExit={exitFull} title={meta.name || t("Workflow")} actions={actions}>
      {error && (
        <div className="mb-3">
          <Alert>{error}</Alert>
        </div>
      )}
      {!meta.table_name && (
        <div className="mb-3">
          <Alert>{t("Set this workflow’s table (Edit at the top) to the table its records live in. That table needs a status_id column.")}</Alert>
        </div>
      )}

      <div className={full ? 'relative min-h-0 flex-1' : 'relative'}>
      <CanvasFullscreenButton full={full} onToggle={() => setFull((on) => !on)} />
      <div
        ref={canvas}
        className={`relative ${full ? `h-full${tipped ? ' flex' : ''}` : tipped ? 'flex h-[calc(100dvh-10.25rem)] min-h-[16rem]' : fill ? 'h-[calc(100dvh-20rem)] min-h-[16rem]' : 'h-[30rem]'} overflow-auto rounded-xl bg-primary shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)] select-none`}
        style={{ backgroundImage: 'radial-gradient(var(--color-border-secondary) 1px, transparent 1px)', backgroundSize: '20px 20px' }}
        onDoubleClick={(e) => {
          if (tipped && e.target === e.currentTarget) {
            if (inPanel) pick(null);
            if (onLoose) setNaming({ ...point(e), name: '' });
            else if (onAddRequest) onAddRequest();
            else setEditingStatus('new');
          }
        }}
        onDragOver={(e) => {
          if (!onLoose || !e.dataTransfer.types.includes(WFM_STATUS_DRAG)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }}
        onDrop={(e) => {
          if (onLoose && e.dataTransfer.types.includes(WFM_STATUS_DRAG)) void dropStatus(e);
        }}
      >
        <div
          ref={sheet}
          className={tipped ? 'relative shrink-0' : 'relative'}
          style={{ width: size.w, height: size.h }}
          onDoubleClick={(e) => {
            if (e.target !== e.currentTarget) return;
            if (inPanel) pick(null);
            if (onLoose) setNaming({ ...point(e), name: '' });
            else if (onAddRequest) onAddRequest();
            else setEditingStatus('new');
          }}
        >
          <svg className="pointer-events-none absolute inset-0" width={size.w} height={size.h} aria-hidden="true">
            <defs>
              <marker id="wf-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0 10 5 0 10z" className="fill-fg-quaternary" />
              </marker>
              <marker id="wf-arrow-on" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0 10 5 0 10z" className="fill-fg-brand-primary" />
              </marker>
            </defs>
            {edges.map(({ t: item, d }) => (
              <g key={item.id}>
                <path
                  d={d}
                  fill="none"
                  strokeWidth={hovered === item.id || pickedMoveId === item.id ? 2.25 : 1.75}
                  strokeDasharray={(moveLooks[item.id] ?? item.is_transition) ? undefined : '6 5'}
                  markerEnd={`url(#${hovered === item.id || pickedMoveId === item.id ? 'wf-arrow-on' : 'wf-arrow'})`}
                  className={hovered === item.id || pickedMoveId === item.id ? 'stroke-fg-brand-primary' : 'stroke-fg-quaternary'}
                />
                {/* A wide invisible stroke makes the arrow easy to hit. */}
                <path
                  d={d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  className="cursor-pointer"
                  style={{ pointerEvents: 'stroke' }}
                  onPointerEnter={() => setHovered(item.id)}
                  onPointerLeave={() => setHovered(null)}
                  onClick={() => inPanel && pickMove(item.id)}
                  onDoubleClick={() => (inPanel ? pickMove(item.id) : setEditingTransition(item))}
                >
                  <title>{`${statusName(item.prev_status_id)} → ${statusName(item.next_status_id)}${item.criteria ? ` when ${item.criteria}` : ''}`}</title>
                </path>
              </g>
            ))}
            {drawing && (
              <line
                x1={drawing.from ? rects.get(drawing.from)!.x + rects.get(drawing.from)!.w : start.x + START}
                y1={drawing.from ? rects.get(drawing.from)!.y + nodeH / 2 : start.y + START / 2}
                x2={drawing.to.x}
                y2={drawing.to.y}
                strokeWidth={2}
                strokeDasharray="4 4"
                markerEnd="url(#wf-arrow-on)"
                className="stroke-fg-brand-primary"
              />
            )}
          </svg>

          {edges
            .filter(({ t: item }) => item.criteria)
            .map(({ t: item, mid }) => (
              <button
                key={`label-${item.id}`}
                type="button"
                onClick={() => inPanel && pickMove(item.id)}
                onDoubleClick={() => (inPanel ? pickMove(item.id) : setEditingTransition(item))}
                onPointerEnter={() => setHovered(item.id)}
                onPointerLeave={() => setHovered(null)}
                className="absolute max-w-44 -translate-x-1/2 -translate-y-1/2 truncate rounded-md bg-primary px-1.5 py-0.5 font-mono text-[11px] text-tertiary shadow-xs ring-1 ring-secondary"
                style={{ left: mid.x, top: mid.y }}
                title={item.criteria ?? undefined}
              >
                {item.criteria}
              </button>
            ))}

          {/* Start: records without a status leave from here. */}
          <div
            data-wf-start
            className={`absolute flex cursor-grab items-center justify-center rounded-full bg-brand-solid ${startPicked ? 'ring-2 ring-brand ring-offset-2 ring-offset-bg-primary' : ''} text-[10px] font-semibold text-white shadow-sm active:cursor-grabbing`}
            style={{ left: start.x, top: start.y, width: START, height: START, touchAction: 'none' }}
            onPointerDown={(e) => startDrag(e, 'start', start)}
            onPointerMove={onDragMove}
            onPointerUp={endDrag}
            title={t("Start: where records without a status begin")}
          >
            {t("Start")}
            <span
              role="button"
              aria-label={t("Draw a transition from Start")}
              className="absolute top-1/2 -right-1.5 size-3 -translate-y-1/2 cursor-crosshair rounded-full bg-primary ring-2 ring-brand"
              style={{ touchAction: 'none' }}
              onPointerDown={(e) => startDrawing(e, null)}
              onPointerMove={(e) => setDrawing((d) => d && { ...d, to: point(e) })}
              onPointerUp={endDrawing}
            />
          </div>

          {statuses.map((saved, i) => {
            const s = statusLooks[saved.id] ? { ...saved, ...statusLooks[saved.id] } : saved;
            if (looseIds.has(s.id)) return null;
            const at = pos(s, i);
            const swatch = palette[(s.color ?? 'gray') as keyof typeof palette] ?? palette.gray;
            if (tipped)
              return (
                <div
                  key={s.id}
                  ref={measurePill(s.id)}
                  data-status-id={s.id}
                  className={`absolute flex w-max max-w-72 cursor-grab items-center gap-1.5 rounded-full pr-6 pl-2.5 text-xs font-medium whitespace-nowrap shadow-xs ring-inset active:cursor-grabbing ${swatch.chip} ${
                    (drawing && drawing.from !== s.id) || pickedId === s.id ? 'ring-2 ring-brand' : 'ring-1'
                  }`}
                  style={{ left: at.x, top: at.y, height: nodeH, touchAction: 'none' }}
                  title={`${s.code}${s.meta_id ? t(' · asks a form') : ''}`}
                  onPointerDown={(e) => startDrag(e, s.id, at)}
                  onPointerMove={onDragMove}
                  onPointerUp={endDrag}
                >
                  <span className={`size-1.5 shrink-0 rounded-full ${swatch.dot}`} aria-hidden="true" />
                  <span className="min-w-0 truncate">{s.label_name || s.name}</span>
                  {s.workflow_meta_id === null && <Globe01 className="size-3 shrink-0 opacity-70" aria-label={t('Global status')} />}
                  <span
                    role="button"
                    aria-label={t('Draw a transition from {name}', { name: s.name })}
                    className="absolute top-1/2 right-1.5 size-3 -translate-y-1/2 cursor-crosshair rounded-full bg-primary ring-2 ring-fg-quaternary hover:ring-brand"
                    style={{ touchAction: 'none' }}
                    onPointerDown={(e) => startDrawing(e, s.id)}
                    onPointerMove={(e) => setDrawing((d) => d && { ...d, to: point(e) })}
                    onPointerUp={endDrawing}
                  />
                </div>
              );
            return (
              <div
                key={s.id}
                data-status-id={s.id}
                className={`absolute flex cursor-grab items-center overflow-hidden rounded-lg bg-primary shadow-sm ring-1 active:cursor-grabbing ${
                  drawing && drawing.from !== s.id ? 'ring-2 ring-brand' : 'ring-secondary'
                }`}
                style={{ left: at.x, top: at.y, width: NODE_W, height: NODE_H, touchAction: 'none' }}
                onPointerDown={(e) => startDrag(e, s.id, at)}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                onDoubleClick={() => setEditingStatus(s)}
              >
                <span className={`h-full w-1.5 shrink-0 ${swatch.dot}`} aria-hidden="true" />
                <span className="min-w-0 flex-1 px-3">
                  <span className="block truncate text-sm font-semibold text-primary">{s.label_name || s.name}</span>
                  <span className="block truncate font-mono text-[11px] text-quaternary">
                    {s.code}
                    {s.meta_id ? t(" · asks a form") : ''}
                  </span>
                </span>
                <span
                  role="button"
                  aria-label={t('Draw a transition from {name}', { name: s.name })}
                  className="absolute top-1/2 right-1 size-3 -translate-y-1/2 cursor-crosshair rounded-full bg-primary ring-2 ring-fg-quaternary hover:ring-brand"
                  style={{ touchAction: 'none' }}
                  onPointerDown={(e) => startDrawing(e, s.id)}
                  onPointerMove={(e) => setDrawing((d) => d && { ...d, to: point(e) })}
                  onPointerUp={endDrawing}
                />
              </div>
            );
          })}

          {naming && (
            <input
              autoFocus
              aria-label={t('New status name')}
              placeholder={t('New status name')}
              value={naming.name}
              onChange={(e) => setNaming({ ...naming, name: e.target.value })}
              onPointerDown={(e) => e.stopPropagation()}
              onBlur={() => !naming.name.trim() && setNaming(null)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') return setNaming(null);
                if (e.key !== 'Enter' || !naming.name.trim()) return;
                const name = naming.name.trim();
                const at = { x: Math.max(0, Math.round(naming.x - 20)), y: Math.max(0, Math.round(naming.y - nodeH / 2)) };
                setNaming(null);
                addStatus({ code: codeFor(name), name, label_name: null, color: null, meta_id: null }, false, at).catch((err) =>
                  setError(err instanceof ApiError ? err.message : t('The status could not be added.')),
                );
              }}
              className="absolute z-10 w-44 rounded-full bg-primary px-3 py-1 text-xs text-primary shadow-xs ring-2 ring-brand outline-none placeholder:text-placeholder"
              style={{ left: Math.max(0, naming.x - 20), top: Math.max(0, naming.y - nodeH / 2), height: nodeH }}
            />
          )}

          {statuses.length === looseIds.size && !naming && (
            <p className={tipped ? 'pointer-events-none absolute top-full left-0 mt-2 whitespace-nowrap text-sm text-tertiary' : 'pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-sm text-tertiary'}>{tipped ? t('Double-click the canvas to add a status.') : t("Add the first status to start drawing.")}</p>
          )}
        </div>
      </div>
      </div>
      </CanvasFullscreen>

      {keyDelete && (
        <ConfirmDialog
          title={keyDelete.status ? t('Delete {name}?', { name: keyDelete.status.name }) : t('Delete this transition?')}
          message={
            keyDelete.status
              ? t('Its transitions go too. A status records have already been in stays, to keep their history.')
              : t('Records can no longer move this way.')
          }
          confirmLabel={keyDelete.status ? t('Delete status') : t('Delete transition')}
          busy={keyDeleting}
          onCancel={() => setKeyDelete(null)}
          onConfirm={async () => {
            setKeyDeleting(true);
            try {
              if (keyDelete.status) await removeStatusNow(keyDelete.status.id);
              else if (keyDelete.move) {
                await removeMoveNow(keyDelete.move.id);
                pick(null);
              }
              setKeyDelete(null);
            } catch (err) {
              setKeyDelete(null);
              setError(err instanceof ApiError ? err.message : t('It could not be deleted.'));
            } finally {
              setKeyDeleting(false);
            }
          }}
        />
      )}

      {inPanel &&
        propsHost &&
        picked &&
        createPortal(
          <StatusPanel
            key={picked.id}
            status={picked}
            onLook={lookFor(setStatusLooks, picked.id)}
            workflowId={meta.id}
            forms={forms}
            taken={statuses.filter((x) => x.id !== picked.id).map((x) => x.code)}
            onSaved={(s) => setStatuses((list) => list.map((x) => (x.id === s.id ? s : x)))}
            local={picked.id < 0}
            onDelete={() => removeStatusNow(picked.id)}
          />,
          propsHost,
        )}

      {inPanel &&
        propsHost &&
        pickedMove &&
        createPortal(
          <TransitionPanel
            key={pickedMove.id}
            transition={pickedMove}
            onLook={lookFor(setMoveLooks, pickedMove.id)}
            local={pickedMove.id < 0}
            onSave={async (input) => {
              // Not made yet: changed where it is drawn (made so on Save).
              if (pickedMove.id < 0) return setTransitions((list) => list.map((x) => (x.id === pickedMove.id ? { ...x, ...input } : x)));
              const item = await workflowApi.updateTransition(pickedMove.id, input);
              setTransitions((list) => list.map((x) => (x.id === item.id ? item : x)));
            }}
            onDelete={async () => {
              await removeMoveNow(pickedMove.id);
              pick(null);
            }}
          />,
          propsHost,
        )}

      {inPanel &&
        propsHost &&
        startPicked &&
        createPortal(
          <StartPanel
            allStatuses={statuses}
            moves={transitions.filter((x) => x.prev_status_id === null)}
            onOpen={pickMove}
            onAdd={async (id) => {
              await addMove(null, id);
              // Beside Start, under the statuses its other moves go to.
              const below = transitions.filter((x) => x.prev_status_id === null).map((x) => rects.get(x.next_status_id)).flatMap((x) => (x ? [x] : []));
              const y = below.length ? Math.max(...below.map((x) => x.y + x.h)) + 24 : start.y + START / 2 - nodeH / 2;
              const next = {
                start: layout.start ?? start,
                statuses: { ...spots(layout), [id]: { x: start.x + START + 80, y } },
              };
              setLayout(next);
              saveLayout(next);
            }}
          />,
          propsHost,
        )}

      {editingStatus && (
        <StatusEditor
          status={editingStatus === 'new' ? null : editingStatus}
          workflowId={meta.id}
          forms={forms}
          onClose={() => setEditingStatus(null)}
          onSave={async (input) => {
            if (editingStatus === 'new') return addStatus(input);
            const s = await workflowApi.updateStatus(editingStatus.id, input);
            setStatuses((list) => list.map((x) => (x.id === s.id ? s : x)));
            return s;
          }}
          onDelete={async () => {
            if (editingStatus === 'new') return;
            await workflowApi.removeStatus(editingStatus.id);
            setEditingStatus(null);
            await load();
          }}
        />
      )}

      {editingTransition && (
        <TransitionEditor
          transition={editingTransition}
          statusName={statusName}
          onClose={() => setEditingTransition(null)}
          onSave={async (input) => {
            const item = await workflowApi.updateTransition(editingTransition.id, input);
            setTransitions((list) => list.map((x) => (x.id === item.id ? item : x)));
            setEditingTransition(null);
          }}
          onDelete={async () => {
            await workflowApi.removeTransition(editingTransition.id);
            setTransitions((list) => list.filter((x) => x.id !== editingTransition.id));
            setEditingTransition(null);
          }}
        />
      )}
    </section>
  );
}

/** A workflow as drawn: its statuses, moves and where they sit. */
type Shape = { statuses: WfmStatus[]; transitions: WfmTransition[]; layout: WorkflowLayout };

/**
 * What saving the canvas takes, against what the server has: statuses and moves to make (ids
 * below 0), ones to delete (a deleted status's moves go with it on the server), and whether
 * the saved boxes or Start moved.
 */
function planWorkflow(from: Shape, to: Shape) {
  const statusIds = new Set(to.statuses.map((x) => x.id));
  const moveIds = new Set(to.transitions.map((x) => x.id));
  const newStatuses = to.statuses.filter((x) => x.id < 0);
  const goneStatuses = from.statuses.filter((x) => !statusIds.has(x.id));
  const newMoves = to.transitions.filter((x) => x.id < 0);
  const goneMoves = from.transitions.filter(
    (m) => !moveIds.has(m.id) && statusIds.has(m.next_status_id) && (m.prev_status_id === null || statusIds.has(m.prev_status_id)),
  );
  const savedSpots = (l: WorkflowLayout) => JSON.stringify([l.start ?? null, Object.entries(l.statuses ?? {}).filter(([k]) => Number(k) > 0 && statusIds.has(Number(k)))]);
  const layoutChanged = savedSpots(from.layout) !== savedSpots(to.layout);
  return {
    newStatuses,
    goneStatuses,
    newMoves,
    goneMoves,
    layoutChanged,
    count: newStatuses.length + goneStatuses.length + newMoves.length + goneMoves.length + (layoutChanged ? 1 : 0),
  };
}

/** Runs a save, sorting the API's answer into field errors or a general error. */
function useSave() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  async function run(save: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      await save();
    } catch (err) {
      if (err instanceof ApiError && err.errors) setFieldErrors(err.errors);
      else setError(err instanceof ApiError ? err.message : t("This could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, run, fe: (k: string) => fieldErrors[k]?.[0] };
}

/**
 * A workflow's status rights for the status and move modals: loaded whole and saved whole, as the
 * API keeps them. roles/rights stay null without access to them (not an admin): the modals then
 * show no roles section. rolesWith lists the roles holding a right on a status; saveRight sets
 * that right on it to exactly these roles, keeping the other right of each role as it was.
 */
/** A status's changes held for the project page's Save button. */
type StatusDraft = { name: string; code: string; label: string; color: string; formId: string; see: number[] | null; enter: number[] | null };

function useStatusRights(workflowId: number) {
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [rights, setRights] = useState<StatusPermission[] | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([accessApi.roles(), accessApi.statusPermissions(workflowId)]).then(
      ([r, p]) => {
        if (!live) return;
        setRoles(r);
        setRights(p);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [workflowId]);

  const rolesWith = (statusId: number | null, right: 'can_see' | 'can_enter') => (rights ?? []).filter((x) => x.status_id === statusId && x[right]).map((x) => x.role_id);

  async function saveRights(statusId: number, changes: Partial<Record<'can_see' | 'can_enter', number[]>>) {
    if (!rights) return;
    const changed = (Object.keys(changes) as ('can_see' | 'can_enter')[]).filter(
      (right) => [...changes[right]!].sort().join() !== rolesWith(statusId, right).sort().join(),
    );
    if (!changed.length) return;
    const others = rights.filter((x) => x.status_id !== statusId);
    const mine = new Map(rights.filter((x) => x.status_id === statusId).map((x) => [x.role_id, x]));
    const ids = new Set([...mine.keys(), ...changed.flatMap((right) => changes[right]!)]);
    const next = [...ids].map((roleId) => {
      let row = mine.get(roleId) ?? { status_id: statusId, role_id: roleId, can_enter: false, can_see: false };
      for (const right of changed) row = { ...row, [right]: changes[right]!.includes(roleId) };
      return row;
    });
    setRights(await accessApi.saveStatusPermissions(workflowId, [...others, ...next.filter((x) => x.can_enter || x.can_see)]));
  }
  const saveRight = (statusId: number, right: 'can_see' | 'can_enter', roleIds: number[]) => saveRights(statusId, { [right]: roleIds });

  return { roles, rights, rolesWith, saveRight, saveRights };
}

function StatusEditor({
  status,
  workflowId,
  forms,
  onClose,
  onSave,
  onDelete,
}: {
  status: WfmStatus | null;
  workflowId: number;
  forms: MetaOption[];
  onClose: () => void;
  onSave: (input: { code: string; name: string; label_name: string | null; color: string | null; meta_id: number | null }) => Promise<WfmStatus>;
  onDelete: () => Promise<void>;
}) {
  const [name, setName] = useState(status?.name ?? '');
  const [code, setCode] = useState(status?.code ?? '');
  const [label, setLabel] = useState(status?.label_name ?? '');
  const [color, setColor] = useState(status?.color ?? 'blue');
  const [formId, setFormId] = useState(status?.meta_id ? String(status.meta_id) : '');
  const [confirming, setConfirming] = useState(false);
  const save = useSave();
  const remove = useSave();
  // Who may see its records: roles with can_see on it. None: everyone (the status is open).
  const access = useStatusRights(workflowId);
  const [seeing, setSeeing] = useState<number[] | null>(null);
  const shownSeeing = seeing ?? (status ? access.rolesWith(status.id, 'can_see') : []);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    save.run(async () => {
      const saved = await onSave({ code: code.trim(), name: name.trim(), label_name: label || null, color, meta_id: formId ? Number(formId) : null });
      await access.saveRight(saved.id, 'can_see', shownSeeing);
      onClose();
    });
  }

  return (
    <>
      <Modal title={status ? t('Edit {name}', { name: status.name }) : t("Add a status")} onClose={onClose} size="md">
        <form onSubmit={onSubmit} className="modal-split space-y-4">
          <div className="modal-scroll space-y-5">
          {(save.error || remove.error) && <Alert>{save.error ?? remove.error}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label={t("Name")}
              isRequired
              value={name}
              onChange={(v) => {
                setName(v);
                if (!status && (!code || code === toCode(name))) setCode(toCode(v));
              }}
              isInvalid={!!save.fe('name')}
              hint={save.fe('name')}
            />
            <Input label={t("Code")} isRequired value={code} onChange={setCode} isInvalid={!!save.fe('code')} hint={save.fe('code')} labelTooltip={t("Unique in this workflow.")} />
            <Input label={t("Display label")} value={label} onChange={setLabel} labelTooltip={t("Shown to people instead of the name. Optional.")} />
            <div>
              <p className="mb-1.5 text-sm font-medium text-secondary">{t("Colour")}</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("Colour")}>
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={color === c}
                    aria-label={c}
                    onClick={() => setColor(c)}
                    className={`size-7 rounded-full ${palette[c as keyof typeof palette].dot} outline-focus-ring ring-offset-2 focus-visible:outline-2 ${color === c ? 'ring-2 ring-fg-primary' : ''}`}
                  />
                ))}
              </div>
            </div>
          </div>
          <MetaLookupField
            label={t("Form on entering")}
            placeholder={t("None: move straight away")}
            value={formId}
            onChange={setFormId}
            hint={save.fe('meta_id')}
            labelTooltip={t("Opened for the record when it moves into this status, e.g. to ask why it was rejected. Saving it completes the move.")}
            items={metaChoices(forms)}
          />
          {access.roles && access.rights && (
            <RoleLines
              roles={access.roles}
              picked={shownSeeing}
              onChange={setSeeing}
              who={t('this status')}
              empty={t('No roles: everyone can see records in this status.')}
            />
          )}
          </div>
          <div className="modal-footer flex items-center justify-between gap-3 border-t border-secondary pt-4">
            {status ? (
              <Button size="sm" color="tertiary-destructive" onPress={() => setConfirming(true)}>
                {t("Delete status")}
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button size="sm" color="secondary" onPress={onClose}>
                {t("Cancel")}
              </Button>
              <SaveButton size="sm" type="submit" isLoading={save.busy} showTextWhileLoading>
                {status ? t("Save changes") : t("Add status")}
              </SaveButton>
            </div>
          </div>
        </form>
      </Modal>
      {confirming && status && (
        <ConfirmDialog
          title={t('Delete {name}?', { name: status.name })}
          message={t("Its transitions go too. A status records have already been in stays, to keep their history.")}
          confirmLabel={t("Delete status")}
          busy={remove.busy}
          onConfirm={() => remove.run(onDelete).then(() => setConfirming(false))}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}

/**
 * One status in the project manager's right panel: its settings and who may see it or move
 * records into it. Every change saves by itself.
 */
function StatusPanel({
  status,
  workflowId,
  forms,
  taken,
  onSaved,
  onDelete,
  onLook,
  local = false,
}: {
  /** Not made yet (held for Save): its settings change where it is drawn; permissions wait for it. */
  local?: boolean;
  status: WfmStatus;
  workflowId: number;
  forms: MetaOption[];
  taken: string[];
  onSaved: (status: WfmStatus) => void;
  onDelete: () => Promise<void>;
  /** Held for a Save button: how it looks as changed (null: as saved), drawn before it is saved. */
  onLook?: (look: Partial<WfmStatus> | null) => void;
}) {
  // On the project page: what was typed and not saved yet (kept when another status is picked).
  const pendingKey = `wfm-status:${status.id}`;
  const draft = useContext(PendingSaves)?.draft<StatusDraft>(pendingKey);
  const [name, setName] = useState(draft?.name ?? status.name);
  const [code, setCode] = useState(draft?.code ?? status.code);
  const [label, setLabel] = useState(draft?.label ?? status.label_name ?? '');
  const [color, setColor] = useState(draft?.color ?? status.color ?? 'gray');
  const [formId, setFormId] = useState(draft?.formId ?? (status.meta_id ? String(status.meta_id) : ''));
  // Role lists changed and held for the Save button (null: as saved).
  const [see, setSee] = useState<number[] | null>(draft?.see ?? null);
  const [enter, setEnter] = useState<number[] | null>(draft?.enter ?? null);
  const [confirming, setConfirming] = useState(false);
  const save = useSave();
  const remove = useSave();
  const access = useStatusRights(workflowId);

  const input = { code: code.trim(), name: name.trim(), label_name: label.trim() || null, color, meta_id: formId ? Number(formId) : null };
  const same =
    input.code === status.code && input.name === status.name && input.label_name === (status.label_name ?? null) && input.color === (status.color ?? 'gray') && input.meta_id === (status.meta_id ?? null);
  const codeTaken = taken.includes(input.code);
  const ready = !!input.name && !!input.code && !codeTaken;
  const held = usePendingSave(
    pendingKey,
    !local && ((!same && ready) || see !== null || enter !== null),
    async () => {
      // Both sent at once (so they go in the Save button's one transaction).
      const [saved] = await Promise.all([
        !same && ready ? workflowApi.updateStatus(status.id, input) : null,
        see || enter ? access.saveRights(status.id, { ...(see ? { can_see: see } : {}), ...(enter ? { can_enter: enter } : {}) }) : null,
      ]);
      if (saved) onSaved(saved);
      onLook?.(null);
      setSee(null);
      setEnter(null);
    },
    { name, code, label, color, formId, see, enter } satisfies StatusDraft,
  );
  const onLookRef = useRef(onLook);
  onLookRef.current = onLook;
  useEffect(() => {
    if (held) onLookRef.current?.(same || !ready ? null : { name: input.name, label_name: input.label_name, color: input.color });
  }, [held, same, ready, input.name, input.label_name, input.color]);
  // Not made yet: what is typed is drawn at once and goes with it when it is made.
  useEffect(() => {
    if (local && !same && ready) onSaved({ ...status, ...input });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [local, input.code, input.name, input.label_name, input.color, input.meta_id, ready]);
  // Saves 800ms after the last change, while it is complete.
  const latest = useRef(input);
  latest.current = input;
  useEffect(() => {
    if (same || !ready || held || local) return;
    const timer = setTimeout(() => {
      save.run(async () => onSaved(await workflowApi.updateStatus(status.id, latest.current)));
    }, 800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input.code, input.name, input.label_name, input.color, input.meta_id, ready]);

  const rights = access.roles && access.rights;
  return (
    <>
      <InspectorTabs>
        <InspectorSection title={t('Settings')}>
          <div className="space-y-4">
            {(save.error || remove.error) && <Alert>{save.error ?? remove.error}</Alert>}
            {status.workflow_meta_id === null && (
              <p className="flex items-start gap-2 rounded-lg bg-secondary px-3 py-2 text-xs text-tertiary">
                <Globe01 className="mt-px size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                {t('A global status: every workflow has it, and changes here show in all of them.')}
              </p>
            )}
            <Input label={t('Name')} isRequired value={name} onChange={setName} isInvalid={!name.trim() || !!save.fe('name')} hint={save.fe('name')} />
            <Input
              label={t('Code')}
              isRequired
              value={code}
              onChange={setCode}
              isInvalid={!code.trim() || codeTaken || !!save.fe('code')}
              hint={codeTaken ? t('Another status has this code.') : save.fe('code')}
              labelTooltip={t('Unique in this workflow.')}
            />
            <Input label={t('Display label')} value={label} onChange={setLabel} labelTooltip={t('Shown to people instead of the name. Optional.')} />
            <div>
              <p className="mb-1.5 text-sm font-medium text-secondary">{t('Colour')}</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Colour')}>
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={color === c}
                    aria-label={c}
                    onClick={() => setColor(c)}
                    className={`size-7 rounded-full ${palette[c as keyof typeof palette].dot} outline-focus-ring ring-offset-2 focus-visible:outline-2 ${color === c ? 'ring-2 ring-fg-primary' : ''}`}
                  />
                ))}
              </div>
            </div>
            <MetaLookupField
              label={t('Form on entering')}
              placeholder={t('None: move straight away')}
              value={formId}
              onChange={setFormId}
              hint={save.fe('meta_id')}
              labelTooltip={t('Opened for the record when it moves into this status, e.g. to ask why it was rejected. Saving it completes the move.')}
              items={metaChoices(forms)}
            />
            <Button size="sm" color="tertiary-destructive" onPress={() => setConfirming(true)}>
              {t('Delete status')}
            </Button>
          </div>
        </InspectorSection>
        <InspectorSection title={t('Permissions')}>
          {local ? (
            <p className="text-sm text-tertiary">{t('Save first: who can see and enter a status is set once it is made.')}</p>
          ) : rights ? (
            <div className="space-y-6">
              <RoleLines
                roles={access.roles!}
                picked={see ?? access.rolesWith(status.id, 'can_see')}
                onChange={(ids) => (held ? setSee(ids) : save.run(() => access.saveRight(status.id, 'can_see', ids)))}
                who={t('this status')}
                title={t('Who can see records in it')}
                empty={t('No roles: everyone can see records in this status.')}
              />
              <RoleLines
                  roles={access.roles!}
                  picked={enter ?? access.rolesWith(status.id, 'can_enter')}
                  onChange={(ids) => (held ? setEnter(ids) : save.run(() => access.saveRight(status.id, 'can_enter', ids)))}
                  who={t('this status')}
                  title={t('Who can move records into it')}
                  empty={t('No roles: everyone can move records into this status.')}
                />
            </div>
          ) : (
            <div className="h-24 animate-pulse rounded-lg bg-secondary motion-reduce:animate-none" />
          )}
        </InspectorSection>
      </InspectorTabs>
      {confirming && (
        <ConfirmDialog
          title={t('Delete {name}?', { name: status.name })}
          message={t('Its transitions go too. A status records have already been in stays, to keep their history.')}
          confirmLabel={t('Delete status')}
          busy={remove.busy}
          onConfirm={() => remove.run(onDelete).then(() => setConfirming(false))}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}

/**
 * A move's settings, opened by double-clicking its arrow; the title names where it goes from and to,
 * which the canvas changes. Roles: who may use this move (none: everyone). They are shown only to
 * those who may read the roles, and sent only once loaded, so a failed load never clears them.
 */
function TransitionEditor({
  transition,
  statusName,
  onClose,
  onSave,
  onDelete,
}: {
  transition: WfmTransition;
  statusName: (id: number | null) => string;
  onClose: () => void;
  onSave: (input: Partial<WfmTransition>) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [criteria, setCriteria] = useState(transition.criteria ?? '');
  const [usable, setUsable] = useState(transition.is_transition);
  const [roleIds, setRoleIds] = useState<number[]>(transition.role_ids ?? []);
  const [roles, setRoles] = useState<Role[] | null>(null);
  const save = useSave();
  const remove = useSave();

  useEffect(() => {
    let live = true;
    accessApi.roles().then(
      (list) => live && setRoles(list),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    save.run(() =>
      onSave({
        criteria: criteria.trim() || null,
        is_transition: usable,
        ...(roles ? { role_ids: roleIds } : {}),
      }),
    );
  }

  return (
    <Modal title={`${statusName(transition.prev_status_id)} → ${statusName(transition.next_status_id)}`} onClose={onClose} size="md">
      <form onSubmit={onSubmit} className="modal-split space-y-4">
        <div className="modal-scroll space-y-5">
          {(save.error || remove.error) && <Alert>{save.error ?? remove.error}</Alert>}
          <CodeEditor
            language="js"
            label={t("Criteria")}
            rows={2}
            value={criteria}
            onChange={setCriteria}
            placeholder={"totalAmount > 100000 && sessionUserId == createdUserId"}
            isInvalid={!!save.fe('criteria')}
            hint={save.fe('criteria')}
            tooltip={t("Only offered when this holds. Use the record’s fields (totalAmount or total_amount), sessionUserId, sessionUserName, sessionUserEmail, today, now; == != > < >= <=, && || !, + - * /. Empty: always.")}
          />
          <Toggle label={t("People can use it")} tooltip={t("Off: only drawn in the diagram, as a dashed line.")} isSelected={usable} onChange={setUsable} />
          {roles && <RoleLines roles={roles} picked={roleIds} onChange={setRoleIds} who={t('this move')} empty={t('No roles: everyone can use this move.')} />}
        </div>
        <div className="modal-footer flex items-center justify-between gap-3 border-t border-secondary pt-4">
          <Button size="sm" color="tertiary-destructive" isLoading={remove.busy} onPress={() => remove.run(onDelete)}>
            {t("Delete transition")}
          </Button>
          <div className="flex gap-2">
            <Button size="sm" color="secondary" onPress={onClose}>
              {t("Cancel")}
            </Button>
            <SaveButton size="sm" type="submit" isLoading={save.busy} showTextWhileLoading>
              {t("Save changes")}
            </SaveButton>
          </div>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Start in the project manager's right panel: records with no status begin here, and these
 * moves are what they can do first. A move opens in the panel; picking a status adds one.
 */
function StartPanel({
  allStatuses,
  moves,
  onOpen,
  onAdd,
}: {
  allStatuses: WfmStatus[];
  moves: WfmTransition[];
  onOpen: (id: number) => void;
  onAdd: (statusId: number) => Promise<void>;
}) {
  const save = useSave();
  const byId = new Map(allStatuses.map((x) => [x.id, x]));
  const free = allStatuses.filter((x) => !moves.some((m) => m.next_status_id === x.id));
  return (
    <div className="space-y-5">
      {save.error && <Alert>{save.error}</Alert>}
      <div>
        <div className="mb-1.5 flex items-center gap-1">
          <p className="text-sm font-medium text-secondary">{t('Moves from Start')}</p>
          <Tooltip title={t('A record with no status yet can make these moves. Click one to change it.')} placement="top">
            <TooltipTrigger
              aria-label={t('About {name}', { name: t('Moves from Start') })}
              className="cursor-pointer text-fg-quaternary transition duration-200 hover:text-fg-quaternary_hover focus:text-fg-quaternary_hover"
            >
              <HelpCircle className="size-4" />
            </TooltipTrigger>
          </Tooltip>
        </div>
        {moves.length ? (
          <ul className="divide-y divide-secondary overflow-hidden rounded-lg ring-1 ring-secondary">
            {moves.map((m) => {
              const to = byId.get(m.next_status_id);
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(m.id)}
                    className="flex w-full items-center gap-2 px-3 py-2.5 text-left outline-focus-ring hover:bg-primary_hover focus-visible:outline-2 focus-visible:-outline-offset-2"
                  >
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="block">
                        <StatusBadge status={to} />
                      </span>
                      {m.criteria && <span className="block truncate font-mono text-xs text-tertiary">{m.criteria}</span>}
                    </span>
                    {!m.is_transition && <span className="shrink-0 text-xs text-quaternary">{t('Drawn only')}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-lg px-3 py-4 text-center text-sm text-tertiary ring-1 ring-secondary">{t('No moves yet: new records have nowhere to go.')}</p>
        )}
      </div>
      {free.length > 0 && (
        <ComboField
          key={moves.length}
          label={t('Add a move to')}
          size="sm"
          placeholder={t('Pick a status…')}
          items={free.map((x) => ({ id: String(x.id), label: x.name }))}
          value=""
          onChange={(v) => v && save.run(() => onAdd(Number(v)))}
        />
      )}
    </div>
  );
}

/**
 * One transition in the project manager's right panel: when it is offered, whether people can
 * use it and who. Every change saves by itself (the criteria once typing stops).
 */
/** A move's changes held for the project page's Save button. */
type MoveDraft = { criteria: string; usable: boolean; roleIds: number[] };

function TransitionPanel({
  transition,
  onSave,
  onDelete,
  onLook,
  local = false,
}: {
  /** Not made yet (held for Save): changes go straight onto it, made with it. */
  local?: boolean;
  transition: WfmTransition;
  onSave: (input: Partial<WfmTransition>) => Promise<void>;
  onDelete: () => Promise<void>;
  /** Held for a Save button: whether it is drawn as usable (null: as saved), before it is saved. */
  onLook?: (usable: boolean | null) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  // On the project page: what was changed and not saved yet (kept when another item is picked).
  const pendingKey = `wfm-move:${transition.id}`;
  const draft = useContext(PendingSaves)?.draft<MoveDraft>(pendingKey);
  const [criteria, setCriteria] = useState(draft?.criteria ?? transition.criteria ?? '');
  const [usable, setUsable] = useState(draft?.usable ?? transition.is_transition);
  const [roleIds, setRoleIds] = useState(draft?.roleIds ?? transition.role_ids ?? []);
  const [roles, setRoles] = useState<Role[] | null>(null);
  const save = useSave();
  const remove = useSave();
  const changes: Partial<WfmTransition> = {
    ...((criteria.trim() || null) !== (transition.criteria ?? null) ? { criteria: criteria.trim() || null } : {}),
    ...(usable !== transition.is_transition ? { is_transition: usable } : {}),
    ...([...roleIds].sort().join() !== [...(transition.role_ids ?? [])].sort().join() ? { role_ids: roleIds } : {}),
  };
  const changed = Object.keys(changes).length > 0;
  useEffect(() => {
    if (local && changed) void onSave(changes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [local, changed, criteria, usable, roleIds]);
  const held = usePendingSave(
    pendingKey,
    !local && changed,
    async () => {
      await onSave(changes);
      onLook?.(null);
    },
    { criteria, usable, roleIds } satisfies MoveDraft,
  );
  const onLookRef = useRef(onLook);
  onLookRef.current = onLook;
  useEffect(() => {
    if (held) onLookRef.current?.(usable === transition.is_transition ? null : usable);
  }, [held, usable, transition.is_transition]);

  useEffect(() => {
    let live = true;
    accessApi.roles().then(
      (list) => live && setRoles(list),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const next = criteria.trim() || null;
    if (held || next === (transition.criteria ?? null)) return;
    const timer = setTimeout(() => save.run(() => onSave({ criteria: next })), 800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [criteria]);

  return (
    <div className="space-y-5">
      {(save.error || remove.error) && <Alert>{save.error ?? remove.error}</Alert>}
      <CodeEditor
        language="js"
        label={t('Criteria')}
        rows={3}
        value={criteria}
        onChange={setCriteria}
        placeholder={'totalAmount > 100000 && sessionUserId == createdUserId'}
        isInvalid={!!save.fe('criteria')}
        hint={save.fe('criteria')}
        tooltip={t('Only offered when this holds. Use the record’s fields (totalAmount or total_amount), sessionUserId, sessionUserName, sessionUserEmail, today, now; == != > < >= <=, && || !, + - * /. Empty: always.')}
      />
      <Toggle
        end
        label={t('People can use it')}
        tooltip={t('Off: only drawn in the diagram, as a dashed line.')}
        isSelected={usable}
        onChange={(on) => {
          setUsable(on);
          if (!held) save.run(() => onSave({ is_transition: on }));
        }}
      />
      {roles && (
        <RoleLines
          roles={roles}
          picked={roleIds}
          onChange={(ids) => {
            setRoleIds(ids);
            if (!held) save.run(() => onSave({ role_ids: ids }));
          }}
          who={t('this move')}
          title={t('Who can use it')}
          empty={t('No roles: everyone can use this move.')}
        />
      )}
      <Button size="sm" color="tertiary-destructive" onPress={() => setConfirming(true)}>
        {t('Delete transition')}
      </Button>
      {confirming && (
        <ConfirmDialog
          title={t('Delete this transition?')}
          message={t('Records can no longer move this way.')}
          confirmLabel={t('Delete transition')}
          busy={remove.busy}
          onConfirm={() => remove.run(onDelete).then(() => setConfirming(false))}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}

/** "Pending approval" -> "pending_approval". */
function toCode(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}
