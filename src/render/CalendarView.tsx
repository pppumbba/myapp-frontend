import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, FilterLines, Plus } from '@untitledui/icons';
import { ApiError } from '../lib/api';
import { showError, toast } from '../lib/notices';
import { Dialog, DialogTrigger, Popover } from 'react-aria-components';
import { GridFilters, type Filters } from './GridFilters';
import { GridSidebar, readFiltersFolded, saveFiltersFolded } from './GridSidebar';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import { cx } from '@/utils/cx';
import { dataApi, type DataRow } from '../lib/dataApi';
import { Alert } from '../components/ui';
import { Modal } from '../components/Modal';
import { Button } from '@/components/base/buttons/button';
import { FormView } from './FormView';
import { optionsOf, primaryKey, title, useLookup, useMetaDef, visibleParams, type MetaDef } from './definitions';
import { ColumnValue } from './Cell';
import type { MetaParam } from '../lib/metaApi';
import { addDays, directColor, parseLocal as parse, swatchFor, ymd, type Swatch } from './palette';
import { CalendarTimeGrid, weekStart, type CalGroup } from './CalendarTimeGrid';
import { SlidingButtonGroup } from '@/components/base/button-group/sliding-button-group';
import { t } from '@/i18n';
import { LogoLoader } from '../components/LogoLoader';

type View = 'month' | 'week' | 'day';
const VIEWS: View[] = ['month', 'week', 'day'];
const viewKey = (id: number) => `calendar-view:${id}`;
/** The view last used on this calendar, else json_config.default_view, else month. */
function startView(id: number, fallback: unknown): View {
  const kept = localStorage.getItem(viewKey(id));
  return VIEWS.find((v) => v === kept) ?? VIEWS.find((v) => v === fallback) ?? 'month';
}

const MAX_CHIPS = 3;

const time = (d: Date) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export interface CalEvent {
  key: string;
  title: string;
  start: Date;
  end: Date | null;
  swatch: Swatch;
  row: DataRow;
}

/** A timed event shows its start time; one starting at midnight counts as all day. */
const label = (e: CalEvent, day: Date) =>
  ymd(e.start) === ymd(day) && (e.start.getHours() || e.start.getMinutes()) ? `${time(e.start)} ${e.title}` : e.title;

/**
 * A calendar meta as a month view. json_config names the start_field, end_field, title_field
 * and color_field (with colors: value -> palette name). The meta's ref_meta is the form used
 * to add and edit events; without one the calendar is read-only.
 */
/** scope: exact values every record has and new ones get; initialFilters: what the filters start at. */
export function CalendarView({ def, scope, initialFilters }: { def: MetaDef; scope?: Filters; initialFilters?: Filters }) {
  const { meta, params } = def;
  const config = meta.json_config ?? {};
  const field = (name: string, fallback?: string) => (typeof config[name] === 'string' ? (config[name] as string) : fallback);
  const startField = field('start_field', params.find((p) => p.data_type === 'datetime' || p.data_type === 'date')?.field_path);
  const endField = field('end_field');
  const titleField = field('title_field', params.find((p) => p.is_show && !p.is_primary && p.data_type === 'string')?.field_path);
  const colorField = field('color_field');
  const colors = config.colors;
  const key = primaryKey(params);
  const formId = meta.ref_meta_id;
  // json_config.item_label names one entry, e.g. "class".
  const item = field('item_label', t('event'))!;

  const today = useMemo(() => new Date(new Date().setHours(0, 0, 0, 0)), []);
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selected, setSelected] = useState(today);
  const [view, setView] = useState<View>(() => startView(meta.id, config.default_view));
  const changeView = (next: View) => {
    setView(next);
    localStorage.setItem(viewKey(meta.id), next);
  };
  // Where a record added from the week or day view starts (a pressed slot).
  const [addAt, setAddAt] = useState<Date | null>(null);
  // And whose row it was pressed in (e.g. a stylist), filled in on the new record.
  const [addGroup, setAddGroup] = useState<string | undefined>(undefined);
  const [rows, setRows] = useState<DataRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  // undefined: closed, null: adding, otherwise the id being edited.
  const [editing, setEditing] = useState<string | null | undefined>(undefined);
  // The days whose records are open in a modal, every column shown: one day, or a dragged range.
  const [dayOpen, setDayOpen] = useState<{ from: Date; to: Date } | null>(null);
  // A drag across days: where it started and the day under the pointer now.
  const [drag, setDrag] = useState<{ anchor: Date; over: Date } | null>(null);
  // A chip being moved to another day: the event, the day it was picked up from, the day under
  // the pointer, and where the pointer is (its copy follows it).
  const [moving, setMoving] = useState<{ event: CalEvent; from: Date; over: Date | null; x: number; y: number } | null>(null);
  // A pill being stretched by its right edge: the day its end is being moved to.
  const [resizing, setResizing] = useState<{ event: CalEvent; to: Date } | null>(null);
  // Resizing saves the end field when the form has it, or else json_config.duration_field (minutes;
  // e.g. an end the database works out from the length).
  const formDef = useMetaDef(formId).def;
  const durationField = field('duration_field');
  const formHas = (f?: string) => !!f && !!formDef?.params.some((p) => p.field_path === f);
  const resizeBy = formHas(endField) ? 'end' : formHas(durationField) ? 'duration' : null;
  const columns = useMemo(() => visibleParams(params), [params]);
  // json_config.group_field (e.g. stylist): the day view has a row per value, taken from the
  // field's lookup or options (so free ones show too), then any others the records have, then
  // one for records without. Dropping a bar in another row changes that field.
  const groupField = field('group_field');
  const groupParam = params.find((p) => p.field_path === groupField);
  const groupChoices = useLookup(groupParam);
  // Filters: the params marked is_criteria, picked the way the form picks them.
  const filterParams = useMemo(() => params.filter((p) => p.is_criteria && p.data_type !== 'detail' && p.data_type !== 'subgrid'), [params]);
  const [filters, setFilters] = useState<Filters>(() => initialFilters ?? {});
  // Where the filters sit, as on a grid (json_config.filter_layout): "dropdown" (the default) opens
  // them from the Filters button, "panel" keeps them above the month, "sidebar" beside it with how
  // many records have each value. Too narrow for a sidebar (a phone), it works as a dropdown.
  const filterLayout = config.filter_layout;
  const roomy = useBreakpoint('lg');
  const sidebarLayout = filterLayout === 'sidebar' && filterParams.length > 0 && roomy;
  const dropdown = filterLayout === 'sidebar' ? !roomy : filterLayout !== 'panel';
  const [folded, setFolded] = useState(() => readFiltersFolded(meta.id));
  const sidebar = sidebarLayout && !folded;
  const [showFilters, setShowFilters] = useState(() => !!initialFilters && !dropdown);
  const applied = Object.keys(filters).length;
  const filterKey = JSON.stringify([filters, scope]);

  // Month: six Monday-first weeks covering it; week: Monday to Sunday around the picked day; day: that day.
  const days = useMemo(() => {
    if (view === 'day') return [selected];
    if (view === 'week') return Array.from({ length: 7 }, (_, i) => addDays(weekStart(selected), i));
    return Array.from({ length: 42 }, (_, i) => addDays(weekStart(month), i));
  }, [view, month, selected]);
  const lastDay = days[days.length - 1];

  useEffect(() => {
    if (!startField) return;
    let live = true;
    dataApi
      .list(meta.id, { from: ymd(days[0]), to: ymd(addDays(lastDay, 1)), per_page: 100, sort: startField, dir: 'asc', filter: filters, scope })
      .then(
        (r) => {
          if (!live) return;
          setRows(r.data);
          setError(null);
        },
        (err) => live && setError(err instanceof ApiError ? err.message : t('Events could not be loaded.')),
      );
    return () => {
      live = false;
    };
  }, [meta.id, startField, days, reload, filterKey]);

  // Each event is filed under every day it covers.
  const byDay = useMemo(() => {
    const map = new Map<string, CalEvent[]>();
    for (const row of rows ?? []) {
      const start = parse(row[startField!]);
      if (!start) continue;
      const end = endField ? parse(row[endField]) : null;
      const event: CalEvent = {
        key: String(row[key]),
        title: String(row[titleField!] ?? t('Untitled')),
        start,
        end,
        swatch: swatchFor(colors, colorField ? row[colorField] : null),
        row,
      };
      const last = end && end > start ? end : start;
      for (let d = new Date(start.getFullYear(), start.getMonth(), start.getDate()); d <= last; d = addDays(d, 1)) {
        const list = map.get(ymd(d)) ?? [];
        list.push(event);
        map.set(ymd(d), list);
      }
    }
    return map;
  }, [rows, startField, endField, titleField, colorField, colors, key]);

  // The colour key: each value json_config.colors gives a colour, named as the field's options name it.
  // When the field holds colours itself (a CASE … END AS color in the query), each colour on screen
  // is named by the values of json_config.legend_field it goes with (e.g. the status).
  const legendField = field('legend_field');
  const legend = useMemo(() => {
    if (!colorField) return [];
    const map = colors && typeof colors === 'object' ? (colors as Record<string, unknown>) : {};
    const namesOf = (path: string) => {
      const param = params.find((p) => p.field_path === path);
      const named = new Map((param ? (optionsOf(param) ?? []) : []).map((o) => [o.id, o.label]));
      return (value: string) => valueLabel(named.get(value) ?? value);
    };
    const colorName = namesOf(colorField);
    const entries = Object.keys(map).map((value) => ({ value, label: colorName(value), swatch: swatchFor(map, value) }));
    if (legendField) {
      const legendName = namesOf(legendField);
      const byColor = new Map<string, Set<string>>();
      for (const row of rows ?? []) {
        const value = row[colorField];
        const color = String(value ?? '') in map ? null : directColor(value);
        if (!color) continue;
        const names = byColor.get(color) ?? new Set<string>();
        const name = row[legendField];
        if (name !== null && name !== undefined && name !== '') names.add(legendName(String(name)));
        byColor.set(color, names);
      }
      for (const [color, names] of byColor) entries.push({ value: color, label: [...names].join(', ') || color, swatch: swatchFor(null, color) });
    }
    return entries;
  }, [colorField, colors, params, legendField, rows]);

  const groups = useMemo<CalGroup[] | undefined>(() => {
    if (!groupField) return undefined;
    const list: CalGroup[] =
      groupChoices?.map((o) => ({ value: o.value, label: o.label })) ??
      (groupParam && optionsOf(groupParam)?.map((o) => ({ value: o.id, label: o.label }))) ??
      [];
    const known = new Set(list.map((g) => g.value));
    for (const r of rows ?? []) {
      const v = String(r[groupField] ?? '');
      if (v && !known.has(v)) {
        known.add(v);
        list.push({ value: v, label: v });
      }
    }
    const name = (groupParam?.label_name || groupField).toLowerCase();
    return [...list, { value: '', label: t('No {name}', { name }) }];
  }, [groupField, groupParam, groupChoices, rows]);

  if (!startField) return <Alert>{t('"{name}" doesn\'t say which field holds the event date. Set start_field in its config.', { name: meta.name })}</Alert>;

  const shift = (n: number) => {
    if (view === 'month') return setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));
    const next = addDays(selected, n * (view === 'week' ? 7 : 1));
    setSelected(next);
    setMonth(new Date(next.getFullYear(), next.getMonth(), 1));
  };
  const heading =
    view === 'month'
      ? month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
      : view === 'day'
        ? selected.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
        : `${rangeTitle(days[0], lastDay)}, ${lastDay.getFullYear()}`;
  const step = { month: [t('Previous month'), t('Next month')], week: [t('Previous week'), t('Next week')], day: [t('Previous day'), t('Next day')] }[view];
  const goToday = () => {
    setMonth(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelected(today);
  };
  const agenda = byDay.get(ymd(selected)) ?? [];
  /** Opens the form for a new record on the picked day (9 am), not at a slot pressed before. */
  const addNew = () => {
    setAddAt(null);
    setAddGroup(undefined);
    setEditing(null);
  };
  const pick = (from: Date, to: Date = from) => {
    const [a, b] = from <= to ? [from, to] : [to, from];
    setSelected(a);
    setDayOpen({ from: a, to: b });
  };
  // Each record once, in start order, however many of the days it covers.
  const dayRows = dayOpen ? eventsBetween(byDay, dayOpen.from, dayOpen.to) : [];
  const shown = drag ? ordered(drag.anchor, drag.over) : dayOpen ? [dayOpen.from, dayOpen.to] : [selected, selected];
  // A drag: the pointer may be over any cell (a touch keeps sending to the first one), so the
  // day comes from what is under it. Letting go opens the days; a scroll (pointercancel) drops it.
  const startDrag = (ev: React.PointerEvent, anchor: Date) => {
    if (ev.button !== 0) return;
    setDrag({ anchor, over: anchor });
    let last = anchor;
    const dayAt = (e: PointerEvent) => {
      const at = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-day]')?.dataset.day;
      return at ? parse(at) : null;
    };
    const move = (e: PointerEvent) => {
      const day = dayAt(e);
      if (!day || ymd(day) === ymd(last)) return;
      last = day;
      setDrag({ anchor, over: day });
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
    const up = (e: PointerEvent) => {
      stop();
      setDrag(null);
      pick(anchor, dayAt(e) ?? last);
    };
    const cancel = () => {
      stop();
      setDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  };

  /** The day cell under a pointer, if any. */
  const dayUnder = (x: number, y: number) => {
    const at = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-day]')?.dataset.day;
    return at ? parse(at) : null;
  };

  // A chip: a press opens its record; moved a few pixels it is dragged, and dropped on another
  // day the record moves there by whole days, keeping its times. A touch scroll cancels.
  const pressChip = (ev: React.PointerEvent, event: CalEvent, from: Date) => {
    ev.stopPropagation();
    if (ev.button !== 0 || !formId) return;
    const x0 = ev.clientX;
    const y0 = ev.clientY;
    let dragging = false;
    const move = (e: PointerEvent) => {
      if (!dragging && Math.hypot(e.clientX - x0, e.clientY - y0) < 5) return;
      dragging = true;
      setMoving({ event, from, over: dayUnder(e.clientX, e.clientY), x: e.clientX, y: e.clientY });
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      setMoving(null);
    };
    const up = (e: PointerEvent) => {
      stop();
      if (!dragging) return setEditing(event.key);
      const to = dayUnder(e.clientX, e.clientY);
      if (to && ymd(to) !== ymd(from)) void moveEvent(event, Math.round((to.getTime() - from.getTime()) / 86400000));
    };
    const cancel = () => stop();
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  };

  /** Moves a record by whole days: shown at once, saved through the form, then read back. */
  const moveEvent = async (event: CalEvent, days: number) => {
    const values: DataRow = { [startField]: shiftValue(event.row[startField], days) };
    if (endField && event.row[endField]) values[endField] = shiftValue(event.row[endField], days);
    await save(event, values);
  };

  /** Saves new times for a record: shown at once (shown adds what to show besides), through the form, then read back. */
  const save = async (event: CalEvent, values: DataRow, shown: DataRow = {}) => {
    setRows((rs) => rs?.map((r) => (String(r[key]) === event.key ? { ...r, ...values, ...shown } : r)) ?? rs);
    try {
      await dataApi.update(formId!, event.key, values, { notify: false });
      toast(t('Saved'));
    } catch (err) {
      refused(err); // the reload puts it back where it was
    }
    setReload((n) => n + 1);
  };

  /** Moves a record to start at another time (week or day view), its end moving along. */
  const moveTo = (event: CalEvent, start: Date, group?: string) => {
    const delta = start.getTime() - event.start.getTime();
    const values: DataRow = { [startField]: stamp(start, event.row[startField]) };
    if (endField && event.end) values[endField] = stamp(new Date(event.end.getTime() + delta), event.row[endField]);
    if (group !== undefined && groupField) values[groupField] = group || null;
    void save(event, values);
  };

  /** Ends a record at another time: the end field when the form has one, else the length in minutes. */
  const endAt = (event: CalEvent, end: Date) => {
    const endValue = stamp(end, endField ? event.row[endField] : null);
    const minutes = Math.round((end.getTime() - event.start.getTime()) / 60000);
    const values: DataRow = resizeBy === 'end' ? { [endField!]: endValue } : { [durationField!]: minutes };
    void save(event, values, endField ? { [endField]: endValue } : {});
  };
  // The right edge of a pill: drag it to another day to end there (at the same time of day).
  const pressEdge = (ev: React.PointerEvent, event: CalEvent) => {
    ev.stopPropagation();
    if (ev.button !== 0) return;
    const startDay = new Date(event.start.getFullYear(), event.start.getMonth(), event.start.getDate());
    const endDay = (d: Date) => (d < startDay ? startDay : d);
    let last: Date | null = null;
    const move = (e: PointerEvent) => {
      const day = dayUnder(e.clientX, e.clientY);
      if (!day || (last && ymd(day) === ymd(last))) return;
      last = day;
      setResizing({ event, to: endDay(day) });
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      setResizing(null);
    };
    const up = (e: PointerEvent) => {
      stop();
      const day = dayUnder(e.clientX, e.clientY) ?? last;
      if (day) resizeEvent(event, endDay(day));
    };
    const cancel = () => stop();
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  };

  /** Ends a record on another day, keeping its end time (or, without one, an hour after the start time). */
  const resizeEvent = (event: CalEvent, to: Date) => {
    const was = event.end ?? new Date(event.start.getTime() + 3600000);
    const end = new Date(to.getFullYear(), to.getMonth(), to.getDate(), was.getHours(), was.getMinutes());
    if (end <= event.start || (event.end && end.getTime() === event.end.getTime())) return;
    endAt(event, end);
  };
  const weekdays = days.slice(0, 7).map((d) => d.toLocaleDateString(undefined, { weekday: 'short' }));

  return (
    <>
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}

      <div className={sidebar ? 'flex flex-col gap-4 lg:flex-row' : undefined}>
      {sidebar && (
        // Stretched to the calendar's height; the filters scroll inside it when longer.
        <div className="shrink-0 lg:relative lg:w-64">
          <GridSidebar metaId={meta.id} params={filterParams} filters={filters} onChange={setFilters} search="" scope={scope} />
        </div>
      )}
      <div className={cx('rounded-xl bg-primary tabular-nums shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]', sidebar && 'min-w-0 flex-1')}>
        <div className="flex flex-col gap-4 border-b border-secondary px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-primary">{heading}</h2>
            <p className="mt-0.5 truncate text-sm text-tertiary">
              {title(meta)}
              {meta.description ? ` · ${meta.description}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SlidingButtonGroup
              aria-label={t('View')}
              value={view}
              options={[
                { id: 'month', label: t('Month') },
                { id: 'week', label: t('Week') },
                { id: 'day', label: t('Day') },
              ]}
              onChange={changeView}
            />
            <Button size="sm" color="secondary" iconLeading={ChevronLeft} aria-label={step[0]} onPress={() => shift(-1)} />
            <Button size="sm" color="secondary" onPress={goToday}>
              {t('Today')}
            </Button>
            <Button size="sm" color="secondary" iconLeading={ChevronRight} aria-label={step[1]} onPress={() => shift(1)} />
            {filterParams.length > 0 &&
              (sidebarLayout ? (
                <Button
                  size="sm"
                  color={!folded || applied ? 'primary' : 'secondary'}
                  iconLeading={FilterLines}
                  aria-expanded={!folded}
                  onPress={() => {
                    setFolded(!folded);
                    saveFiltersFolded(meta.id, !folded);
                  }}
                >
                  {applied ? t('Filters ({count})', { count: applied }) : t('Filters')}
                </Button>
              ) : dropdown ? (
                <DialogTrigger isOpen={showFilters} onOpenChange={setShowFilters}>
                  <Button size="sm" color={showFilters || applied ? 'primary' : 'secondary'} iconLeading={FilterLines}>
                    {applied ? t('Filters ({count})', { count: applied }) : t('Filters')}
                  </Button>
                  <Popover
                    placement="bottom end"
                    offset={6}
                    className={({ isEntering, isExiting }) =>
                      cx(
                        'max-h-[min(36rem,calc(100vh-4rem))] overflow-y-auto rounded-xl bg-primary tabular-nums shadow-lg dark:shadow-[0_8px_24px_-6px_rgb(255_255_255/0.09)] outline-hidden will-change-transform',
                        filterParams.length > 1 ? 'w-[36rem] max-w-[calc(100vw-2rem)]' : 'w-80',
                        isEntering && 'duration-150 ease-out animate-in fade-in placement-bottom:slide-in-from-top-0.5',
                        isExiting && 'duration-100 ease-in animate-out fade-out',
                      )
                    }
                  >
                    <Dialog aria-label={t('Filters')} className="outline-hidden">
                      <GridFilters
                        dropdown
                        params={filterParams}
                        applied={filters}
                        onApply={(next) => {
                          setFilters(next);
                          setShowFilters(false);
                        }}
                      />
                    </Dialog>
                  </Popover>
                </DialogTrigger>
              ) : (
                <Button size="sm" color={showFilters || applied ? 'primary' : 'secondary'} iconLeading={FilterLines} aria-expanded={showFilters} onPress={() => setShowFilters((s) => !s)}>
                  {applied ? t('Filters ({count})', { count: applied }) : t('Filters')}
                </Button>
              ))}
            {formId && (
              <Button
                size="sm"
                iconLeading={Plus}
                onPress={() => {
                  setAddAt(null);
                  setAddGroup(undefined);
                  setEditing(null);
                }}
                className="ml-auto sm:ml-2"
              >
                {t('Add {item}', { item })}
              </Button>
            )}
          </div>
        </div>
        {legend.length > 0 && (
          // What each colour means, from the calendar's Colour by setting.
          <ul aria-label={t('Colours')} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-secondary px-4 py-2 sm:px-5">
            {legend.map((l) => (
              <li key={l.value} className="flex items-center gap-1.5 text-xs text-tertiary">
                <span style={l.swatch.style} className={cx('size-2 shrink-0 rounded-full', l.swatch.dot)} aria-hidden="true" />
                {l.label}
              </li>
            ))}
          </ul>
        )}

        {showFilters && !sidebar && !dropdown && <GridFilters params={filterParams} applied={filters} onApply={setFilters} />}

        {view === 'month' ? (
          <>
        <div className="grid grid-cols-7 border-b border-secondary text-center text-xs font-medium text-tertiary">
          {weekdays.map((w) => (
            <div key={w} className="py-2">
              {w}
            </div>
          ))}
        </div>

        <div className={`grid grid-cols-7 select-none ${rows ? '' : 'animate-pulse motion-reduce:animate-none'}`}>
          {days.map((day, i) => {
            const events = byDay.get(ymd(day)) ?? [];
            const inMonth = day.getMonth() === month.getMonth();
            const isToday = ymd(day) === ymd(today);
            const isSelected = !moving && day >= shown[0] && day <= shown[1];
            const isDropTarget =
              (!!moving?.over && ymd(moving.over) === ymd(day) && ymd(moving.from) !== ymd(day)) ||
              (!!resizing && ymd(day) >= ymd(resizing.event.start) && ymd(day) <= ymd(resizing.to));
            return (
              // Press a cell and drag across others to pick days; letting go opens their records.
              <div
                key={ymd(day)}
                data-day={ymd(day)}
                onPointerDown={(ev) => startDrag(ev, day)}
                className={`min-h-14 cursor-pointer border-secondary p-1 transition-colors duration-100 hover:bg-primary_hover sm:min-h-24 sm:p-1.5 ${isDropTarget ? 'relative z-10 ring-2 ring-brand ring-inset' : ''} ${i % 7 ? 'border-l' : ''} ${i >= 7 ? 'border-t' : ''} ${
                  isSelected ? 'bg-brand-primary_alt' : inMonth ? '' : 'bg-secondary_alt'
                }`}
              >
                {/* The keyboard way in: a pointer is handled by the cell (onClick only fires for keys here). */}
                <button
                  type="button"
                  onClick={(ev) => ev.detail === 0 && pick(day)}
                  aria-label={day.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
                  aria-pressed={isSelected}
                  className={`flex size-7 items-center justify-center rounded-full text-sm tabular-nums outline-focus-ring focus-visible:outline-2 ${
                    isToday ? 'bg-brand-solid font-semibold text-white' : inMonth ? 'text-secondary hover:bg-primary_hover' : 'text-quaternary hover:bg-primary_hover'
                  }`}
                >
                  {day.getDate()}
                </button>

                {/* Phones get dots; wider screens get chips. */}
                <div className="mt-1 flex flex-wrap gap-0.5 sm:hidden">
                  {events.slice(0, 4).map((e) => (
                    <span style={e.swatch.style} key={e.key} className={`size-1.5 rounded-full ${e.swatch.dot}`} aria-hidden="true" />
                  ))}
                </div>
                <ul className="mt-1 hidden space-y-0.5 sm:block">
                  {events.slice(0, MAX_CHIPS).map((e) => (
                    <li key={e.key}>
                      <button style={e.swatch.style}
                        type="button"
                        disabled={!formId}
                        onPointerDown={(ev) => pressChip(ev, e, day)}
                        // The keyboard way in; a pointer press is handled above.
                        onClick={(ev) => ev.detail === 0 && setEditing(e.key)}
                        title={e.title}
                        className={`group/chip relative block w-full touch-pan-y truncate rounded-md ${resizeBy ? 'pr-2.5' : ''} ${formId ? 'cursor-grab active:cursor-grabbing' : ''} ${moving?.event.key === e.key ? 'opacity-40' : ''} px-1.5 py-0.5 text-left text-xs font-medium ring-1 ring-inset outline-focus-ring focus-visible:outline-2 ${e.swatch.chip}`}
                      >
                        {label(e, day)}
                        {resizeBy && (
                          <span
                            aria-hidden="true"
                            title={t('Drag to change the end date')}
                            onPointerDown={(ev) => pressEdge(ev, e)}
                            className="absolute inset-y-0 right-0 w-2 cursor-ew-resize rounded-r-md opacity-0 transition-opacity duration-100 group-hover/chip:opacity-100 hover:bg-current/20"
                          />
                        )}
                      </button>
                    </li>
                  ))}
                  {events.length > MAX_CHIPS && (
                    <li>
                      <button
                        type="button"
                        onPointerDown={(ev) => ev.stopPropagation()}
                        onClick={() => pick(day)}
                        className="px-1.5 text-xs font-medium text-tertiary hover:text-secondary">
                        {t('+{count} more', { count: events.length - MAX_CHIPS })}
                      </button>
                    </li>
                  )}
                </ul>
              </div>
            );
          })}
        </div>

        <section aria-label={t('Selected day')} className="border-t border-secondary px-4 py-4 sm:px-5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-md font-semibold text-primary">
              {selected.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
            </h3>
            {formId && (
              <Button size="sm" color="link-color" iconLeading={Plus} onPress={addNew}>
                {t('Add on this day')}
              </Button>
            )}
          </div>
          {agenda.length ? (
            <ul className="mt-3 divide-y divide-secondary">
              {agenda.map((e) => (
                <li key={e.key}>
                  <button
                    type="button"
                    disabled={!formId}
                    onClick={() => setEditing(e.key)}
                    className="flex w-full items-center gap-3 rounded-md py-2.5 text-left outline-focus-ring enabled:hover:bg-primary_hover focus-visible:outline-2"
                  >
                    <span style={e.swatch.style} className={`size-2.5 shrink-0 rounded-full ${e.swatch.dot}`} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-primary">{e.title}</span>
                    <span className="shrink-0 text-sm text-tertiary tabular-nums">{span(e)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            rows ? <p className="mt-2 text-sm text-tertiary">{t('Nothing planned.')}</p> : <LogoLoader size={24} className="mt-3" />
          )}
        </section>
          </>
        ) : (
          <CalendarTimeGrid
            days={days}
            byDay={byDay}
            today={today}
            editable={!!formId}
            resizable={!!resizeBy}
            onOpen={setEditing}
            onAdd={(start, group) => {
              setSelected(new Date(start.getFullYear(), start.getMonth(), start.getDate()));
              setAddAt(start);
              setAddGroup(group || undefined);
              setEditing(null);
            }}
            onPickDay={(day) => {
              setSelected(day);
              changeView('day');
            }}
            onMove={moveTo}
            onResize={endAt}
            groups={view === 'day' ? groups : undefined}
            dayStart={typeof config.day_start === 'number' ? config.day_start : undefined}
            dayEnd={typeof config.day_end === 'number' ? config.day_end : undefined}
            groupOf={groupField ? (e) => String(e.row[groupField] ?? '') : undefined}
          />
        )}
      </div>
      </div>

      {moving && (
        <div
          aria-hidden="true"
          style={{ ...moving.event.swatch.style, left: moving.x + 8, top: moving.y + 8 }}
          className={`pointer-events-none fixed z-50 max-w-48 truncate rounded-md px-1.5 py-0.5 text-xs font-medium shadow-lg ring-1 ring-inset ${moving.event.swatch.chip}`}
        >
          {moving.event.title}
        </div>
      )}

      {dayOpen && (
        <Modal
          title={rangeTitle(dayOpen.from, dayOpen.to)}
          description={dayRows.length ? t('{n} records', { n: dayRows.length }) : undefined}
          onClose={() => setDayOpen(null)}
          size="xl"
        >
          <DayRecords
            columns={columns}
            events={dayRows}
            loading={!rows}
            onOpen={
              formId
                ? (id) => {
                    setDayOpen(null);
                    setEditing(id);
                  }
                : undefined
            }
          />
          {formId && (
            <div className="mt-4 flex justify-end">
              <Button
                size="sm"
                iconLeading={Plus}
                onPress={() => {
                  setDayOpen(null);
                  addNew();
                }}
              >
                {ymd(dayOpen.from) === ymd(dayOpen.to) ? t('Add on this day') : t('Add on {date}', { date: dayOpen.from.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) })}
              </Button>
            </div>
          )}
        </Modal>
      )}

      {editing !== undefined && formId && (
        <Modal title={editing ? t('Edit {item}', { item }) : t('New {item}', { item })} onClose={() => setEditing(undefined)} size="lg">
          <FormView
            metaId={formId}
            recordId={editing}
            fixed={scope}
            defaults={
              editing
                ? undefined
                : addAt
                  ? {
                      [startField]: inputStamp(addAt),
                      ...(endField ? { [endField]: inputStamp(new Date(addAt.getTime() + 3600000)) } : {}),
                      ...(groupField && addGroup ? { [groupField]: addGroup } : {}),
                    }
                  : { [startField]: `${ymd(selected)}T09:00`, ...(endField ? { [endField]: `${ymd(selected)}T10:00` } : {}) }
            }
            embedded
            onCancel={() => setEditing(undefined)}
            onSaved={() => {
              setEditing(undefined);
              setReload((n) => n + 1);
            }}
          />
        </Modal>
      )}
    </>
  );
}

/** "9:30 AM – 10:30 AM", "Oct 24 – Oct 26" or "All day". */
function span(e: CalEvent): string {
  const short = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const timed = !!(e.start.getHours() || e.start.getMinutes());
  if (e.end && ymd(e.end) !== ymd(e.start)) return `${short(e.start)} – ${short(e.end)}`;
  if (!timed) return t('All day');
  return e.end ? `${time(e.start)} – ${time(e.end)}` : time(e.start);
}

const numeric = (p: MetaParam) => (p.data_type === 'integer' || p.data_type === 'decimal') && !p.is_select && !Array.isArray(p.json_config?.options);

/** A day's records as a table of every shown column; a row opens the record when there is a form. */
function DayRecords({ columns, events, loading, onOpen }: { columns: MetaParam[]; events: CalEvent[]; loading: boolean; onOpen?: (id: string) => void }) {
  if (!events.length) return <p className="text-sm text-tertiary">{loading ? t('Loading…') : t('Nothing planned.')}</p>;
  return (
    <div className="overflow-x-auto rounded-xl bg-primary tabular-nums ring-1 ring-secondary">
      <table className="w-full text-sm">
        <thead className="bg-secondary text-left text-xs font-medium text-tertiary">
          <tr>
            {columns.map((c) => (
              <th key={c.field_path} className={cx('whitespace-nowrap px-3 py-2 font-medium', numeric(c) && 'text-right')}>
                {c.label_name || c.param_name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-secondary">
          {events.map((e) => (
            <tr
              key={e.key}
              tabIndex={onOpen ? 0 : undefined}
              onClick={onOpen ? () => onOpen(e.key) : undefined}
              onKeyDown={onOpen ? (ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), onOpen(e.key)) : undefined}
              className={cx(onOpen && 'cursor-pointer outline-focus-ring hover:bg-primary_hover focus-visible:outline-2 focus-visible:-outline-offset-2')}
            >
              {columns.map((c, i) => (
                <td key={c.field_path} className={cx('px-3 py-2 text-secondary', numeric(c) && 'text-right tabular-nums')}>
                  <span className={cx('flex items-center gap-2', numeric(c) && 'justify-end')}>
                    {i === 0 && <span style={e.swatch.style} className={`size-2 shrink-0 rounded-full ${e.swatch.dot}`} aria-hidden="true" />}
                    <ColumnValue param={c} value={e.row[c.field_path]} />
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const ordered = (a: Date, b: Date): [Date, Date] => (a <= b ? [a, b] : [b, a]);

/** Every record on the days from..to, each once, by start. */
function eventsBetween(byDay: Map<string, CalEvent[]>, from: Date, to: Date): CalEvent[] {
  const seen = new Map<string, CalEvent>();
  for (let d = from; d <= to; d = addDays(d, 1)) for (const e of byDay.get(ymd(d)) ?? []) if (!seen.has(e.key)) seen.set(e.key, e);
  return [...seen.values()].sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** "Monday, November 30", or "Nov 30 – Dec 3" for a range. */
function rangeTitle(from: Date, to: Date): string {
  if (ymd(from) === ymd(to)) return from.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const short = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${short(from)} – ${short(to)}`;
}

/** A date or date-time value moved by whole days, in the same shape ("2026-12-08" or "2026-12-08 16:00:00"). */
function shiftValue(value: unknown, days: number): string {
  const text = String(value ?? '');
  const date = parse(text);
  if (!date) return text;
  const moved = addDays(date, days);
  return text.length <= 10 ? ymd(moved) : `${ymd(moved)} ${text.slice(11, 19).padEnd(8, ':00').slice(0, 8)}`;
}

/** A stored value as people read it: no_show → No show. */
const valueLabel = (v: string) => t(v.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()));

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * A drag or resize that was not saved, told as a notification with the server's answer (a
 * refused field's first error, or the message). An ended session still asks to sign in again.
 */
function refused(err: unknown) {
  if (err instanceof ApiError && err.status === 401) {
    showError(t('Your session has ended. Sign in again to carry on.'), { title: 'Signed out', session: true });
    return;
  }
  const field = err instanceof ApiError && err.errors ? Object.values(err.errors).flat()[0] : undefined;
  const message = field ? String(field) : err instanceof Error && err.message ? err.message : t('Not saved');
  toast(t('Not saved: {reason}', { reason: message }), 'error');
}

/** A date-time as the form's inputs take it: "2026-12-08T16:00". */
const inputStamp = (d: Date) => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** A date-time in the shape of the value it replaces: "2026-12-08" for a date, else "2026-12-08 16:00:00". */
function stamp(d: Date, like: unknown): string {
  return String(like ?? '').length === 10 ? ymd(d) : `${ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
}
