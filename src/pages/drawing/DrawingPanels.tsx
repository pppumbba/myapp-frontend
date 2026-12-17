import { useState, type FC, type ReactNode } from 'react';
import {
  AlignHorizontalCentre02,
  AlignVerticalCenter02,
  ChevronDown,
  ChevronRight,
  Circle,
  DistributeSpacingHorizontal,
  DistributeSpacingVertical,
  Eye,
  EyeOff,
  FlexAlignBottom,
  FlexAlignLeft,
  FlexAlignRight,
  FlexAlignTop,
  Hash01,
  Image01,
  LayersTwo01,
  Lock01,
  LockUnlocked01,
  Minus,
  Square,
  Star01,
  TextInput,
  Type01,
} from '@untitledui/icons';
import type { MetaOption, MetaParam } from '../../lib/metaApi';
import type { WidgetProp } from '../../lib/pageApi';
import {
  absBox,
  canRotate,
  COLOR_TOKENS,
  findShape,
  insertShapes,
  parentOf,
  pathTo,
  removeShapes,
  resizeShape,
  rotatedBounds,
  unionBox,
  updateShape,
  type Constraint,
  type Drawing,
  type ShadowSize,
  type Shape,
  type ShapeState,
  type ShapeType,
} from '../../lib/drawing';
import { ComboField } from '../../components/ComboField';
import { IconPicker } from '../../components/IconPicker';
import { MENU_ICONS } from '../../render/AppView';
import { cx } from '@/utils/cx';
import { DesignPickButton } from '../../components/DesignPickerModal';
import { t } from '@/i18n';

export const TYPE_ICONS: Record<ShapeType, FC<{ className?: string }>> = {
  frame: Hash01,
  rect: Square,
  ellipse: Circle,
  line: Minus,
  text: Type01,
  image: Image01,
  icon: Star01,
  input: TextInput,
  group: LayersTwo01,
};

const inputClass = 'h-7 w-full min-w-0 rounded-md bg-primary px-2 text-xs text-primary ring-1 ring-primary outline-none ring-inset placeholder:text-placeholder focus:ring-2 focus:ring-brand';

// ---------------------------------------------------------------- layers

type DropAt = { id: string; where: 'before' | 'after' | 'inside' } | null;

/**
 * Moves shapes before, after or into another, keeping where they are on the frame (their
 * position is made relative to the new parent).
 */
export function moveShapes(d: Drawing, ids: string[], target: string, where: 'before' | 'after' | 'inside'): Drawing {
  // Not into itself or its own children.
  if (ids.some((id) => pathTo(d.shapes, target).includes(id))) return d;
  const moving = ids.map((id) => findShape(d.shapes, id)).filter((s): s is Shape => !!s);
  const absolute = new Map(moving.map((s) => [s.id, absBox(d.shapes, s)]));
  let shapes = removeShapes(d.shapes, new Set(ids));
  const targetShape = findShape(shapes, target);
  if (!targetShape) return d;
  const parent = where === 'inside' ? targetShape : parentOf(shapes, target);
  const origin = parent ? absBox(shapes, parent) : { x: 0, y: 0 };
  const placed = moving.map((s) => {
    const a = absolute.get(s.id)!;
    return { ...s, x: a.x - origin.x, y: a.y - origin.y };
  });
  if (where === 'inside') return { ...d, shapes: insertShapes(shapes, target, placed) };
  const list = parent?.children ?? shapes;
  const index = list.findIndex((s) => s.id === target) + (where === 'after' ? 1 : 0);
  shapes = insertShapes(shapes, parent?.id ?? null, placed, index);
  return { ...d, shapes };
}

/**
 * The layers, topmost first, as in Figma: click to pick (Shift adds), double-click to rename,
 * the eye hides and the lock keeps a shape from being picked on the canvas. Drag a layer to
 * reorder it, or onto a frame or group to put it inside.
 */
export function LayersPanel({ doc, selection, onSelect, commit, header }: { doc: Drawing; selection: string[]; onSelect: (ids: string[]) => void; commit: (next: Drawing, key?: string) => void; /** In place of the Layers title (the project page puts the frame row there). */ header?: ReactNode }) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [renaming, setRenaming] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [drop, setDrop] = useState<DropAt>(null);

  const rows: { s: Shape; depth: number }[] = [];
  const add = (list: Shape[], depth: number) => {
    for (const s of [...list].reverse()) {
      rows.push({ s, depth });
      if (s.children && !closed.has(s.id)) add(s.children, depth + 1);
    }
  };
  add(doc.shapes, 0);

  const toggle = (id: string, key: 'hidden' | 'locked') => {
    const s = findShape(doc.shapes, id);
    if (s) commit({ ...doc, shapes: updateShape(doc.shapes, id, { [key]: !s[key] }) });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {header ?? <p className="px-3 pt-3 pb-1 text-xs font-semibold text-tertiary">{t('Layers')}</p>}
      <ul className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-3" role="tree" aria-label={t('Layers')}>
        {!rows.length && <li className="px-2 py-2 text-xs text-quaternary">{t('Nothing drawn yet. Pick a tool above and drag on the frame.')}</li>}
        {rows.map(({ s, depth }) => {
          const Icon = TYPE_ICONS[s.type];
          const on = selection.includes(s.id);
          const dropHere = drop?.id === s.id ? drop.where : null;
          return (
            <li
              key={s.id}
              role="treeitem"
              aria-selected={on}
              draggable={renaming !== s.id}
              onDragStart={(e) => {
                setDragging(s.id);
                e.dataTransfer.effectAllowed = 'move';
                if (!selection.includes(s.id)) onSelect([s.id]);
              }}
              onDragEnd={() => {
                setDragging(null);
                setDrop(null);
              }}
              onDragOver={(e) => {
                if (!dragging || dragging === s.id) return;
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                const f = (e.clientY - r.top) / r.height;
                // Rows are topmost first: above a row means in front of it (after, in the list).
                const where = s.children && f > 0.25 && f < 0.75 ? 'inside' : f < 0.5 ? 'after' : 'before';
                setDrop({ id: s.id, where });
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (drop && dragging) commit(moveShapes(doc, selection.includes(dragging) ? selection : [dragging], drop.id, drop.where));
                setDrop(null);
                setDragging(null);
              }}
              className={cx(
                'group relative flex h-7 cursor-default items-center gap-1 rounded-md pr-1 text-xs',
                on ? 'bg-brand-primary_alt text-primary' : 'text-secondary hover:bg-primary_hover',
                s.hidden && 'opacity-50',
                dropHere === 'inside' && 'ring-2 ring-brand ring-inset',
              )}
              style={{ paddingLeft: 6 + depth * 14 }}
              onClick={(e) => onSelect(e.shiftKey ? (on ? selection.filter((i) => i !== s.id) : [...selection, s.id]) : [s.id])}
              onDoubleClick={() => setRenaming(s.id)}
            >
              {dropHere === 'after' && <span className="absolute inset-x-1 top-0 h-0.5 bg-brand-solid" />}
              {dropHere === 'before' && <span className="absolute inset-x-1 bottom-0 h-0.5 bg-brand-solid" />}
              {s.children ? (
                <button
                  type="button"
                  aria-label={closed.has(s.id) ? t('Open {name}', { name: s.name }) : t('Close {name}', { name: s.name })}
                  className="flex size-4 shrink-0 items-center justify-center text-fg-quaternary"
                  onClick={(e) => {
                    e.stopPropagation();
                    setClosed((c) => {
                      const n = new Set(c);
                      if (n.has(s.id)) n.delete(s.id);
                      else n.add(s.id);
                      return n;
                    });
                  }}
                >
                  {closed.has(s.id) ? <ChevronRight className="size-3" /> : <ChevronDown className="size-3" />}
                </button>
              ) : (
                <span className="size-4 shrink-0" />
              )}
              <Icon className="size-3.5 shrink-0 text-fg-quaternary" />
              {renaming === s.id ? (
                <input
                  autoFocus
                  defaultValue={s.name}
                  aria-label={t('Layer name')}
                  className={cx(inputClass, 'h-6')}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') setRenaming(null);
                  }}
                  onBlur={(e) => {
                    const name = e.target.value.trim();
                    if (name && name !== s.name) commit({ ...doc, shapes: updateShape(doc.shapes, s.id, { name }) });
                    setRenaming(null);
                  }}
                />
              ) : (
                <span className="min-w-0 flex-1 truncate">{s.name}</span>
              )}
              <RowToggle on={!!s.locked} label={s.locked ? t('Unlock {name}', { name: s.name }) : t('Lock {name}', { name: s.name })} onPress={() => toggle(s.id, 'locked')} icon={s.locked ? Lock01 : LockUnlocked01} />
              <RowToggle on={!!s.hidden} label={s.hidden ? t('Show {name}', { name: s.name }) : t('Hide {name}', { name: s.name })} onPress={() => toggle(s.id, 'hidden')} icon={s.hidden ? EyeOff : Eye} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function RowToggle({ on, label, onPress, icon: Icon }: { on: boolean; label: string; onPress: () => void; icon: FC<{ className?: string }> }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onPress();
      }}
      className={cx('flex size-5 shrink-0 items-center justify-center rounded text-fg-quaternary outline-focus-ring hover:text-fg-secondary focus-visible:outline-2', !on && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100')}
    >
      <Icon className="size-3.5" />
    </button>
  );
}

// ---------------------------------------------------------------- inspector

function Group({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="border-b border-secondary px-3 py-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-primary">{title}</h3>
        {action}
      </div>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

/** A small number box with its letter in front (X, Y, W…), as in Figma. */
function Num({ label, title, value, onChange, step = 1, min, suffix }: { label: string; title: string; value: number | undefined; onChange: (v: number) => void; step?: number; min?: number; suffix?: string }) {
  return (
    <label className="relative flex items-center" title={title}>
      <span className="pointer-events-none absolute left-2 text-[11px] text-quaternary">{label}</span>
      <input
        type="number"
        aria-label={title}
        step={step}
        min={min}
        value={value === undefined || Number.isNaN(value) ? '' : Math.round(value * 100) / 100}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (e.target.value !== '' && !Number.isNaN(n)) onChange(min !== undefined ? Math.max(min, n) : n);
        }}
        className={cx(inputClass, 'pl-6 tabular-nums', suffix && 'pr-6')}
      />
      {suffix && <span className="pointer-events-none absolute right-2 text-[11px] text-quaternary">{suffix}</span>}
    </label>
  );
}

function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <select aria-label={label} title={label} value={value} onChange={(e) => onChange(e.target.value as T)} className={cx(inputClass, 'pr-6')}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

const hex = (c: string | undefined) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : '#000000');

/**
 * A colour: a theme colour (follows light/dark and the app's theme), any colour from the
 * picker, or what's typed (a code, or {{setting}} / {field} for a colour from the data).
 */
function ColorField({ label, value, onChange, allowNone = true }: { label: string; value: string | undefined; onChange: (v: string | undefined) => void; allowNone?: boolean }) {
  const token = COLOR_TOKENS.find((c) => c.value === value);
  return (
    <div className="flex items-center gap-1.5">
      <label className="relative size-7 shrink-0 cursor-pointer overflow-hidden rounded-md ring-1 ring-primary ring-inset" title={t('Any colour')}>
        <span className="absolute inset-0" style={{ background: value || 'repeating-conic-gradient(var(--color-bg-tertiary) 0 25%, transparent 0 50%) 0 0 / 8px 8px' }} />
        <input type="color" aria-label={t('{label}: any colour', { label })} value={hex(value)} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
      <select
        aria-label={t('{label}: theme colour', { label })}
        value={token ? token.value : value ? 'custom' : ''}
        onChange={(e) => onChange(e.target.value === 'custom' ? (token || !value ? '#000000' : value) : e.target.value || undefined)}
        className={cx(inputClass, 'w-24 shrink-0 pr-5')}
      >
        {allowNone && <option value="">{t('None')}</option>}
        {COLOR_TOKENS.map((c) => (
          <option key={c.value} value={c.value}>
            {t(c.label)}
          </option>
        ))}
        <option value="custom">{t('Custom…')}</option>
      </select>
      {!token && value && (
        <input
          aria-label={t('{label}: colour code', { label })}
          value={value ?? ''}
          placeholder="#hex, {{key}}"
          onChange={(e) => onChange(e.target.value || undefined)}
          className={cx(inputClass, 'font-mono')}
        />
      )}
    </div>
  );
}

const H_OPTIONS: { value: Constraint; label: string }[] = [
  { value: 'start', label: 'Left' },
  { value: 'end', label: 'Right' },
  { value: 'stretch', label: 'Left & right' },
  { value: 'center', label: 'Center' },
  { value: 'scale', label: 'Scale' },
];
const V_OPTIONS: { value: Constraint; label: string }[] = [
  { value: 'start', label: 'Top' },
  { value: 'end', label: 'Bottom' },
  { value: 'stretch', label: 'Top & bottom' },
  { value: 'center', label: 'Center' },
  { value: 'scale', label: 'Scale' },
];
const SHADOW_OPTIONS: { value: ShadowSize; label: string }[] = [
  { value: 'none', label: 'No shadow' },
  { value: 'sm', label: 'Small shadow' },
  { value: 'md', label: 'Medium shadow' },
  { value: 'lg', label: 'Large shadow' },
];

type Align = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom' | 'hspace' | 'vspace';

/**
 * Lines up the selected shapes: with each other when there are several, with their parent
 * (or the frame) when there's one. Spacing evens the gaps between three or more.
 */
export function alignShapes(d: Drawing, ids: string[], how: Align): Drawing {
  const shapes = ids.map((id) => findShape(d.shapes, id)).filter((s): s is Shape => !!s);
  if (!shapes.length) return d;
  const boxes = new Map(shapes.map((s) => [s.id, rotatedBounds(absBox(d.shapes, s), s.rotation)]));
  let area = unionBox([...boxes.values()])!;
  if (shapes.length === 1) {
    const parent = parentOf(d.shapes, shapes[0].id);
    area = parent ? absBox(d.shapes, parent) : { x: 0, y: 0, w: d.w, h: d.h };
  }
  const moves = new Map<string, { dx: number; dy: number }>();
  if (how === 'hspace' || how === 'vspace') {
    if (shapes.length < 3) return d;
    const across = how === 'hspace';
    const sorted = [...shapes].sort((a, b) => (across ? boxes.get(a.id)!.x - boxes.get(b.id)!.x : boxes.get(a.id)!.y - boxes.get(b.id)!.y));
    const total = sorted.reduce((n, s) => n + (across ? boxes.get(s.id)!.w : boxes.get(s.id)!.h), 0);
    const gap = ((across ? area.w : area.h) - total) / (sorted.length - 1);
    let at = across ? area.x : area.y;
    for (const s of sorted) {
      const b = boxes.get(s.id)!;
      moves.set(s.id, across ? { dx: at - b.x, dy: 0 } : { dx: 0, dy: at - b.y });
      at += (across ? b.w : b.h) + gap;
    }
  } else {
    for (const s of shapes) {
      const b = boxes.get(s.id)!;
      const dx = how === 'left' ? area.x - b.x : how === 'right' ? area.x + area.w - b.x - b.w : how === 'hcenter' ? area.x + area.w / 2 - b.x - b.w / 2 : 0;
      const dy = how === 'top' ? area.y - b.y : how === 'bottom' ? area.y + area.h - b.y - b.h : how === 'vcenter' ? area.y + area.h / 2 - b.y - b.h / 2 : 0;
      moves.set(s.id, { dx, dy });
    }
  }
  let next = d.shapes;
  for (const [id, m] of moves) next = updateShape(next, id, (s) => ({ ...s, x: Math.round((s.x + m.dx) * 10) / 10, y: Math.round((s.y + m.dy) * 10) / 10 }));
  return { ...d, shapes: next };
}

const ALIGN_BUTTONS: { how: Align; label: string; icon: FC<{ className?: string }> }[] = [
  { how: 'left', label: 'Align left', icon: FlexAlignLeft },
  { how: 'hcenter', label: 'Align centres across', icon: AlignHorizontalCentre02 },
  { how: 'right', label: 'Align right', icon: FlexAlignRight },
  { how: 'top', label: 'Align top', icon: FlexAlignTop },
  { how: 'vcenter', label: 'Align middles', icon: AlignVerticalCenter02 },
  { how: 'bottom', label: 'Align bottom', icon: FlexAlignBottom },
  { how: 'hspace', label: 'Even gaps across (3 or more)', icon: DistributeSpacingHorizontal },
  { how: 'vspace', label: 'Even gaps down (3 or more)', icon: DistributeSpacingVertical },
];

/** What a placeholder menu offers: the widget's settings and the record's fields. */
export interface PlaceholderSource {
  settings: WidgetProp[];
  fields: MetaParam[];
}

function InsertPlaceholder({ source, onInsert }: { source: PlaceholderSource; onInsert: (text: string) => void }) {
  if (!source.settings.length && !source.fields.length) return null;
  return (
    <select
      aria-label={t('Put in a value')}
      value=""
      onChange={(e) => e.target.value && onInsert(e.target.value)}
      className={cx(inputClass, 'pr-6')}
    >
      <option value="">{t('Put in a value…')}</option>
      {source.settings.length > 0 && (
        <optgroup label={t('Widget settings')}>
          {source.settings.map((p) => (
            <option key={p.key} value={`{{${p.key}}}`}>
              {p.label} — {`{{${p.key}}}`}
            </option>
          ))}
        </optgroup>
      )}
      {source.fields.length > 0 && (
        <optgroup label={t('Record fields')}>
          {source.fields.map((p) => (
            <option key={p.field_path} value={`{${p.field_path}}`}>
              {p.label_name || p.field_path} — {`{${p.field_path}}`}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  );
}

/**
 * The right-hand panel: with nothing picked, the frame and where its data comes from; with
 * shapes picked, their position, constraints and look. Several picked: changes go to all.
 */
export function Inspector({
  doc,
  selection,
  commit,
  placeholders,
  settings,
  options,
}: {
  doc: Drawing;
  selection: string[];
  commit: (next: Drawing, key?: string) => void;
  placeholders: PlaceholderSource;
  settings: WidgetProp[];
  options: MetaOption[];
}) {
  const shapes = selection.map((id) => findShape(doc.shapes, id)).filter((s): s is Shape => !!s);
  if (!shapes.length) return <FrameInspector doc={doc} commit={commit} settings={settings} options={options} fields={placeholders.fields} />;

  const s = shapes[0];
  const many = shapes.length > 1;
  const set = (patch: Partial<Shape>, key?: string) => {
    let next = doc.shapes;
    for (const sh of shapes) next = updateShape(next, sh.id, patch);
    commit({ ...doc, shapes: next }, key ? `${selection.join(',')}:${key}` : undefined);
  };
  const has = (...types: ShapeType[]) => shapes.every((sh) => types.includes(sh.type));
  const inGroup = shapes.some((sh) => parentOf(doc.shapes, sh.id)?.type === 'group');

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="border-b border-secondary px-3 py-3">
        <p className="truncate text-xs font-semibold text-primary">{many ? t('{n} shapes', { n: shapes.length }) : s.name}</p>
        <div className="mt-2 flex flex-wrap gap-0.5">
          {ALIGN_BUTTONS.map((a) => (
            <button
              key={a.how}
              type="button"
              aria-label={t(a.label)}
              title={t(a.label)}
              disabled={(a.how === 'hspace' || a.how === 'vspace') && shapes.length < 3}
              onClick={() => commit(alignShapes(doc, selection, a.how))}
              className="flex size-7 items-center justify-center rounded-md text-fg-quaternary outline-focus-ring hover:bg-primary_hover hover:text-fg-secondary focus-visible:outline-2 disabled:opacity-40"
            >
              <a.icon className="size-4" />
            </button>
          ))}
        </div>
      </div>

      {!many && (
        <Group title={t('Position')}>
          <div className="grid grid-cols-2 gap-1.5">
            <Num label="X" title={t('Across')} value={s.x} onChange={(x) => set({ x }, 'x')} />
            <Num label="Y" title={t('Down')} value={s.y} onChange={(y) => set({ y }, 'y')} />
            <Num label="W" title={t('Width')} min={1} value={s.w} onChange={(w) => commit({ ...doc, shapes: updateShape(doc.shapes, s.id, (cur) => resizeKeep(cur, { w })) }, `${s.id}:w`)} />
            <Num label="H" title={t('Height')} min={1} value={s.h} onChange={(h) => commit({ ...doc, shapes: updateShape(doc.shapes, s.id, (cur) => resizeKeep(cur, { h })) }, `${s.id}:h`)} />
            {canRotate(s) && <Num label="↻" title={t('Turn')} value={s.rotation ?? 0} suffix="°" onChange={(rotation) => set({ rotation: ((rotation % 360) + 360) % 360 }, 'rotation')} />}
          </div>
        </Group>
      )}

      <Group title={t('Constraints')}>
        {inGroup ? (
          <p className="text-xs text-tertiary">{t('Shapes in a group scale with it.')}</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-1.5">
              <Select label={t('Across')} value={s.ch ?? 'start'} options={H_OPTIONS.map((o) => ({ ...o, label: t(o.label) }))} onChange={(ch) => set({ ch })} />
              <Select label={t('Down')} value={s.cv ?? 'start'} options={V_OPTIONS.map((o) => ({ ...o, label: t(o.label) }))} onChange={(cv) => set({ cv })} />
            </div>
            <p className="text-[11px] text-quaternary">{t('How it follows the frame when the page is wider or narrower.')}</p>
          </>
        )}
      </Group>

      <Group title={t('Layer')}>
        <Num label="%" title={t('Opacity')} min={0} value={Math.round((s.opacity ?? 1) * 100)} onChange={(v) => set({ opacity: Math.min(100, v) / 100 }, 'opacity')} />
      </Group>

      {has('text') && (
        <Group title={t('Text')}>
          {!many && (
            <textarea
              aria-label={t('Text')}
              rows={3}
              value={s.text ?? ''}
              onChange={(e) => set({ text: e.target.value }, 'text')}
              className={cx(inputClass, 'h-auto py-1.5')}
            />
          )}
          {!many && <InsertPlaceholder source={placeholders} onInsert={(p) => set({ text: `${s.text ?? ''}${p}` })} />}
          <div className="grid grid-cols-2 gap-1.5">
            <Num label="Aa" title={t('Text size')} min={1} value={s.fontSize ?? 14} onChange={(fontSize) => set({ fontSize }, 'fontSize')} />
            <Select
              label={t('Weight')}
              value={String(s.fontWeight ?? 400)}
              options={[
                { value: '400', label: t('Regular') },
                { value: '500', label: t('Medium') },
                { value: '600', label: t('Semibold') },
                { value: '700', label: t('Bold') },
              ]}
              onChange={(v) => set({ fontWeight: Number(v) })}
            />
            <Select
              label={t('Alignment')}
              value={s.align ?? 'left'}
              options={[
                { value: 'left', label: t('Left') },
                { value: 'center', label: t('Center') },
                { value: 'right', label: t('Right') },
              ]}
              onChange={(align) => set({ align })}
            />
            <Select
              label={t('Up and down')}
              value={s.valign ?? 'top'}
              options={[
                { value: 'top', label: t('Top') },
                { value: 'middle', label: t('Middle') },
                { value: 'bottom', label: t('Bottom') },
              ]}
              onChange={(valign) => set({ valign })}
            />
            <Num label="↕" title={t('Line height')} step={0.1} min={0.5} value={s.lineHeight ?? 1.4} onChange={(lineHeight) => set({ lineHeight }, 'lineHeight')} />
            <label className="flex items-center gap-1.5 text-xs text-secondary">
              <input type="checkbox" checked={!!s.mono} onChange={(e) => set({ mono: e.target.checked })} />
              {t('Monospace')}
            </label>
            <label className="flex items-center gap-1.5 text-xs text-secondary">
              <input type="checkbox" checked={!!s.truncate} onChange={(e) => set({ truncate: e.target.checked })} />
              {t('One line (…)')}
            </label>
          </div>
        </Group>
      )}

      {has('input') && (
        <Group title={t('Input')}>
          {!many && (
            <Select
              label={t('Setting')}
              value={s.bind ?? ''}
              options={[{ value: '', label: t('Pick a setting…') }, ...settings.map((p) => ({ value: p.key, label: p.label || p.key }))]}
              onChange={(bind) => set({ bind })}
            />
          )}
          {!many && <input aria-label={t('Placeholder')} placeholder={t('Placeholder')} value={s.placeholder ?? ''} onChange={(e) => set({ placeholder: e.target.value }, 'placeholder')} className={inputClass} />}
          <div className="grid grid-cols-2 gap-1.5">
            <Num label="Aa" title={t('Text size')} min={1} value={s.fontSize ?? 14} onChange={(fontSize) => set({ fontSize }, 'fontSize')} />
            <Select
              label={t('Alignment')}
              value={s.align ?? 'left'}
              options={[
                { value: 'left', label: t('Left') },
                { value: 'center', label: t('Center') },
                { value: 'right', label: t('Right') },
              ]}
              onChange={(align) => set({ align })}
            />
          </div>
          <ColorField label={t('Text colour')} value={s.color} onChange={(color) => set({ color }, 'color')} />
          <p className="text-[11px] text-quaternary">{t('Shows the setting. Where the widget is edited (a line\'s Edit window), it becomes the control of the field the setting is mapped to: a lookup, date, time, number, yes/no, list or text.')}</p>
        </Group>
      )}

      {has('image') && !many && (
        <Group title={t('Picture')}>
          <input aria-label={t('Picture address')} placeholder="https://…/picture.jpg, {{key}}" value={s.src ?? ''} onChange={(e) => set({ src: e.target.value }, 'src')} className={inputClass} />
          <DesignPickButton className="self-start" onPick={(picture) => set({ src: picture.url })} />
          <Select
            label={t('Fit')}
            value={s.fit ?? 'cover'}
            options={[
              { value: 'cover', label: t('Fill (crop)') },
              { value: 'contain', label: t('Fit (whole picture)') },
            ]}
            onChange={(fit) => set({ fit })}
          />
        </Group>
      )}

      {has('icon') && (
        <Group title={t('Icon')}>
          <IconPicker size="sm" icons={MENU_ICONS} value={s.icon} onChange={(icon) => set({ icon: icon ?? 'star' })} />
        </Group>
      )}

      {!has('line', 'group') && (
        <Group title={has('text', 'icon') ? t('Colour') : t('Fill')}>
          <ColorField label={t('Fill')} value={s.fill} onChange={(fill) => set({ fill }, 'fill')} />
        </Group>
      )}

      {has('rect', 'ellipse', 'frame', 'image', 'line', 'input') && (
        <Group title={t('Stroke')}>
          <ColorField label={t('Stroke')} value={s.stroke} onChange={(stroke) => set({ stroke, strokeWidth: stroke ? s.strokeWidth || 1 : s.strokeWidth }, 'stroke')} />
          <Num label="px" title={t('Stroke width')} min={0} value={s.strokeWidth ?? 0} onChange={(strokeWidth) => set({ strokeWidth }, 'strokeWidth')} />
        </Group>
      )}

      {!many && !has('group') && (
        <>
          <StateGroup title={t('Hover')} hint={t('While the pointer is on it.')} kind={s.type} value={s.hover} onChange={(hover) => set({ hover })} />
          <StateGroup title={t('Pressed')} hint={t('While it’s pressed.')} kind={s.type} value={s.active} onChange={(active) => set({ active })} />
          <StateGroup title={t('Selected')} hint={t('While its widget is the selected one, in a grid’s rows drawn as cards.')} kind={s.type} value={s.selected} onChange={(selected) => set({ selected })} />
        </>
      )}

      {has('rect', 'frame', 'image', 'ellipse', 'input') && (
        <Group title={t('Corners and shadow')}>
          <div className="grid grid-cols-2 gap-1.5">
            {has('rect', 'frame', 'image', 'input') && <Num label="◜" title={t('Corner radius')} min={0} value={s.radius ?? 0} onChange={(radius) => set({ radius }, 'radius')} />}
            <Select label={t('Shadow')} value={s.shadow ?? 'none'} options={SHADOW_OPTIONS.map((o) => ({ ...o, label: t(o.label) }))} onChange={(shadow) => set({ shadow })} />
          </div>
          {has('frame') && (
            <label className="flex items-center gap-1.5 text-xs text-secondary">
              <input type="checkbox" checked={!!s.clip} onChange={(e) => set({ clip: e.target.checked })} />
              {t('Hide what sticks out')}
            </label>
          )}
        </Group>
      )}
    </div>
  );
}

/**
 * A hover or pressed look: only what's set here changes (empty: as it is). A shape's colour,
 * stroke, opacity and shadow; the frame's background, opacity and shadow.
 */
function StateGroup({ title, hint, kind, value, onChange }: { title: string; hint: string; kind: ShapeType | 'drawing'; value: ShapeState | undefined; onChange: (next: ShapeState | undefined) => void }) {
  const v = value ?? {};
  const put = (patch: Partial<ShapeState>) => {
    const next: ShapeState = { ...v, ...patch };
    for (const k of Object.keys(next) as (keyof ShapeState)[]) if (next[k] === undefined || next[k] === '') delete next[k];
    onChange(Object.keys(next).length ? next : undefined);
  };
  const colour = kind === 'text' || kind === 'icon';
  return (
    <Group title={title}>
      <p className="text-[11px] text-quaternary">{hint}</p>
      {kind !== 'line' && <ColorField label={colour ? t('Colour') : kind === 'drawing' ? t('Background') : t('Fill')} value={v.fill} onChange={(fill) => put({ fill })} />}
      {kind !== 'drawing' && !colour && <ColorField label={t('Stroke')} value={v.stroke} onChange={(stroke) => put({ stroke })} />}
      <div className="grid grid-cols-2 gap-1.5">
        <Num label="%" title={t('Opacity')} min={0} value={v.opacity == null ? 100 : Math.round(v.opacity * 100)} onChange={(o) => put({ opacity: o >= 100 ? undefined : Math.max(0, o) / 100 })} />
        {!colour && kind !== 'line' && (
          <Select label={t('Shadow')} value={v.shadow ?? ''} options={[{ value: '', label: t('As it is') }, ...SHADOW_OPTIONS.map((o) => ({ ...o, label: t(o.label) }))]} onChange={(shadow) => put({ shadow: (shadow || undefined) as ShapeState['shadow'] })} />
        )}
      </div>
    </Group>
  );
}

/** W/H typed in: the shape's own box; a frame's children follow their constraints. */
function resizeKeep(s: Shape, patch: { w?: number; h?: number }): Shape {
  return resizeShape(s, { x: s.x, y: s.y, w: patch.w ?? s.w, h: patch.h ?? s.h });
}

/** Nothing picked: the frame's size and look, and the record its {field} values come from. */
function FrameInspector({ doc, commit, settings, options, fields }: { doc: Drawing; commit: (next: Drawing, key?: string) => void; settings: WidgetProp[]; options: MetaOption[]; fields: MetaParam[] }) {
  const set = (patch: Partial<Drawing>, key?: string) => commit({ ...doc, ...patch }, key ? `frame:${key}` : undefined);
  const source = doc.source ?? {};
  const setSource = (patch: Partial<NonNullable<Drawing['source']>>, key?: string) => set({ source: { ...source, ...patch } }, key ? `source:${key}` : undefined);
  const grids = options.filter((o) => ['datagrid', 'statement', 'calendar', 'gantt', 'map'].includes(o.type ?? ''));

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <Group title={t('Frame')}>
        <div className="grid grid-cols-2 gap-1.5">
          <Num label="W" title={t('Width as drawn')} min={20} value={doc.w} onChange={(w) => set({ w }, 'w')} />
          <Num label="H" title={t('Height')} min={20} value={doc.h} onChange={(h) => set({ h }, 'h')} />
        </div>
        <p className="text-[11px] text-quaternary">{t('On a page it’s as wide as its column; shapes follow their constraints. Drag the frame’s edge to try it.')}</p>
        <ColorField label={t('Background')} value={doc.fill} onChange={(fill) => set({ fill }, 'fill')} />
        <div className="grid grid-cols-2 gap-1.5">
          <Num label="◜" title={t('Corner radius')} min={0} value={doc.radius ?? 0} onChange={(radius) => set({ radius }, 'radius')} />
          <Select label={t('Shadow')} value={doc.shadow ?? 'none'} options={SHADOW_OPTIONS.map((o) => ({ ...o, label: t(o.label) }))} onChange={(shadow) => set({ shadow })} />
        </div>
        <label className="flex items-center gap-1.5 text-xs text-secondary">
          <input type="checkbox" checked={doc.clip !== false} onChange={(e) => set({ clip: e.target.checked })} />
          {t('Hide what sticks out')}
        </label>
      </Group>

      <StateGroup title={t('Hover')} hint={t('The whole widget, while the pointer is on it.')} kind="drawing" value={doc.hover} onChange={(hover) => set({ hover })} />
      <StateGroup title={t('Pressed')} hint={t('The whole widget, while it’s pressed.')} kind="drawing" value={doc.active} onChange={(active) => set({ active })} />
      <StateGroup title={t('Selected')} hint={t('The whole widget, while it’s the selected one in a grid’s rows drawn as cards.')} kind="drawing" value={doc.selected} onChange={(selected) => set({ selected })} />

      <Group title={t('Data')}>
        <p className="text-[11px] text-quaternary">{t('Text, colours and pictures can show a record’s {field} values. Pick where the record comes from.')}</p>
        <ComboField
          aria-label={t('Records from')}
          size="sm"
          placeholder={t('No record')}
          items={[{ id: '', label: t('No record') }, ...grids.map((o) => ({ id: String(o.id), label: o.name }))]}
          value={source.meta_id ? String(source.meta_id) : ''}
          onChange={(v) => setSource({ meta_id: v ? Number(v) : null })}
        />
        {source.meta_id ? (
          <>
            <Select
              label={t('Which record')}
              value={source.record_setting ?? ''}
              options={[{ value: '', label: t('The first one') }, ...settings.map((p) => ({ value: p.key, label: t('The one setting “{label}” names', { label: p.label }) }))]}
              onChange={(record_setting) => setSource({ record_setting: record_setting || undefined })}
            />
            {!source.record_setting && (
              <div className="grid grid-cols-2 gap-1.5">
                <Select label={t('Sorted by')} value={source.sort ?? ''} options={[{ value: '', label: t('Grid’s order') }, ...fields.map((f) => ({ value: f.field_path, label: f.label_name || f.field_path }))]} onChange={(sort) => setSource({ sort: sort || undefined })} />
                <Select label={t('Direction')} value={source.dir ?? 'desc'} options={[{ value: 'desc', label: t('Newest / largest') }, { value: 'asc', label: t('Oldest / smallest') }]} onChange={(dir) => setSource({ dir })} />
              </div>
            )}
            <input aria-label={t('Record shown while drawing (id)')} placeholder={t('Record shown while drawing (id)')} value={source.sample_id ?? ''} onChange={(e) => setSource({ sample_id: e.target.value || undefined }, 'sample')} className={inputClass} />
          </>
        ) : null}
      </Group>

      <Group title={t('Widget settings')}>
        {settings.length ? (
          <ul className="space-y-1">
            {settings.map((p) => (
              <li key={p.key} className="flex items-baseline justify-between gap-2 text-xs">
                <span className="truncate text-secondary">{p.label}</span>
                <code className="shrink-0 font-mono text-[11px] text-tertiary">{`{{${p.key}}}`}</code>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-tertiary">{t('This widget has no settings. Add them in the widget library to use {{key}} in the drawing.')}</p>
        )}
      </Group>
    </div>
  );
}
