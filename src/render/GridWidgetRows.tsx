import { useMemo, type MouseEvent, type ReactNode, type SyntheticEvent } from 'react';
import type { DataRow } from '../lib/dataApi';
import type { MetaParam } from '../lib/metaApi';
import { propValues, type GridWidgetView } from '../lib/pageApi';
import { cx } from '@/utils/cx';
import { useLookupLabels } from './definitions';
import { shown, WidgetBlock } from './WidgetView';
import { DrawingInputsContext, DrawingSelectedContext, useDrawingFrame, type DrawingInputs } from './DrawingView';

/** A drawn card this wide or wider (its frame, in the drawing editor) lists one per line. */
const INLINE_WIDTH = 480;

/**
 * An event from a field on the card (an input, a picker, a button) or from a popup it opened in a
 * portal (React still bubbles those through the card): the field's own, not a pick or open of the card.
 */
const inField = (e: SyntheticEvent): boolean => {
  const el = e.target as HTMLElement;
  if (!e.currentTarget.contains(el)) return true;
  return el !== e.currentTarget && !!el.closest('input, textarea, select, button, [role="combobox"], [contenteditable="true"]');
};

/** Settings that take a value as it is (a number, yes/no, a picked meta), not as the grid writes it. */
const RAW_TYPES = new Set(['number', 'boolean', 'meta']);

/**
 * The widget's settings for a row: their defaults, and each mapped column's value from the row
 * (written as the grid shows it: lookups by name, dates, amounts).
 */
export function useWidgetValues(view: GridWidgetView, params: MetaParam[]) {
  const labels = useLookupLabels(params);
  const byField = useMemo(() => new Map(params.map((p) => [p.field_path, p])), [params]);
  const types = useMemo(() => new Map((view.widget.props ?? []).map((p) => [p.key, p.type])), [view.widget.props]);
  const defaults = useMemo(() => propValues(view.widget, null), [view.widget]);
  return (row: DataRow): Record<string, unknown> => {
    const values: Record<string, unknown> = { ...defaults };
    for (const [key, field] of Object.entries(view.map)) {
      const value = row[field];
      values[key] = RAW_TYPES.has(types.get(key) ?? '') ? value : shown(byField.get(field), value, labels);
    }
    return values;
  };
}

/**
 * A grid's rows, each drawn as the view's widget: the widget's settings start at their
 * defaults, and each mapped column fills its setting from the row (written as the grid shows
 * it: lookups by name, dates, amounts). A click picks a row, a double-click or Enter opens it,
 * and a right-click opens the grid's row menu, as rows of the table do.
 */
export function GridWidgetRows({
  view,
  rows,
  params,
  rowKey,
  selected,
  onSelect,
  isPicked,
  onOpen,
  onMenu,
  empty,
  label,
  corners,
  inputsFor,
}: {
  view: GridWidgetView;
  rows: DataRow[];
  params: MetaParam[];
  /** The field that tells rows apart. */
  rowKey: string;
  selected: string | null;
  /** add: Ctrl/⌘ was held, to add the card to (or take it from) the picked ones. */
  onSelect: (row: DataRow, add?: boolean) => void;
  /** Several picked at once (the lines' ticks); else only the selected one is. */
  isPicked?: (row: DataRow) => boolean;
  onOpen?: (row: DataRow) => void;
  onMenu: (e: MouseEvent, row: DataRow) => void;
  empty: ReactNode;
  label: string;
  /** Controls laid over each card's top corners (a tick box at the left, buttons at the right); presses there stay theirs. */
  corners?: (row: DataRow, index: number) => { left?: ReactNode; right?: ReactNode };
  /** Makes a card's drawn inputs real controls, typed in on the card itself (a line's fields). */
  inputsFor?: (row: DataRow, index: number) => DrawingInputs | undefined;
}) {
  const valuesOf = useWidgetValues(view, params);
  // A drawn card at least INLINE_WIDTH wide is a row-like (inline) card: one per line, full width,
  // closer together. Narrower ones sit side by side, as many as fit.
  const drawn = useDrawingFrame(view.widget);
  const inline = (drawn?.width ?? 0) >= INLINE_WIDTH;
  // A drawing with its own hover, pressed or selected look shows those; no brand ring on the selected card.
  const ringOnSelected = !drawn?.hasStates;

  if (!rows.length) return <>{empty}</>;

  return (
    <ul
      role="listbox"
      aria-label={label}
      aria-multiselectable={isPicked ? true : undefined}
      className={inline ? 'flex flex-col gap-2 p-3' : 'grid grid-cols-[repeat(auto-fill,minmax(min(18rem,100%),1fr))] gap-4 p-4'}
    >
      {rows.map((row, index) => {
        const id = String(row[rowKey]);
        const corner = corners?.(row, index);
        const on = isPicked ? isPicked(row) : selected === id;
        const inputs = inputsFor?.(row, index);
        return (
          <li
            key={id}
            role="option"
            aria-selected={on}
            tabIndex={selected === id || (!selected && row === rows[0]) ? 0 : -1}
            onClick={(e) => !inField(e) && onSelect(row, e.ctrlKey || e.metaKey)}
            onDoubleClick={(e) => !inField(e) && onOpen?.(row)}
            onKeyDown={(e) => {
              if (inField(e)) return;
              if (e.key === 'Enter' && onOpen) onOpen(row);
              if (e.key === ' ') {
                e.preventDefault();
                onSelect(row, e.ctrlKey || e.metaKey);
              }
              // Arrow keys move between the records, as in a list.
              if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                e.preventDefault();
                const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
                const next = (e.currentTarget.parentElement?.children[rows.indexOf(row) + step] as HTMLElement | undefined) ?? null;
                next?.focus();
                const nextRow = rows[rows.indexOf(row) + step];
                if (nextRow) onSelect(nextRow);
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              onSelect(row);
              onMenu(e, row);
            }}
            className={cx(
              'relative min-w-0 cursor-pointer rounded-xl outline-focus-ring transition-shadow duration-100 ease-linear focus-visible:outline-2',
              on && ringOnSelected && 'ring-2 ring-brand',
            )}
          >
            {/* A drawn card shows its own selected look while it's the picked one. */}
            <DrawingSelectedContext.Provider value={on}>
              {inputs ? (
                <DrawingInputsContext.Provider value={inputs}>
                  <WidgetBlock widget={view.widget} config={valuesOf(row)} />
                </DrawingInputsContext.Provider>
              ) : (
                <WidgetBlock widget={view.widget} config={valuesOf(row)} />
              )}
            </DrawingSelectedContext.Provider>
            {corner?.left && (
              <div className="absolute top-2 left-2 rounded-md bg-primary/90 p-1.5 shadow-xs ring-1 ring-secondary" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                {corner.left}
              </div>
            )}
            {corner?.right && (
              <div className="absolute top-2 right-2 flex items-center gap-0.5 rounded-md bg-primary/90 shadow-xs ring-1 ring-secondary" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                {corner.right}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The view this person picked for a grid (or a line form's lines): 'table' or a widget view's id. */
export function readGridView(metaId: number): string {
  try {
    return localStorage.getItem(`grid_view_${metaId}`) || 'table';
  } catch {
    return 'table';
  }
}
export function saveGridView(metaId: number, view: string) {
  try {
    localStorage.setItem(`grid_view_${metaId}`, view);
  } catch {
    // Private windows may refuse; the pick lasts until the page reloads.
  }
}
