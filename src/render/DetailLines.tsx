import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { pageApi, type GridWidgetView } from '../lib/pageApi';
import { GridWidgetRows, useWidgetValues } from './GridWidgetRows';
import '../styles/lines-flat.css';
import { DrawingInputsContext, useDrawingFrame, type DrawingInputs } from './DrawingView';
import { WidgetBlock } from './WidgetView';
import { Modal } from '../components/Modal';
import { Dropdown } from '@/components/base/dropdown/dropdown';
import { ChevronDown, ChevronRight, Edit01, Grid01, Plus, Trash01 } from '@untitledui/icons';
import type { DataRow } from '../lib/dataApi';
import type { MetaParam } from '../lib/metaApi';
import { ComboField } from '../components/ComboField';
import { LookupCriteriaScope, useLookupCriteria } from './lookupCriteria';
import { DatePicker } from '../components/DatePicker';
import { TimePicker } from '../components/TimePicker';
import { LineMapField } from './MapField';
import { limitsOf } from './dateLimits';
import { IconAction } from '../components/ui';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { DecimalInput } from '@/components/DecimalInput';
import { Toggle } from '@/components/base/toggle/toggle';
import { Checkbox } from '@/components/base/checkbox/checkbox';
import { Cell, formatNumber } from './Cell';
import { formulaOf } from './formula';
import { filledFrom, isOneToOne, lookupFields, optionsOf, primaryKey, title, visibleParams, type DetailNode } from './definitions';
import { startValues, toPayload } from './formValues';
import { LookupDialog, LookupField } from './LookupField';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';
import { EmptyArt } from '../components/EmptyArt';
import { FORM_ROW, lineColumnWidth } from './fieldWidth';
import { ColumnResizer, lineWidthsKey, readColumnWidths, saveColumnWidths } from './columnWidths';

/** Where a line keeps its own lines, by sub-detail field. A symbol, so it never mixes with field values. */
export const SUBLINES: unique symbol = Symbol('sublines');

/** One line being edited. _key keeps React rows stable; _id is the saved line's primary key. */
export type Line = Record<string, string | boolean> & { _key: string; _id?: string; [SUBLINES]?: Record<string, Line[]> };

/**
 * A line's amount from the detail's json_config.amount: one column as it is (e.g. quantity),
 * or two multiplied (quantity × unit price). Null when the detail has no amount.
 */
export function lineAmount(detail: MetaParam, line: Line): number | null {
  const amount = detail.json_config?.amount;
  if (!Array.isArray(amount) || amount.length < 1 || amount.length > 2) return null;
  const n = amount.reduce((product: number, column) => product * Number(line[String(column)]), 1);
  return Number.isFinite(n) ? n : 0;
}

let lineSeq = 0;

/** A new, empty line of this detail; its own details start with no lines, and a one-to-one with its one blank record. */
export function blankLine(node: DetailNode): Line {
  return {
    ...startValues(visibleParams(node.def.params), null),
    _key: `new-${++lineSeq}`,
    [SUBLINES]: Object.fromEntries(node.children.map((c) => [c.detail.field_path, isOneToOne(c.detail) ? [blankLine(c)] : []])),
  };
}

/** Values for lines not saved yet (e.g. a consolidate's merged lines): new lines, defaults under the values. */
export function newLines(node: DetailNode, rows: DataRow[]): Line[] {
  return rows.map((r) => {
    const blank = blankLine(node);
    return { ...blank, ...startValues(visibleParams(node.def.params), null, r), _key: blank._key, [SUBLINES]: blank[SUBLINES] } as Line;
  });
}

/**
 * Saved lines (as the API sends them, each with its own lines under their fields) as editable
 * lines. A one-to-one arrives as one object or null, and is always one line: its record, or a
 * blank one to fill in.
 */
export function startLines(node: DetailNode, rows: unknown): Line[] {
  if (isOneToOne(node.detail)) return rows && typeof rows === 'object' && !Array.isArray(rows) ? toLines(node, [rows as DataRow]) : [blankLine(node)];
  return Array.isArray(rows) ? toLines(node, rows as DataRow[]) : [];
}

function toLines(node: DetailNode, rows: DataRow[]): Line[] {
  const key = primaryKey(node.def.params);
  return rows.map((r) => ({
    ...startValues(visibleParams(node.def.params), r),
    _key: `${node.detail.field_path}-${r[key]}`,
    _id: String(r[key]),
    [SUBLINES]: Object.fromEntries(node.children.map((c) => [c.detail.field_path, startLines(c, r[c.detail.field_path])])),
  }));
}

/** What the API takes for a detail: its lines, or for a one-to-one its one record. */
export function detailPayload(node: DetailNode, lines: Line[]): DataRow[] | DataRow | null {
  const out = linesPayload(node, lines);
  return isOneToOne(node.detail) ? (out[0] ?? null) : out;
}

/**
 * Lines as the API expects them: kept lines with their id, each with its own lines under
 * their fields, and the fields those lines add up into (total_field) filled with the sum.
 */
export function linesPayload(node: DetailNode, lines: Line[]): DataRow[] {
  const fields = visibleParams(node.def.params);
  const key = primaryKey(node.def.params);
  return lines.map((l) => {
    const out: DataRow = { ...(l._id ? { [key]: Number(l._id) } : {}), ...toPayload(fields, l) };
    for (const c of node.children) {
      const sub = l[SUBLINES]?.[c.detail.field_path] ?? [];
      out[c.detail.field_path] = detailPayload(c, sub);
      const total = c.detail.json_config?.total_field;
      if (typeof total === 'string' && Array.isArray(c.detail.json_config?.amount) && !isOneToOne(c.detail)) {
        out[total] = Math.round(sub.reduce((s, x) => s + (lineAmount(c.detail, x) ?? 0), 0) * 100) / 100;
      }
    }
    return out;
  });
}

/** Typed-in numbers (not lookups, whose ids are integers too) sit right-aligned. */
const numeric = (f: MetaParam) => (f.data_type === 'integer' || f.data_type === 'decimal') && !f.is_select && !Array.isArray(f.json_config?.options);
const choice = (f: MetaParam) => (f.is_select && !!f.ref_meta_id) || Array.isArray(f.json_config?.options);

/** Column widths, so names and prices aren't cut off. */
const lineTypeWidth = (f: MetaParam) => (choice(f) ? 'w-56' : f.data_type === 'datetime' ? 'w-60' : f.data_type === 'date' ? 'w-44' : f.data_type === 'time' ? 'w-36' : f.data_type === 'map' ? 'w-64' : f.data_type === 'decimal' ? 'w-36' : numeric(f) ? 'w-24' : 'w-40');

/**
 * A line column's width: its Width setting, else what its type needs. The same on the header
 * and the cells of a fixed-layout table, so the columns stay put whether there are lines or not.
 */
export const lineCellWidth = (f: MetaParam) => lineColumnWidth(f) || lineTypeWidth(f);

/**
 * The width a lines table shows (--view-width on its scroll box), measured again as it resizes:
 * the empty message keeps to it, pinned left, so it stays centred in view when the table is wider
 * than its box, as the datagrid's does (GridView useFrozenOffsets).
 */
function useViewWidth() {
  const observer = useRef<ResizeObserver | null>(null);
  // A callback ref: the box comes and goes (the table shows only when the lines aren't shown as widgets).
  return useCallback((box: HTMLDivElement | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!box) return;
    const fit = () => box.style.setProperty('--view-width', `${box.clientWidth}px`);
    fit();
    observer.current = new ResizeObserver(fit);
    observer.current.observe(box);
  }, []);
}

/**
 * A detail as an editable table: one row per line, one column per visible param of the line
 * form. When the line form has details of its own, each row opens to show its lines in
 * tables below it, and a line field they add up into (their total_field) is worked out, not
 * typed. Errors arrive keyed like "lines.2.deliveries.0.quantity", as the API sends them;
 * prefix is the part above this table ("lines.2.").
 */
export function DetailLines({
  node,
  lines,
  errors,
  prefix = '',
  onChange,
}: {
  node: DetailNode;
  lines: Line[];
  errors: Record<string, string[]>;
  prefix?: string;
  onChange: (lines: Line[]) => void;
}) {
  const { detail, def, children } = node;
  // The column pointing back at the record above is filled in by the server.
  const columns = visibleParams(def.params).filter((p) => p.field_path !== detail.json_config?.foreign_key);
  // A one-column amount (e.g. quantity) is already a column; only a product gets its own.
  const amount = detail.json_config?.amount;
  const hasAmount = Array.isArray(amount) && amount.length === 2;
  const hasTotal = Array.isArray(amount) && amount.length > 0;
  const total = lines.reduce((sum, l) => sum + (lineAmount(detail, l) ?? 0), 0);
  const name = detail.label_name || title(def.meta);
  const listError = errors[`${prefix}${detail.field_path}`]?.[0];
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const viewRef = useViewWidth();
  // Column widths this person dragged on these lines (by line form), in this browser; they win over the builder's.
  const widthsKey = lineWidthsKey(def.meta.id);
  const [dragged, setDragged] = useState(() => readColumnWidths(widthsKey));
  // Lines ticked (by _key): Remove above takes them away.
  const [ticked, setTicked] = useState<Set<string>>(() => new Set());
  const tickedAt = lines.flatMap((l, j) => (ticked.has(l._key) ? [j] : []));
  const tick = (key: string, on: boolean) =>
    setTicked((cur) => {
      const next = new Set(cur);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });

  // Widget views of the line form (Widget views on it, as a grid's): each line drawn as the widget.
  const [widgetViews, setWidgetViews] = useState<GridWidgetView[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    pageApi.widgetViews(def.meta.id).then((v) => live && setWidgetViews(v), () => live && setWidgetViews([]));
    return () => {
      live = false;
    };
  }, [def.meta.id]);
  // A line form has at most one: with it, the lines always show as it (no switch).
  const widgetView = widgetViews[0] ?? null;
  // Edit on a card (or opening it): the card in a modal, its input shapes typed into.
  const [editing, setEditing] = useState<string | null>(null);

  // Lookup columns: one Fill button (a menu to choose the column when there are several) picks several records at once, a line each.
  const lookups = columns.filter((c) => c.is_select && c.ref_meta_id && !formulaOf(c));
  /** The picked records go into the lines where that column is still empty, then new lines after. */
  const fillFrom = (f: MetaParam, rows: DataRow[]) => {
    const values = rows.map((r) => ({ [f.field_path]: String(r[lookupFields(f).value] ?? ''), ...filledFrom(f, r) }));
    let next = 0;
    const kept = lines.map((l) => (next < values.length && (l[f.field_path] ?? '') === '' ? ({ ...l, ...values[next++] } as Line) : l));
    const added = values.slice(next).map((v) => ({ ...blankLine(node), ...v }) as Line);
    onChange([...kept, ...added]);
  };

  // Line fields their own lines add up into: total_field -> the sub-detail.
  const subTotals = new Map(
    children.flatMap((c) => {
      const field = c.detail.json_config?.total_field;
      return typeof field === 'string' && Array.isArray(c.detail.json_config?.amount) ? [[field, c] as const] : [];
    }),
  );
  const span = columns.length + (hasAmount ? 1 : 0) + (children.length ? 1 : 0) + 2;
  // Line numbers only when the detail asks for them (json_config.row_numbers, as on a datagrid).
  const rowNumbers = detail.json_config?.row_numbers === true;

  const update = (i: number, values: Partial<Line>) => onChange(lines.map((l, j) => (j === i ? ({ ...l, ...values } as Line) : l)));
  const updateSub = (i: number, field: string, next: Line[]) =>
    onChange(lines.map((l, j) => (j === i ? { ...l, [SUBLINES]: { ...(l[SUBLINES] ?? {}), [field]: next } } : l)));
  const toggle = (key: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <section aria-label={name} className={FORM_ROW}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-primary">{name}</h3>
        <div className="flex items-center gap-4">
          {tickedAt.length > 0 && (
            <Button
              size="sm"
              color="link-destructive"
              iconLeading={Trash01}
              onPress={() => {
                onChange(lines.filter((l) => !ticked.has(l._key)));
                setTicked(new Set());
              }}
            >
              {t('Remove {n}', { n: tickedAt.length })}
            </Button>
          )}
          {lookups.length > 0 && <FillButton params={lookups} onFill={fillFrom} />}
          <Button size="sm" color="link-color" iconLeading={Plus} onPress={() => onChange([...lines, blankLine(node)])}>
            {t('Add line')}
          </Button>
        </div>
      </div>

      {widgetView ? (
        // Opening a line (double-click or Enter) goes back to the table to change it.
        <div className="rounded-xl bg-primary ring-1 ring-secondary">
          <GridWidgetRows
            view={widgetView}
            rows={lines as unknown as DataRow[]}
            params={def.params}
            rowKey="_key"
            selected={picked}
            // A click picks (ticks) that card only; with Ctrl/⌘ it's added to or taken from the ticked ones.
            onSelect={(row, add) => {
              const key = String(row._key);
              setPicked(key);
              if (add) tick(key, !ticked.has(key));
              else setTicked(new Set([key]));
            }}
            isPicked={(row) => ticked.has(String(row._key))}
            onOpen={(row) => setEditing(String(row._key))}
            // The fields are typed in on the card itself; Edit opens the same card larger.
            inputsFor={(_row, i) => lineInputs(widgetView, def.params, lines[i], (values) => update(i, values))}
            corners={(row, i) => ({
              left: <Checkbox aria-label={t('Tick line {line}', { line: i + 1 })} isSelected={ticked.has(String(row._key))} onChange={(on) => tick(String(row._key), on)} />,
              right: (
                <>
                  <IconAction
                    icon={Edit01}
                    label={t('Edit line {line}', { line: i + 1 })}
                    onPress={() => setEditing(String(row._key))}
                  />
                  <IconAction icon={Trash01} danger label={t('Remove line {line}', { line: i + 1 })} onPress={() => onChange(lines.filter((_, j) => j !== i))} />
                </>
              ),
            })}
            onMenu={() => {}}
            label={name}
            empty={<p className="px-4 py-8 text-center text-sm text-tertiary">{t('No lines yet. Add the first one.')}</p>}
          />
        </div>
      ) : (
      <div ref={viewRef} className="overflow-x-auto rounded-xl bg-primary ring-1 ring-secondary">
        <table className="lines-flat w-full min-w-[44rem] table-fixed text-sm">
          <thead className="bg-secondary text-left text-xs font-medium text-tertiary">
            <tr>
              <th className={cx('py-2 pl-3 font-medium', rowNumbers ? 'w-14' : 'w-10')}>
                <span className="flex items-center gap-2">
                  {lines.length > 0 && (
                    <Checkbox
                      aria-label={t('Tick all lines')}
                      isSelected={tickedAt.length === lines.length}
                      isIndeterminate={tickedAt.length > 0 && tickedAt.length < lines.length}
                      onChange={(on) => setTicked(on ? new Set(lines.map((l) => l._key)) : new Set())}
                    />
                  )}
                  {rowNumbers && '#'}
                </span>
              </th>
              {columns.map((c) => (
                <th
                  key={c.field_path}
                  title={t('Drag to resize, double-click to reset')}
                  style={dragged[c.field_path] ? { width: dragged[c.field_path] } : undefined}
                  className={cx('relative px-2 py-2 font-medium', lineCellWidth(c), (numeric(c) || subTotals.has(c.field_path)) && 'text-right')}
                >
                  {c.label_name || c.param_name}
                  {c.is_required && !subTotals.has(c.field_path) && <span className="text-brand-tertiary"> *</span>}
                  <ColumnResizer
                    onResize={(w) => setDragged((d) => ({ ...d, [c.field_path]: w }))}
                    onDone={(w) => saveColumnWidths(widthsKey, { ...dragged, [c.field_path]: w })}
                    onReset={() => {
                      const { [c.field_path]: _, ...rest } = dragged;
                      setDragged(rest);
                      saveColumnWidths(widthsKey, rest);
                    }}
                  />
                </th>
              ))}
              {hasAmount && <th className="w-36 px-2 py-2 text-right font-medium">{t('Amount')}</th>}
              {children.length > 0 && <th className="w-48 px-2 py-2 font-medium">{children.map((c) => c.detail.label_name || title(c.def.meta)).join(', ')}</th>}
              <th className="w-10" aria-label={t('Remove')} />
            </tr>
          </thead>
          <tbody className="divide-y divide-secondary">
            {lines.map((line, i) => {
              const at = `${prefix}${detail.field_path}.${i}.`;
              const sub = line[SUBLINES] ?? {};
              const count = children.reduce((n, c) => n + (isOneToOne(c.detail) ? 0 : (sub[c.detail.field_path]?.length ?? 0)), 0);
              // A row whose own lines have errors stays open, so they can be seen.
              const subErrors = children.some((c) => Object.keys(errors).some((k) => k.startsWith(`${at}${c.detail.field_path}`)));
              const expanded = open.has(line._key) || subErrors;
              return (
                <Fragment key={line._key}>
                  <tr className={cx('align-top', ticked.has(line._key) && 'bg-brand-primary_alt')}>
                    <td className="py-3.5 pl-3 text-tertiary tabular-nums">
                      <span className="flex items-center gap-2">
                        <Checkbox aria-label={t('Tick line {line}', { line: i + 1 })} isSelected={ticked.has(line._key)} onChange={(on) => tick(line._key, on)} />
                        {rowNumbers && i + 1}
                      </span>
                    </td>
                    {columns.map((c) => {
                      const sum = subTotals.get(c.field_path);
                      return (
                        <td key={c.field_path} className={cx('line-cell p-0', lineCellWidth(c))}>
                          {sum ? (
                            <p className="px-3 py-2 text-right font-medium text-primary tabular-nums" title={t('Adds up its {lines}', { lines: sum.detail.label_name || t('lines') })}>
                              {formatNumber((sub[sum.detail.field_path] ?? []).reduce((s, l) => s + (lineAmount(sum.detail, l) ?? 0), 0))}
                            </p>
                          ) : (
                            <LineField
                              param={c}
                              label={t('{field}, line {line}', { field: c.label_name || c.param_name, line: i + 1 })}
                              value={line[c.field_path]}
                              limits={limitsOf(c, line)}
                              error={errors[`${at}${c.field_path}`]?.[0]}
                              onChange={(v, fill) => update(i, { [c.field_path]: v, ...fill })}
                            />
                          )}
                        </td>
                      );
                    })}
                    {hasAmount && <td className="px-2 py-3.5 text-right font-medium text-primary tabular-nums">{formatNumber(lineAmount(detail, line))}</td>}
                    {children.length > 0 && (
                      <td className="px-1.5 py-1.5">
                        <Button
                          size="sm"
                          color={subErrors ? 'link-destructive' : 'link-gray'}
                          iconLeading={expanded ? ChevronDown : ChevronRight}
                          aria-expanded={expanded}
                          aria-label={expanded ? t('Hide the lines of line {line}', { line: i + 1 }) : t('Show the lines of line {line}', { line: i + 1 })}
                          isDisabled={subErrors}
                          onPress={() => toggle(line._key)}
                          className="py-2"
                        >
                          {count ? `${count} ${count === 1 ? 'line' : 'lines'}` : children.every((c) => isOneToOne(c.detail)) ? t('Open') : t('Add')}
                        </Button>
                      </td>
                    )}
                    <td className="py-2 pr-1.5">
                      <IconAction icon={Trash01} danger label={t('Remove line {line}', { line: i + 1 })} onPress={() => onChange(lines.filter((_, j) => j !== i))} />
                    </td>
                  </tr>
                  {expanded && (
                    <tr>
                      <td colSpan={span} className="bg-secondary_alt py-3 pr-3 pl-8">
                        <div className="space-y-4">
                          {children.map((c) => (
                            <DetailSection
                              key={c.detail.field_path}
                              node={c}
                              lines={sub[c.detail.field_path] ?? []}
                              errors={errors}
                              prefix={at}
                              onChange={(next) => updateSub(i, c.detail.field_path, next)}
                            />
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {!lines.length && (
              <tr>
                <td colSpan={span} className="p-0">
                  {/* Pinned to the part of the table in view, so it stays put when the columns scroll sideways. */}
                  <div className="sticky left-0 px-4 py-8 text-center text-sm text-tertiary" style={{ width: 'var(--view-width, auto)' }}>
                    <EmptyArt kind="rows" size="sm" className="mb-2" />
                    {t('No lines yet. Add the first one.')}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
          {hasTotal && lines.length > 0 && (
            <tfoot className="border-t border-secondary bg-secondary">
              <tr>
                <td colSpan={columns.length + 1} className="py-2.5 pl-3 text-sm font-semibold text-primary">
                  {t('Total')}{!hasAmount && <span className="tabular-nums">: {formatNumber(total)}</span>}
                </td>
                {hasAmount && <td className="px-2 py-2.5 text-right text-sm font-semibold text-primary tabular-nums">{formatNumber(total)}</td>}
                <td colSpan={children.length ? 2 : 1} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      )}
      {listError && <p className="mt-1.5 text-sm text-error-primary">{listError}</p>}
      {widgetView && editing && lines.some((l) => l._key === editing) && (
        <LineCardModal
          view={widgetView}
          params={def.params}
          line={lines.find((l) => l._key === editing)!}
          index={lines.findIndex((l) => l._key === editing)}
          onChange={(values) => update(lines.findIndex((l) => l._key === editing), values)}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

/** A detail in a form: its lines as a table, or a one-to-one's record as a section of fields. */
export function DetailSection(props: { node: DetailNode; lines: Line[]; errors: Record<string, string[]>; prefix?: string; onChange: (lines: Line[]) => void }) {
  if (isViewOnly(props.node.detail)) return <ViewOnlyLines node={props.node} lines={props.lines} />;
  return <LookupCriteriaScope detail={props.node.detail.field_path}>{isOneToOne(props.node.detail) ? <OneRecord {...props} /> : <DetailLines {...props} />}</LookupCriteriaScope>;
}

/** A detail with json_config.view_only: lines a form script puts there to show; never loaded or saved. */
export const isViewOnly = (detail: MetaParam) => detail.json_config?.view_only === true;

/** A view-only detail's lines as a plain table, formatted the way grids show values. */
function ViewOnlyLines({ node, lines }: { node: DetailNode; lines: Line[] }) {
  const { detail, def } = node;
  const columns = visibleParams(def.params).filter((p) => p.field_path !== detail.json_config?.foreign_key);
  const name = detail.label_name || title(def.meta);

  return (
    <section aria-label={name} className={FORM_ROW}>
      <h3 className="mb-2 text-sm font-semibold text-primary">{name}</h3>
      <div className="overflow-x-auto rounded-xl bg-primary ring-1 ring-secondary">
        <table className="w-full text-sm">
          <thead className="bg-secondary text-left text-xs font-medium text-tertiary">
            <tr>
              {columns.map((c) => (
                <th key={c.field_path} className={cx('px-3 py-2 font-medium', lineColumnWidth(c), numeric(c) && 'text-right')}>
                  {c.label_name || c.param_name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-secondary">
            {lines.map((l) => (
              <tr key={l._key}>
                {columns.map((c) => (
                  <td key={c.field_path} className={cx('px-3 py-2 text-secondary', numeric(c) && 'text-right tabular-nums')}>
                    <Cell param={c} value={l[c.field_path]} />
                  </td>
                ))}
              </tr>
            ))}
            {lines.length === 0 && (
              <tr>
                <td colSpan={columns.length || 1} className="px-3 py-4 text-center text-tertiary">
                  {t('Nothing here yet.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/**
 * A one-to-one detail: the one record pointing back at this one, as labelled fields under a
 * heading, with its own details below them. It is always the single line lines[0]. Errors
 * arrive keyed like "terms.currency" (prefix is the part above, as for lines).
 */
function OneRecord({ node, lines, errors, prefix = '', onChange }: { node: DetailNode; lines: Line[]; errors: Record<string, string[]>; prefix?: string; onChange: (lines: Line[]) => void }) {
  const { detail, def, children } = node;
  const fields = visibleParams(def.params).filter((p) => p.field_path !== detail.json_config?.foreign_key);
  const line = lines[0] ?? blankLine(node);
  const at = `${prefix}${detail.field_path}.`;
  const name = detail.label_name || title(def.meta);
  const sub = line[SUBLINES] ?? {};

  return (
    <section aria-label={name} className={cx('rounded-xl bg-secondary_alt p-4 ring-1 ring-secondary', FORM_ROW)}>
      <h3 className="text-sm font-semibold text-primary">{name}</h3>
      {def.meta.description && <p className="mt-0.5 text-sm text-tertiary">{def.meta.description}</p>}
      <div className="mt-3 grid gap-x-4 gap-y-3 sm:grid-cols-2">
        {fields.map((f) => (
          <div key={f.field_path} className={f.data_type === 'text' ? 'sm:col-span-2' : undefined}>
            <p className="mb-1.5 text-sm font-medium text-secondary">
              {f.label_name || f.param_name}
              {f.is_required && <span className="text-brand-tertiary"> *</span>}
            </p>
            <LineField
              param={f}
              label={`${f.label_name || f.param_name}, ${name}`}
              value={line[f.field_path]}
              limits={limitsOf(f, line)}
              error={errors[`${at}${f.field_path}`]?.[0]}
              onChange={(v, fill) => onChange([{ ...line, [f.field_path]: v, ...fill } as Line])}
            />
          </div>
        ))}
        {children.map((c) => (
          <DetailSection
            key={c.detail.field_path}
            node={c}
            lines={sub[c.detail.field_path] ?? []}
            errors={errors}
            prefix={at}
            onChange={(next) => onChange([{ ...line, [SUBLINES]: { ...sub, [c.detail.field_path]: next } }])}
          />
        ))}
      </div>
    </section>
  );
}

/**
 * A line's card in a modal (Edit on the card): the widget as drawn, its input shapes used.
 * Each input is its field's own control (lookup, date, number, yes/no, list, text) and changes
 * the field its setting is mapped to; a calculated field just shows. It's the one card, no switch.
 */
/**
 * A line's drawn inputs: each mapped field as its own control (LineField), writing the line.
 * Used on the line cards themselves and in their Edit window.
 */
function lineInputs(view: GridWidgetView, params: MetaParam[], line: Line, onChange: (values: Partial<Line>) => void): DrawingInputs {
  const byField = new Map(params.map((p) => [p.field_path, p]));
  return {
    value: (key) => {
      const field = view.map[key];
      const v = field ? line[field] : undefined;
      return v == null || typeof v === 'object' ? '' : String(v);
    },
    editable: (key) => {
      const p = byField.get(view.map[key] ?? '');
      return !!p && !p.is_select && !formulaOf(p) && p.data_type !== 'boolean' && !optionsOf(p);
    },
    set: (key, value) => {
      const field = view.map[key];
      if (field) onChange({ [field]: value } as Partial<Line>);
    },
    // Every kind of field gets its own control, as in the lines table (LineField).
    control: (key) => {
      const p = byField.get(view.map[key] ?? '');
      if (!p) return null;
      return (
        <LineField
          param={p}
          label={p.label_name || p.param_name}
          value={line[p.field_path] as string | boolean | undefined}
          limits={limitsOf(p, line)}
          onChange={(v, fill) => onChange({ [p.field_path]: v, ...fill } as Partial<Line>)}
        />
      );
    },
  };
}

function LineCardModal({ view, params, line, index, onChange, onClose }: { view: GridWidgetView; params: MetaParam[]; line: Line; index: number; onChange: (values: Partial<Line>) => void; onClose: () => void }) {
  const valuesOf = useWidgetValues(view, params);
  const inputs = lineInputs(view, params, line, onChange);
  // Wide enough for the card as drawn (a modal's body is about 48px narrower than the modal), so it isn't squeezed.
  const drawnWidth = useDrawingFrame(view.widget)?.width ?? 0;
  const size = drawnWidth > 720 ? 'xl' : drawnWidth > 624 ? 'lg' : 'md';
  return (
    <Modal title={t('Line {line}', { line: index + 1 })} onClose={onClose} size={size}>
      <DrawingInputsContext.Provider value={inputs}>
        <WidgetBlock widget={view.widget} config={valuesOf(line as unknown as DataRow)} />
      </DrawingInputsContext.Provider>
      <div className="modal-footer mt-6 flex justify-end border-t border-secondary">
        <Button size="sm" onPress={onClose}>
          {t('Done')}
        </Button>
      </div>
    </Modal>
  );
}

/**
 * Next to Add line: one Fill button. With one lookup column it browses that column's records at once;
 * with several it first asks which column to fill. The picked records are handed over.
 */
function FillButton({ params, onFill }: { params: MetaParam[]; onFill: (param: MetaParam, rows: DataRow[]) => void }) {
  const [browsing, setBrowsing] = useState<MetaParam | null>(null);
  const button = (onPress?: () => void) => (
    <Button size="sm" color="link-color" iconLeading={Grid01} onPress={onPress}>
      {t('Fill')}
    </Button>
  );
  return (
    <>
      {params.length === 1 ? (
        button(() => setBrowsing(params[0]))
      ) : (
        <Dropdown.Root>
          {button()}
          <Dropdown.Popover placement="bottom end" className="w-56">
            <Dropdown.Menu aria-label={t('Fill')} onAction={(key) => setBrowsing(params.find((p) => p.field_path === String(key)) ?? null)}>
              {params.map((p) => (
                <Dropdown.Item key={p.field_path} id={p.field_path} label={p.label_name || p.param_name} />
              ))}
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown.Root>
      )}
      {browsing && (
        <FillDialog
          param={browsing}
          onPick={(rows) => {
            onFill(browsing, rows);
            setBrowsing(null);
          }}
          onClose={() => setBrowsing(null)}
        />
      )}
    </>
  );
}

/** A lookup column's records with the basket. */
function FillDialog({ param, onPick, onClose }: { param: MetaParam; onPick: (rows: DataRow[]) => void; onClose: () => void }) {
  // The criteria a script set on this column's lookup apply here too.
  const criteria = useLookupCriteria(param.field_path);
  return (
    <LookupDialog
      refId={param.ref_meta_id!}
      value=""
      valueField={lookupFields(param).value}
      scope={criteria}
      onPick={(row) => onPick([row])}
      onPickMany={onPick}
      onClose={onClose}
    />
  );
}

/** A compact control for one cell. Picking a lookup record also returns the values json_config.fill copies from it. */
function LineField({
  param: f,
  label,
  value,
  error,
  limits,
  onChange,
}: {
  param: MetaParam;
  label: string;
  value: string | boolean | undefined;
  /** A date or time field's earliest and latest (render/dateLimits). */
  limits?: { min?: string; max?: string };
  error?: string;
  onChange: (value: string | boolean, fill?: Record<string, string>) => void;
}) {
  const options = optionsOf(f);
  const common = { 'aria-label': label, size: 'sm' as const, isRequired: f.is_required, isInvalid: !!error, hint: error };

  // A calculated field: shown like a line's sum, worked out from the line (see formula.ts).
  const formula = formulaOf(f);
  if (formula) {
    return (
      <p aria-label={label} className={cx('px-3 py-2 font-medium text-primary', numeric(f) && 'text-right tabular-nums')} title={t('Worked out: {formula}', { formula })}>
        {numeric(f) && value !== '' && value !== undefined ? formatNumber(Number(value)) : typeof value === 'boolean' ? (value ? t('Yes') : t('No')) : String(value ?? '')}
      </p>
    );
  }

  if (f.data_type === 'boolean') {
    return <Toggle aria-label={label} size="sm" isSelected={value === true} onChange={onChange} className="py-2" />;
  }

  if (f.is_select && f.ref_meta_id) {
    return <LookupField {...common} param={f} value={String(value ?? '')} onChange={(v, row) => onChange(v, filledFrom(f, row))} />;
  }

  if (options) {
    return <ComboField {...common} items={options} value={String(value ?? '')} onChange={onChange} />;
  }

  if (f.data_type === 'date' || f.data_type === 'datetime') {
    return <DatePicker {...common} withTime={f.data_type === 'datetime'} value={String(value ?? '')} {...limits} onChange={onChange} />;
  }

  if (f.data_type === 'time') {
    return <TimePicker {...common} value={String(value ?? '')} {...limits} onChange={onChange} />;
  }

  if (f.data_type === 'map') {
    return <LineMapField label={label} value={String(value ?? '')} error={error} isRequired={f.is_required} onChange={onChange} />;
  }

  if (f.data_type === 'decimal' && numeric(f)) {
    // Written 213,265,215.00 (components/DecimalInput); the value stays a plain number.
    return (
      <>
        <DecimalInput aria-label={label} size="sm" value={String(value ?? '')} onChange={onChange} isInvalid={!!error} inputClassName="text-right tabular-nums" />
        {error && <p className="mt-1 text-xs text-error-primary">{error}</p>}
      </>
    );
  }

  return (
    <>
      <Input
        aria-label={label}
        size="sm"
        type={numeric(f) ? 'number' : 'text'}
        value={String(value ?? '')}
        onChange={onChange}
        isInvalid={!!error}
        inputClassName={numeric(f) ? 'text-right tabular-nums' : undefined}
      />
      {error && <p className="mt-1 text-xs text-error-primary">{error}</p>}
    </>
  );
}
