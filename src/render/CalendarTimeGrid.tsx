import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cx } from '@/utils/cx';
import { addDays, ymd } from './palette';
import type { CalEvent } from './CalendarView';
import { t } from '@/i18n';

/** The week view's hour height grows to fill the window, between these. */
const HOUR_MIN = 28;
const HOUR_MAX = 72;
/** The hours shown unless json_config.day_start / day_end say otherwise (records outside widen them). */
const DAY_START = 7;
const DAY_END = 21;
/** Height of one row of bars in the day view. */
const LANE = 44;
/** Bars grow with their row up to this height. */
const LANE_MAX = 72;
/** The least height of a day view row with nothing in it. */
const EMPTY_ROW = 32;
/** Width of the row names (e.g. stylists) in the day view. */
const LABEL_WIDTH = 144;
/** Moves and resizes snap to this many minutes. */
const SNAP = 15;
const MIN_LENGTH = 15;

const clock = (d: Date) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const at = (day: Date, minutes: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes);
const snap = (minutes: number) => Math.round(minutes / SNAP) * SNAP;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Untimed (starts at midnight) or running past its day: shown in the strip above the hours. */
export const isAllDay = (e: CalEvent) => !minutesOf(e.start) || (!!e.end && ymd(e.end) !== ymd(e.start));
/** Where a timed event ends: its end, or an hour after it starts. */
const endOf = (e: CalEvent) => (e.end && e.end > e.start ? e.end : new Date(e.start.getTime() + 3600000));

interface Placed {
  event: CalEvent;
  /** Minutes of the day it starts and ends (at least MIN_LENGTH apart; past midnight is 1440). */
  from: number;
  to: number;
  col: number;
  cols: number;
}

/** A day's timed events side by side where they overlap: each cluster shares its width evenly. */
function place(events: CalEvent[]): Placed[] {
  const sorted = [...events].sort((a, b) => a.start.getTime() - b.start.getTime() || endOf(b).getTime() - endOf(a).getTime());
  const out: Placed[] = [];
  let cluster: Placed[] = [];
  let colEnds: number[] = [];
  let clusterEnd = 0;
  const close = () => {
    cluster.forEach((p) => (p.cols = colEnds.length));
    cluster = [];
    colEnds = [];
  };
  for (const event of sorted) {
    const start = minutesOf(event.start);
    const end = Math.max(start + MIN_LENGTH, ymd(endOf(event)) === ymd(event.start) ? minutesOf(endOf(event)) : 1440);
    if (cluster.length && start >= clusterEnd) close();
    let col = colEnds.findIndex((e) => e <= start);
    if (col < 0) col = colEnds.push(end) - 1;
    else colEnds[col] = end;
    clusterEnd = Math.max(clusterEnd, end);
    const p = { event, from: start, to: end, col, cols: 1 };
    cluster.push(p);
    out.push(p);
  }
  close();
  return out;
}

/** The day view's rows: each event goes in the first row free by its start, so none overlap. */
function lanes(events: CalEvent[]): CalEvent[][] {
  const rows: { end: number; events: CalEvent[] }[] = [];
  for (const e of [...events].sort((a, b) => a.start.getTime() - b.start.getTime())) {
    const row = rows.find((r) => r.end <= e.start.getTime());
    if (row) {
      row.events.push(e);
      row.end = endOf(e).getTime();
    } else rows.push({ end: endOf(e).getTime(), events: [e] });
  }
  return rows.map((r) => r.events);
}

/** A move or resize in progress: where the event would start and end if let go now. */
interface Pending {
  event: CalEvent;
  kind: 'move' | 'resize';
  start: Date;
  end: Date;
  /** The day view row it would land in (its group value), when the rows are groups. */
  group?: string;
}

/** A day view row: a value of the calendar's group_field (e.g. a stylist) and how it reads. */
export interface CalGroup {
  value: string;
  label: string;
}

/**
 * The week or day view of a calendar: one column per day with the hours down the side, timed
 * events placed by their start and end, and all-day or multi-day ones in a strip on top. With a
 * form, an event drags to another time or day, its bottom edge stretches its end (when the
 * calendar can save one), and a press on an empty slot adds a record starting there.
 */
export function CalendarTimeGrid({
  days,
  byDay,
  today,
  editable,
  resizable,
  onOpen,
  onMenu,
  onAdd,
  onPickDay,
  onMove,
  onResize,
  groups,
  groupOf,
  dayStart,
  dayEnd,
}: {
  days: Date[];
  byDay: Map<string, CalEvent[]>;
  today: Date;
  editable: boolean;
  resizable: boolean;
  onOpen: (key: string) => void;
  /** A record's right-click menu (its drilldown and buttons). */
  onMenu?: (ev: React.MouseEvent, event: CalEvent) => void;
  /** group: the row pressed, when the day view has group rows. */
  onAdd: (start: Date, group?: string) => void;
  onPickDay: (day: Date) => void;
  /** group: the row it was dropped in, when the day view has group rows. */
  onMove: (event: CalEvent, start: Date, group?: string) => void;
  onResize: (event: CalEvent, end: Date) => void;
  /** The day view's rows, e.g. every stylist; without them it is one row. */
  groups?: CalGroup[];
  groupOf?: (event: CalEvent) => string;
  /** The first and last hour shown (json_config.day_start / day_end); records outside widen them. */
  dayStart?: number;
  dayEnd?: number;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [now, setNow] = useState(() => new Date());

  // The now line moves once a minute.
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(id);
  }, []);

  const columns = useMemo(
    () =>
      days.map((day) => {
        const events = byDay.get(ymd(day)) ?? [];
        return { day, allDay: events.filter(isAllDay), timed: place(events.filter((e) => !isAllDay(e))) };
      }),
    [days, byDay],
  );
  // One day: the hours run across and bars stack in rows; a week: the hours run down.
  const across = days.length === 1;
  // The hours shown: the working day, widened to take in every record on these days.
  const timedAll = columns.flatMap((c) => c.timed);
  const firstHour = Math.max(0, Math.min(dayStart ?? DAY_START, ...timedAll.map((p) => Math.floor(p.from / 60))));
  const lastHour = Math.min(24, Math.max(dayEnd ?? DAY_END, firstHour + 1, ...timedAll.map((p) => Math.ceil(p.to / 60))));
  const fromMin = firstHour * 60;
  const toMin = lastHour * 60;
  const spanMin = toMin - fromMin;
  const hours = Array.from({ length: lastHour - firstHour }, (_, i) => firstHour + i);

  // The week view's hours, or the day view's rows, fill the window below where they start; when
  // they would get too small (HOUR_MIN, LANE), they keep that size and scroll inside.
  const [hourPx, setHourPx] = useState(48);
  const [room, setRoom] = useState<number | null>(null);
  const rowCount = across ? (groups?.length ?? 1) : 0;
  useLayoutEffect(() => {
    const fit = () => {
      const el = scroller.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const space = Math.max(window.innerHeight - top - 24, HOUR_MIN * 4);
      setRoom(space);
      setHourPx(clamp(Math.floor(space / hours.length), HOUR_MIN, HOUR_MAX));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [across, hours.length, rowCount]);
  const y = (minute: number) => ((minute - fromMin) / 60) * hourPx;
  const x = (minute: number) => `${((minute - fromMin) / spanMin) * 100}%`;

  /** The day column and minute of the day under the pointer, if it is over the hours. */
  const slotAt = (px: number, py: number) => {
    const el = (document.elementFromPoint(px, py) as HTMLElement | null)?.closest<HTMLElement>('[data-slot-day]');
    if (!el) return null;
    const [yy, mm, dd] = el.dataset.slotDay!.split('-').map(Number);
    const group = el.dataset.slotGroup;
    const box = el.getBoundingClientRect();
    const minute = across ? fromMin + ((px - box.left) / box.width) * spanMin : fromMin + ((py - box.top) / hourPx) * 60;
    return { day: new Date(yy, mm - 1, dd), minute: clamp(minute, fromMin, toMin - 1), group };
  };

  /** Follows one press: a click (no movement) or a drag, ended by letting go or a scroll. */
  const follow = (ev: React.PointerEvent, onDrag: (e: PointerEvent) => void, onDone: (dragged: boolean) => void) => {
    const x0 = ev.clientX;
    const y0 = ev.clientY;
    let dragged = false;
    const move = (e: PointerEvent) => {
      if (!dragged && Math.hypot(e.clientX - x0, e.clientY - y0) < 5) return;
      dragged = true;
      onDrag(e);
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
    const up = () => {
      stop();
      onDone(dragged);
    };
    const cancel = () => {
      stop();
      setPending(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  };

  const pressEvent = (ev: React.PointerEvent, event: CalEvent) => {
    ev.stopPropagation();
    if (ev.button !== 0) return;
    if (!editable) return follow(ev, () => {}, () => onOpen(event.key));
    const grabbed = slotAt(ev.clientX, ev.clientY);
    // Where on the event it was taken, so it keeps that spot under the pointer.
    const offset = grabbed ? grabbed.minute - minutesOf(event.start) : 0;
    const length = endOf(event).getTime() - event.start.getTime();
    let next: Pending | null = null;
    follow(
      ev,
      (e) => {
        const slot = slotAt(e.clientX, e.clientY);
        if (!slot) return;
        const start = at(slot.day, clamp(snap(slot.minute - offset), fromMin, toMin - SNAP));
        next = { event, kind: 'move', start, end: new Date(start.getTime() + length), group: slot.group };
        setPending(next);
      },
      (dragged) => {
        setPending(null);
        if (!dragged) return onOpen(event.key);
        if (!next) return;
        const regrouped = next.group !== undefined && groupOf && next.group !== groupOf(event);
        if (next.start.getTime() !== event.start.getTime() || regrouped) onMove(event, next.start, regrouped ? next.group : undefined);
      },
    );
  };

  const pressEdge = (ev: React.PointerEvent, event: CalEvent) => {
    ev.stopPropagation();
    if (ev.button !== 0) return;
    let next: Pending | null = null;
    follow(
      ev,
      (e) => {
        const slot = slotAt(e.clientX, e.clientY);
        if (!slot) return;
        // Ends on the day it starts: a longer one is stretched in the month view.
        const day = event.start;
        const minute = ymd(slot.day) === ymd(day) ? slot.minute : slot.day > day ? toMin : fromMin;
        const end = at(day, clamp(snap(minute), minutesOf(event.start) + MIN_LENGTH, toMin));
        next = { event, kind: 'resize', start: event.start, end, group: groupOf?.(event) };
        setPending(next);
      },
      () => {
        setPending(null);
        if (next && next.end.getTime() !== endOf(event).getTime()) onResize(event, next.end);
      },
    );
  };

  const pressSlot = (ev: React.PointerEvent) => {
    if (ev.button !== 0 || !editable) return;
    const slot = slotAt(ev.clientX, ev.clientY);
    if (!slot) return;
    follow(ev, () => {}, (dragged) => !dragged && onAdd(at(slot.day, Math.floor(slot.minute / 30) * 30), slot.group));
  };

  if (across) {
    const { day, allDay, timed } = columns[0];
    const isToday = ymd(day) === ymd(today);
    // Rows: one per group (e.g. stylist) when the calendar has them, else one for the day.
    const rowsOf: { group?: CalGroup; events: CalEvent[] }[] = groups
      ? groups.map((group) => ({ group, events: timed.map((p) => p.event).filter((e) => groupOf?.(e) === group.value) }))
      : [{ events: timed.map((p) => p.event) }];
    const named = !!groups;
    // Each row first gets what its bars need (an empty one less), then the room left is shared out.
    const built = rowsOf.map(({ group, events }) => {
      const rows = lanes(events);
      const laneOf = new Map(rows.flatMap((lane, i) => lane.map((e) => [e.key, i] as const)));
      const ghost = pending && ymd(pending.start) === ymd(day) && (!named || pending.group === group?.value) ? pending : null;
      // A bar dropped into another row goes on its own line under the rest there.
      const ghostLane = ghost ? (laneOf.get(ghost.event.key) ?? rows.length) : 0;
      const laneCount = Math.max(rows.length, ghost ? ghostLane + 1 : 0, 1);
      const need = events.length || ghost ? laneCount * LANE + 8 : EMPTY_ROW;
      return { group, events, laneOf, ghost, ghostLane, laneCount, need };
    });
    // Each row has a 1px border under it.
    const extra = room ? Math.max(0, Math.floor((room - built.length - built.reduce((sum, r) => sum + r.need, 0)) / built.length)) : 0;
    const span = (start: Date, end: Date) => {
      const from = minutesOf(start);
      const to = Math.min(ymd(end) === ymd(start) ? minutesOf(end) : 1440, toMin);
      return { left: x(from), width: `max(${((Math.max(to, from + MIN_LENGTH) - from) / spanMin) * 100}%, 1.5rem)` };
    };
    const lines = (
      <>
        {hours.map((h) => (
          <div key={h} className="pointer-events-none absolute inset-y-0 border-l border-secondary" style={{ left: x(h * 60) }}>
          </div>
        ))}
        {hours.map((h) => (
          <div key={`${h}h`} className="pointer-events-none absolute inset-y-0 border-l border-dashed border-secondary/50" style={{ left: x(h * 60 + 30) }} />
        ))}
        {isToday && minutesOf(now) >= fromMin && minutesOf(now) <= toMin && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-20 border-l-2 border-error-solid" style={{ left: x(minutesOf(now)) }} />
        )}
      </>
    );
    return (
      <div className="select-none">
        {allDay.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 border-b border-secondary px-3 py-2">
            <span className="mr-1 text-xs text-quaternary">{t('All day')}</span>
            {allDay.map((e) => (
              <button style={e.swatch.style}
                key={e.key}
                type="button"
                onClick={() => onOpen(e.key)}
                onContextMenu={onMenu ? (ev) => onMenu(ev, e) : undefined}
                title={e.title}
                className={`max-w-60 truncate rounded-md px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset outline-focus-ring focus-visible:outline-2 ${e.swatch.chip}`}
              >
                {e.title}
              </button>
            ))}
          </div>
        )}
        {/* The hours run across the full width; the row names sit on the left. */}
        <div>
          <div>
            <div className="flex border-b border-secondary">
              {named && <div className="shrink-0 border-r border-secondary" style={{ width: LABEL_WIDTH }} />}
              <div className="flex min-w-0 flex-1">
                {hours.map((h) => (
                  <div key={h} className="min-w-0 flex-1 truncate border-l border-secondary px-1 py-2 text-xs text-quaternary tabular-nums first:border-l-0">
                    {at(today, h * 60).toLocaleTimeString(undefined, { hour: 'numeric' })}
                  </div>
                ))}
              </div>
            </div>

            <div ref={scroller} className="overflow-y-auto" style={{ maxHeight: room ?? undefined }} data-no-rubber-band>
            {built.map(({ group, events, laneOf, ghost, ghostLane, laneCount, need }) => {
              const rowHeight = need + extra;
              const lane = clamp((rowHeight - 8) / laneCount, LANE, LANE_MAX);
              return (
                <div key={group?.value ?? 'day'} className="flex border-b border-secondary last:border-b-0">
                  {named && (
                    <div
                      className="flex shrink-0 items-center border-r border-secondary px-3 text-sm font-medium text-secondary"
                      style={{ width: LABEL_WIDTH }}
                    >
                      <span className={cx('truncate', !group?.value && 'text-tertiary italic')}>{group?.label}</span>
                    </div>
                  )}
                  <div
                    data-slot-day={ymd(day)}
                    data-slot-group={named ? (group?.value ?? '') : undefined}
                    onPointerDown={pressSlot}
                    className={cx('relative min-w-0 flex-1 overflow-hidden', editable && 'cursor-cell')}
                    style={{ height: rowHeight }}
                  >
                    {lines}
                    {events.map((e) => (
                      <div
                        key={e.key}
                        role="button"
                        tabIndex={0}
                        aria-label={`${clock(e.start)} – ${clock(endOf(e))}, ${e.title}`}
                        onPointerDown={(ev) => pressEvent(ev, e)}
                        onContextMenu={onMenu ? (ev) => onMenu(ev, e) : undefined}
                        onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), onOpen(e.key))}
                        title={e.title}
                        style={{ ...e.swatch.style, ...span(e.start, endOf(e)), top: 4 + (laneOf.get(e.key) ?? 0) * lane, height: lane - 4 }}
                        className={cx(
                          'group/event absolute touch-pan-y overflow-hidden rounded-md px-2 py-1 text-xs ring-1 ring-inset outline-focus-ring focus-visible:outline-2',
                          editable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
                          pending?.event.key === e.key && 'opacity-40',
                          e.swatch.chip,
                        )}
                      >
                        <p className="truncate font-semibold">{e.title}</p>
                        <p className="truncate tabular-nums opacity-80">{`${clock(e.start)} – ${clock(endOf(e))}`}</p>
                        {resizable && (
                          <span
                            aria-hidden="true"
                            title={t('Drag to change the end time')}
                            onPointerDown={(ev) => pressEdge(ev, e)}
                            className="absolute inset-y-0 right-0 w-2 cursor-ew-resize opacity-0 transition-opacity duration-100 group-hover/event:opacity-100 hover:bg-current/20"
                          />
                        )}
                      </div>
                    ))}
                    {/* Where a dragged or stretched bar would land. */}
                    {ghost && (
                      <div
                        aria-hidden="true"
                        style={{ ...ghost.event.swatch.style, ...span(ghost.start, ghost.end), top: 4 + ghostLane * lane, height: lane - 4 }}
                        className={cx('pointer-events-none absolute z-10 rounded-md px-2 py-1 text-xs shadow-lg ring-2 ring-inset ring-brand', ghost.event.swatch.chip)}
                      >
                        <p className="truncate font-semibold">{ghost.event.title}</p>
                        <p className="truncate tabular-nums">{`${clock(ghost.start)} – ${clock(ghost.end)}`}</p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            </div>
          </div>
        </div>
      </div>
    );
  }
  const gridCols = { gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))` };
  const hasAllDay = columns.some((c) => c.allDay.length);

  return (
    <div className="select-none">
      {/* Day headings, then the all-day strip. */}
      <div className="grid border-b border-secondary" style={gridCols}>
        <div />
        {days.map((day) => {
          const isToday = ymd(day) === ymd(today);
          return (
            <button
              key={ymd(day)}
              type="button"
              onClick={() => onPickDay(day)}
              disabled={days.length === 1}
              className="flex flex-col items-center gap-0.5 border-l border-secondary py-2 outline-focus-ring enabled:hover:bg-primary_hover focus-visible:outline-2 focus-visible:-outline-offset-2"
            >
              <span className="text-xs font-medium text-tertiary">{day.toLocaleDateString(undefined, { weekday: 'short' })}</span>
              <span className={cx('flex size-7 items-center justify-center rounded-full text-sm tabular-nums', isToday ? 'bg-brand-solid font-semibold text-white' : 'text-secondary')}>
                {day.getDate()}
              </span>
            </button>
          );
        })}
      </div>
      {hasAllDay && (
        <div className="grid border-b border-secondary" style={gridCols}>
          <div className="px-2 py-1.5 text-right text-xs text-quaternary">{t('All day')}</div>
          {columns.map(({ day, allDay }) => (
            <ul key={ymd(day)} className="min-w-0 space-y-0.5 border-l border-secondary p-1">
              {allDay.map((e) => (
                <li key={e.key}>
                  <button style={e.swatch.style}
                    type="button"
                    onClick={() => onOpen(e.key)}
                    onContextMenu={onMenu ? (ev) => onMenu(ev, e) : undefined}
                    title={e.title}
                    className={`block w-full truncate rounded-md px-1.5 py-0.5 text-left text-xs font-medium ring-1 ring-inset outline-focus-ring focus-visible:outline-2 ${e.swatch.chip}`}
                  >
                    {e.title}
                  </button>
                </li>
              ))}
            </ul>
          ))}
        </div>
      )}

      {/* The hours fill the window; only when too short for them do they scroll inside. */}
      <div ref={scroller} className="overflow-y-auto" style={{ maxHeight: room ?? undefined }} data-no-rubber-band>
        <div className="relative grid" style={{ ...gridCols, height: hours.length * hourPx }}>
          <div className="relative">
            {hours.slice(1).map((h) => (
              <span key={h} className="absolute right-2 -translate-y-1/2 whitespace-nowrap text-xs text-quaternary tabular-nums" style={{ top: y(h * 60) }}>
                {at(today, h * 60).toLocaleTimeString(undefined, { hour: 'numeric' })}
              </span>
            ))}
          </div>
          {columns.map(({ day, timed }) => {
            const isToday = ymd(day) === ymd(today);
            const ghost = pending && ymd(pending.start) === ymd(day) ? pending : null;
            return (
              <div
                key={ymd(day)}
                data-slot-day={ymd(day)}
                onPointerDown={pressSlot}
                className={cx('relative border-l border-secondary', editable && 'cursor-cell', isToday && 'bg-brand-primary_alt/40')}
              >
                {hours.map((h) => (
                  <div key={h} className="pointer-events-none absolute inset-x-0 border-t border-secondary" style={{ top: y(h * 60) }}>
                    <div className="border-t border-dashed border-secondary/50" style={{ marginTop: hourPx / 2 - 1 }} />
                  </div>
                ))}

                {timed.map(({ event: e, from, to, col, cols }) => {
                  const top = y(from);
                  const height = Math.max(y(Math.min(to, toMin)) - top, 18);
                  return (
                  <div
                    key={e.key}
                    role="button"
                    tabIndex={0}
                    aria-label={`${clock(e.start)} – ${clock(endOf(e))}, ${e.title}`}
                    onPointerDown={(ev) => pressEvent(ev, e)}
                    onContextMenu={onMenu ? (ev) => onMenu(ev, e) : undefined}
                    onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), onOpen(e.key))}
                    title={e.title}
                    style={{ ...e.swatch.style, top, height, left: `calc(${(col / cols) * 100}% + 2px)`, width: `calc(${100 / cols}% - 4px)` }}
                    className={cx(
                      'group/event absolute touch-pan-y overflow-hidden rounded-md px-1.5 py-1 text-xs ring-1 ring-inset outline-focus-ring focus-visible:outline-2',
                      editable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
                      pending?.event.key === e.key && 'opacity-40',
                      e.swatch.chip,
                    )}
                  >
                    <p className="truncate font-semibold">{e.title}</p>
                    {height >= 34 && <p className="truncate tabular-nums opacity-80">{`${clock(e.start)} – ${clock(endOf(e))}`}</p>}
                    {resizable && (
                      <span
                        aria-hidden="true"
                        title={t('Drag to change the end time')}
                        onPointerDown={(ev) => pressEdge(ev, e)}
                        className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize opacity-0 transition-opacity duration-100 group-hover/event:opacity-100 hover:bg-current/20"
                      />
                    )}
                  </div>
                  );
                })}

                {/* Where a dragged or stretched event would land. */}
                {ghost && (
                  <div
                    aria-hidden="true"
                    style={{ ...ghost.event.swatch.style,
                      top: y(minutesOf(ghost.start)),
                      height: Math.max(y(Math.min(ymd(ghost.end) === ymd(ghost.start) ? minutesOf(ghost.end) : 1440, toMin)) - y(minutesOf(ghost.start)), 18),
                    }}
                    className={cx('pointer-events-none absolute inset-x-0.5 z-10 rounded-md px-1.5 py-1 text-xs shadow-lg ring-2 ring-inset ring-brand', ghost.event.swatch.chip)}
                  >
                    <p className="truncate font-semibold">{ghost.event.title}</p>
                    <p className="truncate tabular-nums">{`${clock(ghost.start)} – ${clock(ghost.end)}`}</p>
                  </div>
                )}

                {isToday && minutesOf(now) >= fromMin && minutesOf(now) <= toMin && (
                  <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-error-solid" style={{ top: y(minutesOf(now)) }}>
                    <span className="absolute -top-[5px] -left-[5px] size-2 rounded-full bg-error-solid" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Monday of the week a day is in. */
export const weekStart = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
