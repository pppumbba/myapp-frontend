import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { ArrowRight, Calendar, CheckSquare, ChevronDown, Clock, Circle, MarkerPin01, Columns03, Edit01, EyeOff, FilterLines, Folder, Paperclip, PenTool01, Plus, SearchLg, Trash01, UploadCloud02, XClose, Zap } from '@untitledui/icons';
import { cx } from '@/utils/cx';
import { pointOf, type MenuPoint } from '../../components/ContextMenu';
import { MENU_ICONS } from '../../render/AppView';
import { ChartCard, DashboardGrid, cardHeight, spanClass } from '../../render/DashboardView';
import { DrilldownHost } from '../../render/DrilldownHost';
import { MetaView } from '../../render/MetaView';
import { actionsOf, isContainer, nodeLabel, paramsOf, type ActionNode, type ParamNode, type StudioMode, type StudioNode } from './tree';
import { t } from '@/i18n';
import { formSpan, widthOf, type FieldWidth } from '../../render/fieldWidth';
import { lineCellWidth } from '../../render/DetailLines';
import { visibleParams } from '../../render/definitions';
import { metaApi, type MetaParam } from '../../lib/metaApi';

export type DropWhere = 'before' | 'after' | 'into' | 'end';
export interface DropHint {
  key: string | null;
  where: DropWhere;
}

/** What the canvas needs from the studio to select, drag, drop and open screens. */
export interface CanvasCtx {
  mode: StudioMode;
  selected: string | null;
  select: (key: string | null) => void;
  /** All the picked nodes, when several can be (the project manager): shown picked too. */
  picks?: string[];
  /** Ctrl/Shift+click: adds the node to the picked ones, or takes it away. */
  toggle?: (key: string) => void;
  /** Something (a node or a palette item) is being dragged. */
  active: boolean;
  draggingKey: string | null;
  hint: DropHint | null;
  startNode: (key: string) => void;
  end: () => void;
  over: (key: string | null, where: DropWhere) => void;
  drop: () => void;
  /** The name of the meta a param opens or looks up, or a button's form; new ones included. */
  targetName: (n: StudioNode) => string | null;
  /** Can this node's screen be designed here (a datagrid, form or tab set)? */
  canOpen: (n: StudioNode) => boolean;
  open: (n: StudioNode) => void;
  /** Opens the right-click menu for a node, or for the canvas itself (null). */
  menu: (key: string | null, at: MenuPoint) => void;
  /** A grid canvas without the buttons bar (a structure's columns). */
  noButtons?: boolean;
  /** When given, the picked node shows a remove button (the project manager). */
  remove?: (key: string) => void;
  /** When given, a click on the end slot ("Drop a column") adds a text one there. */
  addEnd?: () => void;
  /** A form's layout (json_config.layout: sections, tabs, sidebar, wizard; '' none): its groups are drawn so. */
  formLayout?: string;
  /** What is dragged dropped on a group's heading, tab or step: it goes to the end of that group ('' the fields without one). */
  dropInGroup?: (name: string) => void;
  /** Moves a group's fields, as one block, before or after another group's ('' the fields without one: always first). */
  moveGroup?: (name: string, target: string, where: 'before' | 'after') => void;
  /** Gives a group's fields another group name ('' none: General; an existing name merges them). */
  renameGroup?: (name: string, next: string) => void;
  /** When given, grid columns and form fields get a handle on their right edge to drag their width (the project manager). */
  resize?: (key: string, patch: Record<string, unknown>) => void;
}

/** A width handle is being dragged: the frame under it must not start a move. */
let resizing = false;

/**
 * The handle on a column's or field's right edge: drag it to change the width (onMove with the
 * pointer's x while dragging, onDone at the end), double-click it to go back to the default width.
 */
function EdgeResizer({ label, onMove, onDone, onReset, className }: { label: string; onMove: (x: number, handle: HTMLElement) => void; onDone: () => void; onReset: () => void; className?: string }) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      title={t('Drag to resize, double-click to reset')}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        e.preventDefault();
        resizing = true;
        const handle = e.currentTarget;
        const move = (ev: PointerEvent) => onMove(ev.clientX, handle);
        const up = () => {
          resizing = false;
          handle.removeEventListener('pointermove', move);
          handle.removeEventListener('pointerup', up);
          handle.removeEventListener('pointercancel', up);
          onDone();
        };
        handle.setPointerCapture(e.pointerId);
        handle.addEventListener('pointermove', move);
        handle.addEventListener('pointerup', up);
        handle.addEventListener('pointercancel', up);
      }}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onReset();
      }}
      className={cx(
        'absolute inset-y-0 z-20 w-2 cursor-col-resize touch-none after:absolute after:inset-y-1 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:rounded-full after:bg-transparent after:transition-colors hover:after:bg-brand-solid',
        className,
      )}
    />
  );
}

type Axis = 'x' | 'y';

/** One node on the canvas: picked by a click, opened by a double click, dragged, and a drop target before or after it. */
function Frame({ node, ctx, axis, className, children, label = true }: { node: StudioNode; ctx: CanvasCtx; axis: Axis; className?: string; children: ReactNode; label?: boolean }) {
  const picked = ctx.selected === node.key || !!ctx.picks?.includes(node.key);
  const hint = ctx.hint?.key === node.key ? ctx.hint.where : null;

  return (
    <div
      draggable
      role="button"
      tabIndex={0}
      aria-pressed={picked}
      aria-label={nodeLabel(node)}
      onDragStart={(e) => {
        e.stopPropagation();
        if (resizing) {
          e.preventDefault();
          return;
        }
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', node.key);
        ctx.startNode(node.key);
      }}
      onDragEnd={ctx.end}
      onDragOver={(e) => {
        if (!ctx.active) return;
        e.preventDefault();
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        const first = axis === 'x' ? e.clientX < r.left + r.width / 2 : e.clientY < r.top + r.height / 2;
        ctx.over(node.key, first ? 'before' : 'after');
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        ctx.drop();
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (ctx.toggle && (e.ctrlKey || e.metaKey || e.shiftKey)) ctx.toggle(node.key);
        else ctx.select(node.key);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        ctx.menu(node.key, pointOf(e));
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (ctx.canOpen(node)) ctx.open(node);
      }}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          ctx.select(node.key);
        }
      }}
      className={cx(
        'group/frame relative cursor-grab rounded-lg outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2',
        picked ? 'ring-2 ring-brand' : 'ring-1 ring-transparent hover:ring-secondary',
        ctx.draggingKey === node.key && 'opacity-40',
        className,
        // A picked button gets room on its right for the remove x.
        picked && ctx.remove && node.kind === 'action' && 'pr-6',
      )}
    >
      {hint === 'before' && <span className={cx('pointer-events-none absolute z-20 rounded-full bg-brand-solid', axis === 'x' ? 'inset-y-0 -left-1.5 w-1' : 'inset-x-0 -top-1.5 h-1')} />}
      {hint === 'after' && <span className={cx('pointer-events-none absolute z-20 rounded-full bg-brand-solid', axis === 'x' ? 'inset-y-0 -right-1.5 w-1' : 'inset-x-0 -bottom-1.5 h-1')} />}
      {label && picked && (
        <span className="absolute -top-2.5 left-2 z-10 rounded-md bg-brand-solid px-1.5 text-[11px] leading-5 font-medium text-white">{nodeLabel(node)}</span>
      )}
      {picked && ctx.remove && (
        <button
          type="button"
          aria-label={t('Remove {name}', { name: nodeLabel(node) })}
          title={t('Remove (Del)')}
          onClick={(e) => {
            e.stopPropagation();
            ctx.remove?.(node.key);
          }}
          className={cx("absolute right-1 z-10 flex size-5", node.kind === "action" ? "top-1/2 -translate-y-1/2" : "top-1", " items-center justify-center rounded-md bg-primary text-fg-quaternary ring-1 ring-secondary outline-focus-ring hover:bg-error-primary hover:text-fg-error-primary focus-visible:outline-2")}
        >
          <XClose className="size-3.5" />
        </button>
      )}
      {children}
    </div>
  );
}

/** Opens the screen a menu item or tab points at, to design it. */
function OpenButton({ node, ctx }: { node: StudioNode; ctx: CanvasCtx }) {
  if (!ctx.canOpen(node)) return null;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        ctx.open(node);
      }}
      className="flex shrink-0 items-center gap-1 rounded-md bg-brand-solid px-2 py-0.5 text-xs font-semibold text-white opacity-0 outline-focus-ring group-hover/frame:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 group-aria-pressed/frame:opacity-100"
    >
      {t('Open')}
      <ArrowRight className="size-3.5" />
    </button>
  );
}

/** Where a container takes drops into itself (its empty body or the space after its children). */
function Inside({ node, ctx, empty, children, className }: { node: StudioNode; ctx: CanvasCtx; empty: string; children?: ReactNode; className?: string }) {
  const on = ctx.hint?.key === node.key && ctx.hint.where === 'into';
  return (
    <div
      onDragOver={(e) => {
        if (!ctx.active) return;
        e.preventDefault();
        e.stopPropagation();
        ctx.over(node.key, 'into');
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        ctx.drop();
      }}
      className={className}
    >
      {children}
      {(!node.children.length || ctx.active) && (
        <div className={cx('mt-1 rounded-md border border-dashed px-3 py-2 text-center text-xs', on ? 'border-brand bg-brand-primary_alt text-brand-secondary' : 'border-primary text-quaternary')}>{empty}</div>
      )}
    </div>
  );
}

/** The canvas's free space: a drop there goes at the end; a click there picks the meta itself. */
export function CanvasRoot({ ctx, children, className }: { ctx: CanvasCtx; children: ReactNode; className?: string }) {
  const on = (e: DragEvent) => {
    if (!ctx.active) return;
    e.preventDefault();
    ctx.over(null, 'end');
  };
  return (
    <div
      className={className}
      onClick={() => ctx.select(null)}
      onContextMenu={(e) => {
        e.preventDefault();
        ctx.menu(null, pointOf(e));
      }}
      onDragOver={on}
      onDrop={(e) => {
        e.preventDefault();
        ctx.drop();
      }}
    >
      {children}
    </div>
  );
}

function EndSlot({ ctx, text, className }: { ctx: CanvasCtx; text: string; className?: string }) {
  const on = ctx.hint?.key === null && ctx.hint.where === 'end';
  const look = cx('rounded-lg border border-dashed px-4 py-4 text-center text-sm', on ? 'border-brand bg-brand-primary_alt text-brand-secondary' : 'border-primary text-tertiary', className);
  // Clickable too (the project manager): adds a text column or field at the end.
  if (ctx.addEnd)
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          ctx.addEnd?.();
        }}
        className={cx(look, !on && 'hover:border-brand hover:bg-primary_hover hover:text-secondary', 'outline-focus-ring focus-visible:outline-2')}
      >
        <Plus className="mr-1 inline size-4" />
        {text}
      </button>
    );
  return (
    <div className={look}>
      <Plus className="mr-1 inline size-4" />
      {text}
    </div>
  );
}

export function StudioCanvas({ ctx, nodes, title }: { ctx: CanvasCtx; nodes: StudioNode[]; title: string }) {
  switch (ctx.mode) {
    case 'app':
      return <MenuCanvas ctx={ctx} nodes={nodes} title={title} />;
    case 'datagrid':
      return <GridCanvas ctx={ctx} nodes={nodes} title={title} />;
    case 'map':
    case 'calendar':
    case 'gantt':
      return <GridCanvas ctx={ctx} nodes={nodes} title={title} sketch={ctx.mode} />;
    case 'form':
      return <FormCanvas ctx={ctx} nodes={nodes} title={title} />;
    case 'tabs':
      return <TabsCanvas ctx={ctx} nodes={nodes} title={title} />;
    case 'dashboard':
      return <DashboardCanvas ctx={ctx} nodes={nodes} title={title} />;
    case 'page':
      // Pages are designed on PageCanvas, not here.
      return null;
  }
}

// ---- Menu (an app): a sidebar of items and groups. ----

function MenuCanvas({ ctx, nodes, title }: { ctx: CanvasCtx; nodes: StudioNode[]; title: string }) {
  const items = (list: StudioNode[], depth: number): ReactNode =>
    paramsOf(list).map((p) => {
      const Icon = (p.values.icon_cls && MENU_ICONS[p.values.icon_cls]) || (isContainer('app', p) ? Folder : Circle);
      const opens = ctx.targetName(p);
      return (
        <Frame key={p.key} node={p} ctx={ctx} axis="y" label={false} className="mb-1">
          <div className={cx('flex items-center gap-2.5 rounded-lg px-3 py-2', depth === 0 ? 'bg-primary' : '', p.values.is_show === false && 'opacity-50')}>
            {depth === 0 && <Icon className="size-5 shrink-0 text-fg-quaternary" />}
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-secondary">{nodeLabel(p)}</span>
            {opens ? <span className="max-w-[40%] truncate text-xs text-tertiary">→ {opens}</span> : isContainer('app', p) && <ChevronDown className="size-4 text-fg-quaternary" />}
            <OpenButton node={p} ctx={ctx} />
          </div>
          {isContainer('app', p) && (
            <Inside node={p} ctx={ctx} empty={t('Drop items into this group')} className="ml-6 border-l border-secondary pl-2">
              {items(p.children, depth + 1)}
            </Inside>
          )}
        </Frame>
      );
    });

  return (
    <CanvasRoot ctx={ctx} className="flex min-h-full gap-6 p-6">
      <div className="w-96 shrink-0 rounded-xl bg-secondary_alt p-3 shadow-xs ring-1 ring-secondary">
        <div className="mb-4 flex items-center gap-2.5 px-2 pt-1">
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand-solid text-sm font-semibold text-white">{title.charAt(0).toUpperCase()}</span>
          <span className="truncate text-sm font-semibold text-primary">{title}</span>
        </div>
        {items(nodes, 0)}
        <EndSlot ctx={ctx} text={t('Drag menu items or new screens here')} className="mt-2" />
      </div>
      <div className="hidden flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-secondary px-6 text-center text-sm text-quaternary lg:flex">
        <p>{t('Drop a new datagrid, form or tab set on the menu: it is made with the app and opens here to design.')}</p>
        <p>{t('Double-click a menu item, or press Open, to design the screen it opens.')}</p>
      </div>
    </CanvasRoot>
  );
}

// ---- Datagrid: its buttons, then columns side by side with sample rows. ----

function sample(p: ParamNode, row: number): ReactNode {
  const v = p.values;
  const options = (v.json_config as { options?: unknown })?.options;
  if (Array.isArray(options) && options.length) return String(options[row % options.length]);
  switch (v.data_type) {
    case 'integer':
      return v.is_select ? `${t('Record')} ${row + 1}` : String((row + 1) * 12);
    case 'decimal':
      return ((row + 1) * 1234.5).toLocaleString(undefined, { minimumFractionDigits: 2 });
    case 'date':
      return `2026-10-${String(10 + row).padStart(2, '0')}`;
    case 'datetime':
      return `2026-10-${String(10 + row).padStart(2, '0')} 09:30`;
    case 'time':
      return `${String(9 + row).padStart(2, '0')}:30`;
    case 'map':
      return `47.91${row}87, 106.91${row}77`;
    case 'boolean':
      return <CheckSquare className={cx('size-4', row % 2 ? 'text-fg-quaternary' : 'text-fg-brand-primary')} />;
    case 'subgrid':
    case 'detail':
      return <span className="text-brand-secondary">▸ {t('{n} rows', { n: row + 2 })}</span>;
    default:
      return `${nodeLabel(p)} ${row + 1}`;
  }
}

const BUTTON_ICONS = { add: Plus, edit: Edit01, delete: Trash01 } as Record<string, typeof Plus>;

function ButtonChip({ a, ctx }: { a: ActionNode; ctx: CanvasCtx }) {
  const Icon = BUTTON_ICONS[a.values.action] ?? Zap;
  const form = ctx.targetName(a);
  return (
    <Frame node={a} ctx={ctx} axis="x" label={false} className="shrink-0">
      <span
        title={form ? t('Opens {name}', { name: form }) : t('Pick its form in Properties')}
        className={cx(
          'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold',
          a.values.action === 'add' ? 'bg-brand-solid text-white' : a.values.action === 'delete' ? 'text-error-primary ring-1 ring-error_subtle ring-inset' : 'text-secondary ring-1 ring-primary ring-inset',
          !form && 'outline-2 outline-offset-1 outline-warning-500 outline-dashed',
        )}
      >
        <Icon className="size-4" />
        {nodeLabel(a)}
        {!a.values.show_in_toolbar && <span className="text-xs font-normal opacity-70">({t('on rows')})</span>}
      </span>
    </Frame>
  );
}

/** A grid; or a map, calendar or gantt (sketch): the same toolbar and columns, with a sketch of how it shows records above them. */
function GridCanvas({ ctx, nodes, title, sketch }: { ctx: CanvasCtx; nodes: StudioNode[]; title: string; sketch?: 'map' | 'calendar' | 'gantt' }) {
  const columns = paramsOf(nodes);
  const buttons = actionsOf(nodes);
  // The width of the column whose edge is being dragged, shown before it is kept.
  const [live, setLive] = useState<{ key: string; width: number } | null>(null);
  const liveRef = useRef(live);
  liveRef.current = live;
  return (
    <CanvasRoot ctx={ctx} className="min-h-full p-6">
      <div className="rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-secondary px-4 py-3">
          <p className="text-md font-semibold text-primary">{title}</p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-tertiary ring-1 ring-primary"><SearchLg className="size-4" />{t('Search')}</span>
            {buttons.map((a) => <ButtonChip key={a.key} a={a} ctx={ctx} />)}
            {!buttons.length && !ctx.noButtons && <span className="rounded-lg border border-dashed border-primary px-3 py-1.5 text-xs text-quaternary">{t('Drop buttons or forms here')}</span>}
          </div>
        </div>
        {sketch === 'map' && <MapSketch hasPlace={columns.some((c) => c.values.data_type === 'map')} />}
        {sketch === 'calendar' && <CalendarSketch hasDate={columns.some((c) => c.values.data_type === 'date' || c.values.data_type === 'datetime')} />}
        {sketch === 'gantt' && <GanttSketch dates={columns.filter((c) => c.values.data_type === 'date' || c.values.data_type === 'datetime').length} />}
        <div className="flex overflow-x-auto p-3">
          {columns.map((c) => {
            const saved = Number.parseInt(String(c.values.column_width ?? ''), 10);
            const width = live?.key === c.key ? live.width : saved > 40 ? saved : 160;
            return (
              <Frame key={c.key} node={c} ctx={ctx} axis="x" className={cx('mx-0.5 shrink-0', c.values.is_show === false && 'opacity-50')}>
                {ctx.resize && (
                  <EdgeResizer
                    label={t('Resize {name}', { name: nodeLabel(c) })}
                    className="-right-1.5"
                    onMove={(x, handle) => {
                      const left = handle.parentElement!.getBoundingClientRect().left;
                      setLive({ key: c.key, width: Math.max(MIN_COLUMN, Math.round(x - left)) });
                    }}
                    onDone={() => {
                      const at = liveRef.current;
                      setLive(null);
                      if (at && at.width !== saved) ctx.resize?.(c.key, { column_width: String(at.width) });
                    }}
                    onReset={() => c.values.column_width && ctx.resize?.(c.key, { column_width: null })}
                  />
                )}
                {live?.key === c.key && <span className="pointer-events-none absolute -top-2.5 right-2 z-20 rounded-md bg-brand-solid px-1.5 text-[11px] leading-5 font-medium text-white tabular-nums">{live.width}px</span>}
                <div style={{ width }}>
                  <div className="flex items-center gap-1.5 rounded-t-lg bg-secondary px-3 py-2.5 text-xs font-semibold text-tertiary">
                    <span className="min-w-0 flex-1 truncate">{nodeLabel(c)}</span>
                    {c.values.is_criteria && <FilterLines className="size-3.5 shrink-0" aria-label={t('Filter')} />}
                    {c.values.is_show === false && <EyeOff className="size-3.5 shrink-0" aria-label={t('Hidden')} />}
                  </div>
                  {[0, 1, 2].map((row) => (
                    <div key={row} className="truncate border-b border-secondary px-3 py-3 text-sm text-secondary">{sample(c, row)}</div>
                  ))}
                </div>
              </Frame>
            );
          })}
          <EndSlot ctx={ctx} text={t('Drop a column')} className="ml-2 flex w-40 shrink-0 items-center justify-center" />
        </div>
      </div>
    </CanvasRoot>
  );
}

/** A map screen's stand-in for its map: soft land and roads with a few pins; a note when no field holds the place yet. */
function MapSketch({ hasPlace }: { hasPlace: boolean }) {
  const pins = [
    [22, 38],
    [47, 62],
    [63, 30],
    [80, 55],
  ];
  return (
    <div className="relative mx-3 mt-3 h-56 overflow-hidden rounded-lg bg-secondary" aria-hidden="true">
      <svg className="absolute inset-0 size-full text-quaternary opacity-40" preserveAspectRatio="none" viewBox="0 0 100 100">
        <path d="M0 70 C20 60 35 80 55 65 S85 50 100 58" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <path d="M30 0 C34 30 26 55 38 100" fill="none" stroke="currentColor" strokeWidth="0.8" />
        <path d="M72 0 C66 25 78 60 70 100" fill="none" stroke="currentColor" strokeWidth="0.8" />
      </svg>
      {pins.map(([x, y]) => (
        <MarkerPin01 key={`${x}-${y}`} className="absolute size-6 -translate-x-1/2 -translate-y-full text-fg-brand-primary" style={{ left: `${x}%`, top: `${y}%` }} />
      ))}
      {!hasPlace && <SketchNote text={t('Drop a Map field below: it places the pins.')} />}
    </div>
  );
}

/** A note over a sketch when the fields it needs aren't there yet. */
const SketchNote = ({ text }: { text: string }) => (
  <p className="absolute inset-x-0 bottom-3 mx-auto w-fit rounded-md bg-primary px-2.5 py-1 text-xs text-tertiary shadow-xs">{text}</p>
);

/** A calendar screen's stand-in: a month of days with a few events. */
function CalendarSketch({ hasDate }: { hasDate: boolean }) {
  const events: Record<number, string> = { 3: 'bg-brand-solid', 9: 'bg-utility-green-500', 10: 'bg-utility-green-500', 16: 'bg-utility-orange-500', 24: 'bg-brand-solid' };
  return (
    <div className="relative mx-3 mt-3 overflow-hidden rounded-lg bg-secondary p-2" aria-hidden="true">
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: 35 }, (_, i) => (
          <div key={i} className="h-9 rounded bg-primary p-1">
            <span className="block text-[9px] leading-none text-quaternary">{(i % 31) + 1}</span>
            {events[i] && <span className={cx('mt-1 block h-1.5 rounded-full', events[i])} />}
          </div>
        ))}
      </div>
      {!hasDate && <SketchNote text={t('Drop a Date or Date & time field below: it places the events.')} />}
    </div>
  );
}

/** A gantt screen's stand-in: rows of bars along a timeline. */
function GanttSketch({ dates }: { dates: number }) {
  const bars = [
    [4, 30, 'bg-brand-solid'],
    [22, 28, 'bg-utility-green-500'],
    [40, 35, 'bg-utility-orange-500'],
    [58, 30, 'bg-brand-solid'],
    [70, 22, 'bg-utility-green-500'],
  ] as const;
  return (
    <div className="relative mx-3 mt-3 h-44 overflow-hidden rounded-lg bg-secondary px-3 py-3" aria-hidden="true">
      <div className="absolute inset-y-0 left-1/3 border-l border-dashed border-primary" />
      <div className="space-y-2.5">
        {bars.map(([left, width, color]) => (
          <div key={left} className="relative h-4">
            <span className={cx('absolute inset-y-0 rounded-full', color)} style={{ left: `${left}%`, width: `${width}%` }} />
          </div>
        ))}
      </div>
      {dates < 2 && <SketchNote text={t('Drop two Date fields below: each bar\'s start and end.')} />}
    </div>
  );
}

// ---- Form: fields in two columns, drawn by type. ----

/** The narrowest a grid column can be dragged to on the canvas, in px. */
const MIN_COLUMN = 60;

/** What a form field's width is called while its edge is dragged. */
const WIDTH_NAMES: Record<FieldWidth, string> = { small: 'Small', quarter: 'Quarter', half: 'Half', full: 'Full' };

const WIDE = ['text', 'detail', 'subgrid', 'multifile', 'signature', 'document', 'map'];

/** A field's place in the form grid: its width (json_config.width), else the whole row when its type needs it. */
function fieldSpan(v: { data_type?: string | null; json_config?: unknown }): string {
  return formSpan(v, WIDE.includes(String(v.data_type)));
}

function FieldMock({ p, ctx }: { p: ParamNode; ctx: CanvasCtx }) {
  const v = p.values;
  const box = 'flex h-10 items-center gap-2 rounded-lg bg-primary px-3 text-sm text-placeholder shadow-xs ring-1 ring-primary ring-inset';
  const options = (v.json_config as { options?: unknown })?.options;
  switch (v.data_type) {
    case 'boolean':
      return (
        <span className="flex items-center gap-2 py-2 text-sm text-secondary">
          <span className="size-4 rounded ring-1 ring-primary" />
          {nodeLabel(p)}
        </span>
      );
    case 'text':
      return <div className={cx(box, 'h-20 items-start pt-2')}>{v.default_value || t('Write here…')}</div>;
    case 'date':
    case 'datetime':
      return <div className={box}><Calendar className="size-4 text-fg-quaternary" />{v.data_type === 'date' ? 'yyyy-mm-dd' : 'yyyy-mm-dd hh:mm'}</div>;
    case 'time':
      return <div className={box}><Clock className="size-4 text-fg-quaternary" />hh:mm</div>;
    case 'map':
      return <div className={cx(box, 'h-32 justify-center bg-secondary')}><MarkerPin01 className="size-4" />{t('Map: click to drop a pin')}</div>;
    case 'singlefile':
    case 'multifile':
      return <div className={cx(box, 'h-16 justify-center border-dashed')}><UploadCloud02 className="size-4" />{t('Drop files or browse')}</div>;
    case 'button':
      return <div className="inline-flex items-center rounded-lg px-3 py-1.5 text-sm font-semibold text-secondary shadow-xs ring-1 ring-primary ring-inset">{v.label_name || v.param_name || t('Button')}</div>;
    case 'signature':
      return <div className={cx(box, 'h-20 justify-center')}><PenTool01 className="size-4" />{t('Sign here')}</div>;
    case 'detail':
    case 'subgrid':
      return (
        <div className="overflow-hidden rounded-lg ring-1 ring-secondary">
          <div className="flex items-center gap-2 bg-secondary px-3 py-2 text-xs font-semibold text-tertiary"><Columns03 className="size-4" />{ctx.targetName(p) ?? t('Pick the line form in Properties')}</div>
          {v.data_type === 'detail' && typeof v.ref_meta_id === 'number' && v.ref_meta_id > 0 ? (
            <LinesMock formId={v.ref_meta_id} foreignKey={(v.json_config as { foreign_key?: unknown } | null)?.foreign_key} />
          ) : (
            <div className="px-3 py-2 text-xs text-quaternary">{t('Lines are added here')}</div>
          )}
        </div>
      );
    default:
      if (v.is_select || (Array.isArray(options) && options.length)) {
        return (
          <div className={cx(box, 'justify-between')}>
            <span className="truncate">{Array.isArray(options) && options.length ? String(options[0]) : (ctx.targetName(p) ?? t('Choose…'))}</span>
            {v.is_select ? <SearchLg className="size-4 text-fg-quaternary" /> : <ChevronDown className="size-4 text-fg-quaternary" />}
          </div>
        );
      }
      return <div className={box}>{v.default_value || (v.data_type === 'integer' || v.data_type === 'decimal' ? '0' : '')}</div>;
  }
}

/** A detail's lines as the form shows them: the line form's columns, each as wide as its Width (or its type) makes it. */
function LinesMock({ formId, foreignKey }: { formId: number; foreignKey?: unknown }) {
  const [columns, setColumns] = useState<MetaParam[] | null>(null);
  useEffect(() => {
    let live = true;
    metaApi.params(formId).then(
      (params) => live && setColumns(visibleParams(params).filter((c) => c.field_path !== foreignKey)),
      () => live && setColumns([]),
    );
    return () => {
      live = false;
    };
  }, [formId, foreignKey]);
  if (!columns?.length) return <div className="px-3 py-2 text-xs text-quaternary">{t('Lines are added here')}</div>;
  const numeric = (c: MetaParam) => c.data_type === 'integer' || c.data_type === 'decimal';
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[44rem] table-fixed text-sm">
        <thead>
          <tr className="border-b border-secondary text-left text-xs text-tertiary">
            <th className="w-14 py-2 pl-3 font-medium">#</th>
            {columns.map((c) => (
              <th key={c.field_path} className={cx('px-2 py-2 font-medium', lineCellWidth(c), numeric(c) && 'text-right')}>{c.label_name || c.field_path}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="py-1.5 pl-3 text-xs text-quaternary">1</td>
            {columns.map((c) => (
              <td key={c.field_path} className={cx('px-1.5 py-1.5', lineCellWidth(c))}>
                <div className="h-9 rounded-lg bg-primary shadow-xs ring-1 ring-primary ring-inset" />
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** A form's fields by layout group (json_config.group), groups in the order they first come; '' is the fields with none. No groups at all: one list, no heading (name null). */
function fieldGroups<T extends { values: { json_config?: unknown } }>(fields: T[]): { name: string | null; fields: T[] }[] {
  const groupOf = (f: T) => {
    const g = (f.values.json_config as Record<string, unknown> | null | undefined)?.group;
    return typeof g === 'string' ? g.trim() : '';
  };
  if (fields.every((f) => !groupOf(f))) return [{ name: null, fields }];
  const isGeneral = (name: string) => [t('General'), 'General'].some((n) => n.toLowerCase() === name.toLowerCase());
  const out: { name: string; fields: T[] }[] = [];
  if (fields.some((f) => !groupOf(f))) out.push({ name: '', fields: [] });
  for (const f of fields) {
    let name = groupOf(f);
    if (isGeneral(name) && out[0]?.name === '') name = '';
    const group = out.find((g) => g.name === name);
    if (group) group.fields.push(f);
    else out.push({ name, fields: [f] });
  }
  return out;
}

function FormCanvas({ ctx, nodes, title }: { ctx: CanvasCtx; nodes: StudioNode[]; title: string }) {
  // Groups folded away (sections), and the group shown (tabs, sidebar, wizard): the canvas's own, not saved.
  const [folded, setFolded] = useState<Set<string>>(() => new Set());
  const [shownAt, setShownAt] = useState(0);
  const fold = (name: string) =>
    setFolded((now) => {
      const next = new Set(now);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  const groups = fieldGroups(paramsOf(nodes));
  const layout = ctx.formLayout ?? '';
  const named = groups[0]?.name !== null;
  const one = layout === 'tabs' || layout === 'sidebar' || layout === 'wizard';
  const at = Math.min(shownAt, groups.length - 1);
  const groupName = (name: string | null) => name || t('General');
  const pickGroup = (i: number) => (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    setShownAt(i);
  };
  // A group's heading, tab or step takes a drop: the part goes to the end of that group. A tab or
  // step dragged over shows its group, so the part can be dropped among its fields too. Every
  // group's fields stay on the page (the others hidden): the field dragged must not leave it, or
  // the browser drops the drag.
const [overGroup, setOverGroup] = useState<string | null>(null);
  // A group dragged by its heading, tab or step (not General, which always comes first), and where it would go.
  const [dragGroup, setDragGroup] = useState<string | null>(null);
  const [groupHint, setGroupHint] = useState<{ name: string; where: 'before' | 'after'; axis: 'x' | 'y' } | null>(null);
  const groupDrop = (name: string | null, i: number, axis: 'x' | 'y' = 'x') => {
    const key = name ?? '';
    const movable = !!ctx.moveGroup && !!key && groups.length > 1;
    if (!(ctx.dropInGroup && ctx.active) && !movable && dragGroup === null) return {};
    return {
      draggable: movable || undefined,
      onDragStart: movable
        ? (e: DragEvent) => {
            e.stopPropagation();
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', `group:${key}`);
            setDragGroup(key);
          }
        : undefined,
      onDragEnd: movable
        ? () => {
            setDragGroup(null);
            setGroupHint(null);
          }
        : undefined,
      onDragOver: (e: DragEvent) => {
        if (dragGroup !== null) {
          if (key === dragGroup) return setGroupHint(null);
          e.preventDefault();
          e.stopPropagation();
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const first = axis === 'x' ? e.clientX < r.left + r.width / 2 : e.clientY < r.top + r.height / 2;
          // Nothing goes before General.
          const where = first && key !== '' ? 'before' : 'after';
          if (groupHint?.name !== key || groupHint.where !== where) setGroupHint({ name: key, where, axis });
          return;
        }
        if (!(ctx.dropInGroup && ctx.active)) return;
        e.preventDefault();
        e.stopPropagation();
        if (overGroup !== key) setOverGroup(key);
        if (one && i !== at) setShownAt(i);
      },
      onDragLeave: () => {
        setOverGroup(null);
        setGroupHint(null);
      },
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setOverGroup(null);
        if (dragGroup !== null) {
          const hint = groupHint;
          setDragGroup(null);
          setGroupHint(null);
          if (!hint || hint.name === dragGroup) return;
          ctx.moveGroup?.(dragGroup, hint.name, hint.where);
          // The group moved stays shown, at its new place.
          const names = groups.map((g) => g.name ?? '').filter((n) => n !== dragGroup);
          names.splice(names.indexOf(hint.name) + (hint.where === 'after' ? 1 : 0), 0, dragGroup);
          if (one) setShownAt(names.indexOf(dragGroup));
          return;
        }
        ctx.dropInGroup?.(key);
        if (one) setShownAt(i);
      },
    };
  };
  const dropRing = (name: string | null) => {
    const key = name ?? '';
    const line =
      groupHint?.name === key &&
      cx(
        'relative before:absolute before:rounded-full before:bg-brand-solid',
        groupHint.axis === 'x' ? 'before:inset-y-1 before:w-0.5' : 'before:inset-x-0 before:h-0.5',
        groupHint.axis === 'x' ? (groupHint.where === 'before' ? 'before:-left-0.5' : 'before:-right-0.5') : groupHint.where === 'before' ? 'before:-top-0.5' : 'before:-bottom-0.5',
      );
    return cx(ctx.active && overGroup === key && 'bg-brand-primary ring-2 ring-brand', dragGroup === key && 'opacity-40', line);
  };

  // The width a field's edge is being dragged to, shown before it is kept.
  const [liveWidth, setLiveWidth] = useState<{ key: string; width: FieldWidth } | null>(null);
  const liveWidthRef = useRef(liveWidth);
  liveWidthRef.current = liveWidth;
  const withWidth = (f: ParamNode, width: FieldWidth | null) => {
    const json = { ...((f.values.json_config as Record<string, unknown> | null) ?? {}) };
    if (width) json.width = width;
    else delete json.width;
    // Nothing left: back to none, as a field without settings is kept.
    return Object.keys(json).length ? json : null;
  };
  const field = (f: ParamNode) => (
    <Frame
      key={f.key}
      node={f}
      ctx={ctx}
      axis="x"
      label={false}
      className={cx('p-2', fieldSpan(liveWidth?.key === f.key ? { ...f.values, json_config: withWidth(f, liveWidth.width) } : f.values), f.values.is_show === false && 'opacity-50')}
    >
      {ctx.resize && (
        <EdgeResizer
          label={t('Resize {name}', { name: nodeLabel(f) })}
          className="-right-2.5 hidden sm:block"
          onMove={(x, handle) => {
            // The form grid has four columns: where the pointer is picks how many the field takes.
            const cell = handle.parentElement!;
            const grid = cell.parentElement!.getBoundingClientRect();
            const gap = 16;
            const column = (grid.width + gap) / 4;
            const left = cell.getBoundingClientRect().left;
            const span = Math.min(4, Math.max(1, Math.round((x - left + gap) / column)));
            const now = widthOf(f.values);
            const width: FieldWidth = span === 1 ? (now === 'small' ? 'small' : 'quarter') : span === 2 ? 'half' : 'full';
            setLiveWidth((at) => (at?.key === f.key && at.width === width ? at : { key: f.key, width }));
          }}
          onDone={() => {
            const at = liveWidthRef.current;
            setLiveWidth(null);
            if (at && at.width !== widthOf(f.values)) ctx.resize?.(f.key, { json_config: withWidth(f, at.width) });
          }}
          onReset={() => widthOf(f.values) && ctx.resize?.(f.key, { json_config: withWidth(f, null) })}
        />
      )}
      {liveWidth?.key === f.key && <span className="pointer-events-none absolute -top-2.5 right-2 z-20 rounded-md bg-brand-solid px-1.5 text-[11px] leading-5 font-medium text-white">{t(WIDTH_NAMES[liveWidth.width])}</span>}
      {f.values.data_type !== 'boolean' && (
        <p className="mb-1.5 flex items-center gap-1 text-sm font-medium text-secondary">
          {nodeLabel(f)}
          {f.values.is_required && <span className="text-brand-tertiary">*</span>}
          {f.values.is_show === false && <EyeOff className="ml-1 size-3.5 text-fg-quaternary" />}
          {(f.values.data_type === 'singlefile' || f.values.data_type === 'multifile') && <Paperclip className="ml-1 size-3.5 text-fg-quaternary" />}
        </p>
      )}
      <div className="pointer-events-none">
        <FieldMock p={f} ctx={ctx} />
      </div>
    </Frame>
  );
  const grid = (fields: ParamNode[], end: boolean) => (
    <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-4">
      {fields.map(field)}
      {end && <EndSlot ctx={ctx} text={t('Drop a field')} className="sm:col-span-4" />}
    </div>
  );

  // A group being renamed (double click on its heading, tab or step): a box takes the label's place.
  const [renaming, setRenaming] = useState<string | null>(null);
  const rename = (key: string) =>
    ctx.renameGroup
      ? {
          onDoubleClick: (e: { stopPropagation: () => void }) => {
            e.stopPropagation();
            setRenaming(key);
          },
          title: t('Double-click to rename'),
        }
      : {};
  const nameBox = (key: string, className: string) => (
    <input
      key={`rename:${key}`}
      autoFocus
      aria-label={t('Group name')}
      defaultValue={groupName(key)}
      onFocus={(e) => e.currentTarget.select()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          e.currentTarget.value = groupName(key);
          e.currentTarget.blur();
        }
      }}
      onBlur={(e) => {
        const next = e.currentTarget.value.trim();
        setRenaming(null);
        if (next !== groupName(key)) ctx.renameGroup?.(key, next);
      }}
      className={cx('rounded-md bg-primary px-2 py-1 text-sm font-semibold text-primary shadow-xs ring-1 ring-brand outline-none', className)}
    />
  );
  // Tabs, sidebar, wizard: every group's fields, only the shown one visible.
  const panels = groups.map((g, i) => (
    <div key={g.name ?? i} hidden={i !== at}>
      {grid(g.fields, i === groups.length - 1)}
    </div>
  ));
  let body: ReactNode;
  if (!named || !one) {
    // One page, or sections: each group under its heading, folded with a click.
    body = (
      <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-4">
        {groups.flatMap(({ name, fields }) => [
          ...(name === null
            ? []
            : [
                renaming === name ? (
                  <div key={`group:${name}`} className="flex items-center gap-2 pt-2 first:pt-0 sm:col-span-4">
                    {nameBox(name, 'w-64')}
                  </div>
                ) : (
                <button
                  key={`group:${name}`}
                  type="button"
                  {...rename(name)}
                  aria-expanded={!folded.has(name)}
                  onClick={(e) => {
                    e.stopPropagation();
                    fold(name);
                  }}
                  {...groupDrop(name, 0, 'y')}
                  className={cx(
                    'flex items-center gap-2 rounded-md pt-2 text-left outline-focus-ring first:pt-0 focus-visible:outline-2 sm:col-span-4',
                    dropRing(name),
                    layout === 'sections' ? 'text-md font-semibold text-primary hover:text-secondary' : 'text-xs font-semibold text-tertiary hover:text-secondary',
                  )}
                >
                  <ChevronDown className={cx('size-3.5 shrink-0 transition-transform duration-150 motion-reduce:transition-none', folded.has(name) && '-rotate-90')} aria-hidden="true" />
                  {groupName(name)}
                  {folded.has(name) && <span className="text-xs font-medium text-quaternary">{t('{n} fields', { n: fields.length })}</span>}
                  <span className="ml-1 h-px flex-1 bg-border-secondary" aria-hidden="true" />
                </button>
                ),
              ]),
          ...(name !== null && folded.has(name) ? [] : fields).map(field),
        ])}
        <EndSlot ctx={ctx} text={t('Drop a field')} className="sm:col-span-4" />
      </div>
    );
  } else if (layout === 'tabs') {
    body = (
      <div className="space-y-5">
        <div role="tablist" aria-label={title} className="flex flex-wrap gap-1 border-b border-secondary">
          {groups.map((g, i) => renaming === (g.name ?? '') ? nameBox(g.name ?? '', 'mb-1 w-40') : (
            <button key={g.name ?? i} type="button" role="tab" aria-selected={i === at} onClick={pickGroup(i)} {...rename(g.name ?? '')} {...groupDrop(g.name, i)} className={cx('-mb-px rounded-t-md border-b-2 px-3 py-2 text-sm font-semibold outline-focus-ring focus-visible:outline-2', i === at ? 'border-brand text-brand-secondary' : 'border-transparent text-quaternary hover:text-secondary', dropRing(g.name))}>
              {groupName(g.name)}
            </button>
          ))}
        </div>
        {panels}
      </div>
    );
  } else if (layout === 'sidebar') {
    body = (
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-8">
        <div role="tablist" aria-orientation="vertical" aria-label={title} className="flex w-full shrink-0 flex-col gap-1 sm:w-44">
          {groups.map((g, i) => renaming === (g.name ?? '') ? nameBox(g.name ?? '', 'w-full') : (
            <button key={g.name ?? i} type="button" role="tab" aria-selected={i === at} onClick={pickGroup(i)} {...rename(g.name ?? '')} {...groupDrop(g.name, i, 'y')} className={cx('rounded-md px-3 py-2 text-left text-sm font-semibold outline-focus-ring focus-visible:outline-2', i === at ? 'bg-active text-secondary' : 'text-quaternary hover:bg-primary_hover hover:text-secondary', dropRing(g.name))}>
              {groupName(g.name)}
            </button>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="mb-4 border-b border-secondary pb-2 text-md font-semibold text-primary">{groupName(groups[at].name)}</h3>
          {panels}
        </div>
      </div>
    );
  } else {
    // Wizard: the steps, one shown.
    body = (
      <div className="space-y-6">
        <ol className="flex flex-wrap items-center gap-x-3 gap-y-2" aria-label={t('Steps')}>
          {groups.map((g, i) => (
            <li key={g.name ?? i} className="flex items-center gap-3">
              {i > 0 && <span aria-hidden="true" className={cx('h-px w-6 sm:w-10', i <= at ? 'bg-brand-solid' : 'bg-quaternary')} />}
              {renaming === (g.name ?? '') ? nameBox(g.name ?? '', 'w-40') : (
              <button type="button" aria-current={i === at ? 'step' : undefined} onClick={pickGroup(i)} {...rename(g.name ?? '')} {...groupDrop(g.name, i)} className={cx('flex items-center gap-2 rounded-md text-sm font-semibold outline-focus-ring focus-visible:outline-2', dropRing(g.name))}>
                <span className={cx('flex size-6 items-center justify-center rounded-full text-xs', i === at ? 'bg-brand-solid text-white' : i < at ? 'bg-brand-secondary text-brand-secondary' : 'bg-secondary text-tertiary')}>{i + 1}</span>
                <span className={i === at ? 'text-primary' : 'text-tertiary'}>{groupName(g.name)}</span>
              </button>
              )}
            </li>
          ))}
        </ol>
        {panels}
      </div>
    );
  }

  const lastStep = layout === 'wizard' && named && at === groups.length - 1;
  return (
    <CanvasRoot ctx={ctx} className="min-h-full p-6">
      <div className="mx-auto max-w-3xl rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
        <div className="border-b border-secondary px-6 py-4">
          <p className="text-lg font-semibold text-primary">{title}</p>
        </div>
        <div className="p-6">{body}</div>
        <div className="flex justify-end gap-3 border-t border-secondary px-6 py-4 text-sm font-semibold">
          <span className="rounded-lg px-3.5 py-2 text-secondary ring-1 ring-primary">{t('Cancel')}</span>
          {layout === 'wizard' && named && at > 0 && <span className="rounded-lg px-3.5 py-2 text-secondary ring-1 ring-primary">{t('Back')}</span>}
          <span className="rounded-lg bg-brand-solid px-3.5 py-2 text-white">{layout === 'wizard' && named && !lastStep ? t('Next') : t('Save')}</span>
        </div>
      </div>
    </CanvasRoot>
  );
}

// ---- Dashboard: its charts, live, at their size on the 12-column grid. ----

function DashboardCanvas({ ctx, nodes, title }: { ctx: CanvasCtx; nodes: StudioNode[]; title: string }) {
  return (
    <CanvasRoot ctx={ctx} className="min-h-full p-6">
      <p className="mb-4 text-lg font-semibold text-primary">{title}</p>
      <DashboardGrid>
        {paramsOf(nodes).map((p) => {
          const config = (p.values.json_config ?? {}) as { w?: unknown; h?: unknown };
          const w = Number(config.w) || 6;
          const h = Number(config.h) || 2;
          const chart = p.values.ref_meta_id ? Number(p.values.ref_meta_id) : null;
          return (
            <Frame key={p.key} node={p} ctx={ctx} axis="x" label={false} className={cx(spanClass(w), p.values.is_show === false && 'opacity-50')}>
              {chart ? (
                // The chart as saved; it doesn't react while it's being placed.
                <div className="pointer-events-none select-none" inert>
                  <ChartCard key={chart} metaId={chart} title={p.values.label_name} height={cardHeight(h)} />
                </div>
              ) : (
                <div className="flex items-center justify-center rounded-xl border border-dashed border-primary bg-primary px-4 text-center text-sm text-tertiary" style={{ height: cardHeight(h) }}>
                  {t('Pick the chart in Properties')}
                </div>
              )}
            </Frame>
          );
        })}
        <EndSlot ctx={ctx} text={t('Drag charts here')} className="md:col-span-12" />
      </DashboardGrid>
    </CanvasRoot>
  );
}

// ---- Tabs: the tab strip, and the picked tab's screen below it. ----

function TabsCanvas({ ctx, nodes, title }: { ctx: CanvasCtx; nodes: StudioNode[]; title: string }) {
  const tabs = paramsOf(nodes);
  const shown = tabs.find((n) => n.key === ctx.selected) ?? tabs[0];
  const screen = shown && !shown.refKey && shown.values.ref_meta_id ? Number(shown.values.ref_meta_id) : null;

  return (
    <CanvasRoot ctx={ctx} className="min-h-full p-6">
      <div className="rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
        <p className="mb-4 text-md font-semibold text-primary">{title}</p>
        <div className="flex items-end gap-1 overflow-x-auto border-b border-secondary">
          {tabs.map((n) => (
            <Frame key={n.key} node={n} ctx={ctx} axis="x" label={false} className="shrink-0 rounded-b-none">
              <span className={cx('flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold', shown?.key === n.key ? 'border-fg-brand-primary_alt text-brand-secondary' : 'border-transparent text-quaternary', n.values.is_show === false && 'opacity-50')}>
                {nodeLabel(n)}
                <OpenButton node={n} ctx={ctx} />
              </span>
            </Frame>
          ))}
          <EndSlot ctx={ctx} text={t('Drop a tab')} className="mb-1 ml-2 shrink-0 px-3 py-1.5" />
        </div>
        <div className="mt-5">
          {screen ? (
            // The tab's screen as last saved; it doesn't react while it's being designed.
            <div className="pointer-events-none max-h-[60vh] overflow-hidden select-none" inert>
              <DrilldownHost>
                <MetaView key={screen} metaId={screen} />
              </DrilldownHost>
            </div>
          ) : (
            <p className="rounded-lg border border-dashed border-primary px-6 py-12 text-center text-sm text-tertiary">
              {shown?.refKey
                ? t('{name} is new. Open it to design it; it is made at Save.', { name: ctx.targetName(shown) ?? '' })
                : shown
                  ? t('Pick the screen this tab shows in Properties, or drag a screen from the left onto the tab strip.')
                  : t('Drag tabs from the left.')}
            </p>
          )}
        </div>
      </div>
    </CanvasRoot>
  );
}
