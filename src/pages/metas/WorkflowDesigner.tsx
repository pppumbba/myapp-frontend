import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Plus } from '@untitledui/icons';
import { ApiError } from '../../lib/api';
import type { Meta, MetaOption } from '../../lib/metaApi';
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
export function WorkflowDesigner({ meta, options }: { meta: Meta; options: MetaOption[] }) {
  const [statuses, setStatuses] = useState<WfmStatus[]>([]);
  const [transitions, setTransitions] = useState<WfmTransition[]>([]);
  const [layout, setLayout] = useState<WorkflowLayout>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<'saving' | 'saved' | null>(null);

  const canvas = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number | 'start'; dx: number; dy: number; moved: boolean } | null>(null);
  const [drawing, setDrawing] = useState<{ from: number | null; to: Point } | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);

  const [editingStatus, setEditingStatus] = useState<WfmStatus | 'new' | null>(null);
  const [editingTransition, setEditingTransition] = useState<WfmTransition | null>(null);

  const load = useCallback(async () => {
    try {
      const def = await workflowApi.get(meta.id);
      setStatuses(def.statuses);
      setTransitions(def.transitions);
      setLayout(Array.isArray(def.layout) ? {} : def.layout);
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

  const pos = useCallback((s: WfmStatus, i: number): Point => layout.statuses?.[s.id] ?? defaultSpot(i), [layout]);
  const start = layout.start ?? { x: 30, y: 58 };
  const rects = useMemo(() => new Map(statuses.map((s, i) => [s.id, { ...pos(s, i), w: NODE_W, h: NODE_H }])), [statuses, pos]);
  const startRect: Rect = { ...start, w: START, h: START };
  const size = useMemo(() => {
    const all = [...rects.values(), startRect];
    return { w: Math.max(960, ...all.map((r) => r.x + r.w + 80)), h: Math.max(440, ...all.map((r) => r.y + r.h + 80)) };
    // startRect is derived from layout, which rects already follow.
  }, [rects, start.x, start.y]);

  async function saveLayout(next: WorkflowLayout) {
    setSaved('saving');
    try {
      await workflowApi.saveLayout(meta.id, next);
      setSaved('saved');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("The layout could not be saved."));
      setSaved(null);
    }
  }

  /** Pointer position inside the canvas, scroll included. */
  function point(e: { clientX: number; clientY: number }): Point {
    const el = canvas.current!;
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left + el.scrollLeft, y: e.clientY - r.top + el.scrollTop };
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
    if (d?.moved) {
      // Save every box's spot, including ones still on their default spot.
      setLayout((l) => {
        const next = { start: l.start ?? start, statuses: Object.fromEntries(statuses.map((s, i) => [s.id, l.statuses?.[s.id] ?? defaultSpot(i)])) };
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
      const item = await workflowApi.createTransition(meta.id, { prev_status_id: d.from, next_status_id: to, is_transition: true });
      setTransitions((list) => [...list, item]);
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

  async function addStatus(input: { code: string; name: string; label_name: string | null; color: string | null; meta_id: number | null }) {
    const s = await workflowApi.createStatus(meta.id, input);
    const next = {
      start: layout.start ?? start,
      statuses: { ...Object.fromEntries(statuses.map((x, i) => [x.id, layout.statuses?.[x.id] ?? defaultSpot(i)])), [s.id]: defaultSpot(statuses.length) },
    };
    setStatuses((list) => [...list, s]);
    setLayout(next);
    saveLayout(next);
    return s;
  }

  if (loading) return <div className="h-96 animate-pulse rounded-xl bg-primary shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)] motion-reduce:animate-none" />;

  const forms = options.filter((o) => o.type === 'form');
  const grids = options.filter((o) => o.type === 'datagrid');
  const statusName = (id: number | null) => (id ? (statuses.find((s) => s.id === id)?.name ?? `#${id}`) : 'Start');

  return (
    <section aria-labelledby="workflow-heading">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="workflow-heading" className="text-lg font-semibold text-primary">
            {t("Workflow")}
          </h2>
          <p className="text-sm text-tertiary">
            {t("Drag boxes to arrange them. Drag from a box’s dot onto another box to add a transition. Double-click a box or an arrow to edit it.")}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {saved && <span className="text-xs text-tertiary">{saved === 'saving' ? t("Saving layout…") : t("Layout saved")}</span>}
          <Button size="sm" iconLeading={Plus} onPress={() => setEditingStatus('new')}>
            {t("Add status")}
          </Button>
        </div>
      </div>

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

      <div
        ref={canvas}
        className="relative h-[30rem] overflow-auto rounded-xl bg-primary shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)] select-none"
        style={{ backgroundImage: 'radial-gradient(var(--color-border-secondary) 1px, transparent 1px)', backgroundSize: '20px 20px' }}
      >
        <div className="relative" style={{ width: size.w, height: size.h }}>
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
                  strokeWidth={hovered === item.id ? 2.25 : 1.75}
                  strokeDasharray={item.is_transition ? undefined : '6 5'}
                  markerEnd={`url(#${hovered === item.id ? 'wf-arrow-on' : 'wf-arrow'})`}
                  className={hovered === item.id ? 'stroke-fg-brand-primary' : 'stroke-fg-quaternary'}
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
                  onDoubleClick={() => setEditingTransition(item)}
                >
                  <title>{`${statusName(item.prev_status_id)} → ${statusName(item.next_status_id)}${item.criteria ? ` when ${item.criteria}` : ''}`}</title>
                </path>
              </g>
            ))}
            {drawing && (
              <line
                x1={drawing.from ? rects.get(drawing.from)!.x + NODE_W : start.x + START}
                y1={drawing.from ? rects.get(drawing.from)!.y + NODE_H / 2 : start.y + START / 2}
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
                onDoubleClick={() => setEditingTransition(item)}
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
            className="absolute flex cursor-grab items-center justify-center rounded-full bg-brand-solid text-[10px] font-semibold text-white shadow-sm active:cursor-grabbing"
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

          {statuses.map((s, i) => {
            const at = pos(s, i);
            const swatch = palette[(s.color ?? 'gray') as keyof typeof palette] ?? palette.gray;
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

          {!statuses.length && (
            <p className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-sm text-tertiary">{t("Add the first status to start drawing.")}</p>
          )}
        </div>
      </div>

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
          statuses={statuses}
          transitions={transitions}
          grids={grids}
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

type Right = 'can_see' | 'can_enter';

/**
 * A workflow's status rights for the status and move modals: loaded whole and saved whole, as the
 * API keeps them. roles/rights stay null without access to them (not an admin): the modals then
 * show no roles section. rolesWith lists the roles holding a right on a status; saveRight sets
 * that right on it to exactly these roles, keeping the other right of each role as it was.
 */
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

  const rolesWith = (statusId: number | null, right: Right) => (rights ?? []).filter((x) => x.status_id === statusId && x[right]).map((x) => x.role_id);

  async function saveRight(statusId: number, right: Right, roleIds: number[]) {
    if (!rights) return;
    if ([...roleIds].sort().join() === rolesWith(statusId, right).sort().join()) return;
    const others = rights.filter((x) => x.status_id !== statusId);
    const mine = new Map(rights.filter((x) => x.status_id === statusId).map((x) => [x.role_id, x]));
    const ids = new Set([...mine.keys(), ...roleIds]);
    const next = [...ids].map((roleId) => {
      const row = mine.get(roleId) ?? { status_id: statusId, role_id: roleId, can_enter: false, can_see: false };
      return { ...row, [right]: roleIds.includes(roleId) };
    });
    setRights(await accessApi.saveStatusPermissions(workflowId, [...others, ...next.filter((x) => x.can_enter || x.can_see)]));
  }

  return { roles, rights, rolesWith, saveRight };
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
        <form onSubmit={onSubmit} className="space-y-5">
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
            <Input label={t("Code")} isRequired value={code} onChange={setCode} isInvalid={!!save.fe('code')} hint={save.fe('code') ?? t("Unique in this workflow.")} />
            <Input label={t("Display label")} value={label} onChange={setLabel} hint={t("Shown to people instead of the name. Optional.")} />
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
            hint={save.fe('meta_id') ?? t("Opened for the record when it moves into this status, e.g. to ask why it was rejected. Saving it completes the move.")}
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
          <div className="flex items-center justify-between gap-3 border-t border-secondary pt-4">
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

function TransitionEditor({
  transition,
  statuses,
  transitions,
  grids,
  statusName,
  onClose,
  onSave,
  onDelete,
}: {
  transition: WfmTransition;
  statuses: WfmStatus[];
  transitions: WfmTransition[];
  grids: MetaOption[];
  statusName: (id: number | null) => string;
  onClose: () => void;
  onSave: (input: Partial<WfmTransition>) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  // Who may move records into its target status (can_enter on it), as picked here; null: as saved.
  const access = useStatusRights(transition.workflow_meta_id);
  const [from, setFrom] = useState(transition.prev_status_id ? String(transition.prev_status_id) : '');
  const [to, setTo] = useState(String(transition.next_status_id));
  const [criteria, setCriteria] = useState(transition.criteria ?? '');
  const [usable, setUsable] = useState(transition.is_transition);
  const [source, setSource] = useState(transition.source_id ? String(transition.source_id) : '');
  const [prevId, setPrevId] = useState(transition.prev_id ? String(transition.prev_id) : '');
  const [nextId, setNextId] = useState(transition.next_id ? String(transition.next_id) : '');
  const save = useSave();
  const remove = useSave();
  const [entering, setEntering] = useState<number[] | null>(null);
  const shownEntering = entering ?? access.rolesWith(Number(to), 'can_enter');

  const others = transitions
    .filter((item) => item.id !== transition.id)
    .map((item) => ({ label: `${statusName(item.prev_status_id)} → ${statusName(item.next_status_id)}`, value: String(item.id) }));
  const statusOptions = statuses.map((s) => ({ label: s.name, value: String(s.id) }));
  const num = (v: string) => (v ? Number(v) : null);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    save.run(async () => {
      await access.saveRight(Number(to), 'can_enter', shownEntering);
      await onSave({
        prev_status_id: num(from),
        next_status_id: Number(to),
        criteria: criteria.trim() || null,
        is_transition: usable,
        source_id: num(source),
        prev_id: num(prevId),
        next_id: num(nextId),
      });
    });
  }

  return (
    <Modal title={`${statusName(transition.prev_status_id)} → ${statusName(transition.next_status_id)}`} onClose={onClose} size="lg">
      <form onSubmit={onSubmit} className="space-y-5">
        {(save.error || remove.error) && <Alert>{save.error ?? remove.error}</Alert>}
        <Section title={t("Move")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <NativeSelect label={t("From")} value={from} onChange={(e) => setFrom(e.target.value)} hint={save.fe('prev_status_id')} options={[{ label: t("Start (no status yet)"), value: '' }, ...statusOptions]} />
            <NativeSelect
              label={t("To")}
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                // Another target: its own move-in roles.
                setEntering(null);
              }}
              hint={save.fe('next_status_id')}
              options={statusOptions}
            />
          </div>
          <TextArea
            label={t("Criteria")}
            rows={2}
            value={criteria}
            onChange={setCriteria}
            textAreaClassName="font-mono text-sm"
            placeholder={"totalAmount > 100000 && sessionUserId == createdUserId"}
            isInvalid={!!save.fe('criteria')}
            hint={
              save.fe('criteria') ??
              t("Only offered when this holds. Use the record’s fields (totalAmount or total_amount), sessionUserId, sessionUserName, sessionUserEmail, today, now; == != > < >= <=, && || !, + - * /. Empty: always.")
            }
          />
          <Toggle label={t("People can use it")} hint={t("Off: only drawn in the diagram, as a dashed line.")} isSelected={usable} onChange={setUsable} />
          {access.roles && access.rights && (
            <div className="space-y-1.5">
              <RoleLines
                roles={access.roles}
                picked={shownEntering}
                onChange={setEntering}
                who={t('this move')}
                empty={t('No roles: everyone can move records into {status}.', { status: statusName(Number(to)) })}
              />
              <p className="text-xs text-tertiary">{t('These roles may move records into {status}, by this move or any other into it.', { status: statusName(Number(to)) })}</p>
            </div>
          )}
        </Section>
        <Section title={t("Where and how it's drawn")}>
          <MetaLookupField
            label={t("Offered in")}
            placeholder={t("Everywhere")}
            value={source}
            onChange={setSource}
            hint={t("The grid this move shows in. Everywhere: every grid run by this workflow.")}
            items={metaChoices(grids)}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <NativeSelect label={t("Previous in the diagram")} value={prevId} onChange={(e) => setPrevId(e.target.value)} options={[{ label: t("None"), value: '' }, ...others]} />
            <NativeSelect label={t("Next in the diagram")} value={nextId} onChange={(e) => setNextId(e.target.value)} options={[{ label: t("None"), value: '' }, ...others]} />
          </div>
        </Section>
        <div className="flex items-center justify-between gap-3 border-t border-secondary pt-4">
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

/** "Pending approval" -> "pending_approval". */
function toCode(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}
