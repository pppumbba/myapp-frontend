import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { dataApi, type Facet } from '../lib/dataApi';
import type { MetaParam } from '../lib/metaApi';
import type { WfmStatus } from '../lib/workflowApi';
import { DatePicker } from '../components/DatePicker';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { FilterIcon, type FilterIconHandle } from '@/components/animated-icons/FilterIcon';
import { useDebounced } from '@/hooks/use-debounced';
import { cx } from '@/utils/cx';
import { optionsOf, useLookupLabels } from './definitions';
import { asFilter, type Filters } from './GridFilters';
import { t } from '@/i18n';

/** A list shows this many values until "Show all". */
const SHORT_LIST = 6;

type Kind = 'list' | 'text' | 'number' | 'date';

/** Lists for what is picked (options, lookups, yes/no, statuses); fields for what is typed. */
function kindOf(p: MetaParam, statuses?: WfmStatus[]): Kind {
  if (statuses || optionsOf(p) || (p.is_select && p.ref_meta_id) || p.data_type === 'boolean') return 'list';
  if (p.data_type === 'date' || p.data_type === 'datetime') return 'date';
  return p.data_type === 'integer' || p.data_type === 'decimal' ? 'number' : 'text';
}

const foldKey = (metaId: number) => `grid_filters_folded_${metaId}`;

/** Whether this person folded the filter sidebar away on this grid or calendar, in this browser. */
export function readFiltersFolded(metaId: number): boolean {
  try {
    return localStorage.getItem(foldKey(metaId)) === '1';
  } catch {
    return false;
  }
}

export function saveFiltersFolded(metaId: number, folded: boolean) {
  try {
    if (folded) localStorage.setItem(foldKey(metaId), '1');
    else localStorage.removeItem(foldKey(metaId));
  } catch {
    // Storage can be blocked; the fold still works for this visit.
  }
}

/**
 * A grid's (or calendar's) filters as a sidebar beside it (json_config.filter_layout = "sidebar"), applied
 * as they change. A field picked from a list (its own or its form's options, a lookup,
 * yes/no, a workflow status) shows its values with how many records have each under the
 * other filters (GET /metas/{id}/facets); a click picks one, another click lets it go.
 * Typed fields apply after a pause.
 */
export function GridSidebar({
  metaId,
  params,
  filters,
  onChange,
  statuses,
  search,
  scope,
  fixed,
  filterIcon,
}: {
  metaId: number;
  params: MetaParam[];
  filters: Filters;
  onChange: (filters: Filters) => void;
  statuses?: WfmStatus[];
  search: string;
  scope?: Filters;
  fixed?: Filters;
  /** The title's sliders, which the grid moves while its search is in use. */
  filterIcon?: RefObject<FilterIconHandle | null>;
}) {
  const ownIcon = useRef<FilterIconHandle>(null);
  const icon = filterIcon ?? ownIcon;
  // Opened (or reopened) mid-search, the sliders start where the toolbar's already are: before paint.
  useLayoutEffect(() => {
    const el = document.activeElement;
    icon.current?.snap(!!search || (el instanceof HTMLInputElement && el.type === 'search'));
  }, []);
  // Typing in a text filter moves them too; leaving it lets them settle, unless the grid search still has text.
  const typing = (on: boolean) => (on ? icon.current?.startAnimation() : !search && icon.current?.stopAnimation());
  const shown = useMemo(() => params.map(asFilter), [params]);
  const statusesOf = (p: MetaParam) => (p.field_path === 'status_id' ? statuses : undefined);
  const lists = shown.filter((p) => kindOf(p, statusesOf(p)) === 'list');
  const labels = useLookupLabels(lists);
  // null until the first counts arrive, so a lookup's list waits instead of saying there is nothing.
  const [facets, setFacets] = useState<Record<string, Facet[]> | null>(null);
  const listKey = lists.map((p) => p.field_path).join(',');
  const queryKey = JSON.stringify([filters, search, scope, fixed]);

  useEffect(() => {
    if (!listKey) return;
    let live = true;
    dataApi.facets(metaId, listKey.split(','), { search, filter: { ...filters, ...fixed }, scope }).then(
      (f) => live && setFacets(f),
      () => live && setFacets({}),
    );
    return () => {
      live = false;
    };
  }, [metaId, listKey, queryKey]);

  const set = (field: string, value: string) => {
    const next = { ...filters };
    if (value === '') delete next[field];
    else next[field] = value;
    onChange(next);
  };
  const active = Object.keys(filters).length;

  return (
    // It blurs in, then its sections rise in one after another (.rise-in, --i): no blur inside a
    // blurring panel, which is too heavy to paint.
    <aside aria-label={t('Filters')} className="blur-in rounded-xl bg-primary p-4 shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)] lg:absolute lg:inset-0 lg:flex lg:flex-col">
      {/* The title stays put; only the list scrolls, inside the card's padding so the scrollbar is shorter. */}
      <div className="mb-4 flex shrink-0 items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-primary">
          <FilterIcon ref={icon} className="size-4 text-fg-quaternary" />
          {t('Filters')}
        </h2>
        <div className="flex items-center gap-2">
          {active > 0 && (
            <Button size="sm" color="link-gray" onPress={() => onChange({})}>
              {t('Clear all')}
            </Button>
          )}
        </div>
      </div>
      <div className="space-y-5 lg:-mx-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-3">
        {shown.map((p, n) => {
          const kind = kindOf(p, statusesOf(p));
          const label = `${p.label_name || p.param_name}${p.is_mandatory_criteria ? ' *' : ''}`;
          const value = filters[p.field_path] ?? '';
          return (
            <section key={p.field_path} aria-label={label} className="rise-in" style={{ '--i': n + 1 } as React.CSSProperties}>
              {kind === 'list' ? (
                <FacetList
                  label={label}
                  choices={choicesOf(p, statusesOf(p), facets?.[p.field_path], labels.get(p.field_path))}
                  loading={!facets && !optionsOf(p) && p.data_type !== 'boolean'}
                  value={value}
                  onPick={(v) => set(p.field_path, v === value ? '' : v)}
                />
              ) : kind === 'date' ? (
                <DatePicker label={label} size="sm" value={value} onChange={(v) => set(p.field_path, v)} />
              ) : (
                <TypedFilter label={label} type={kind} value={value} onChange={(v) => set(p.field_path, v)} onTyping={typing} />
              )}
            </section>
          );
        })}
      </div>
    </aside>
  );
}

interface Choice {
  value: string;
  label: string;
  count: number;
}

/**
 * The values to pick from, each with its count: a list keeps its own order and shows its
 * values with no records too; lookups and statuses show the values records have, most
 * common first.
 */
function choicesOf(p: MetaParam, statuses: WfmStatus[] | undefined, facets: Facet[] | undefined, names: Map<string, string> | undefined): Choice[] {
  const counts = new Map((facets ?? []).map((f) => [String(f.value ?? ''), f.count]));
  const count = (v: string) => counts.get(v) ?? 0;
  const options = optionsOf(p);
  if (options) return options.map((o) => ({ value: o.id, label: o.label, count: count(o.id) }));
  if (p.data_type === 'boolean') {
    const yes = count('1') + count('true');
    const no = count('0') + count('false');
    return [
      { value: '1', label: t('Yes'), count: yes },
      { value: '0', label: t('No'), count: no },
    ];
  }
  const statusNames = new Map((statuses ?? []).map((s) => [String(s.id), s.label_name || s.name]));
  return (facets ?? [])
    .filter((f) => f.value !== null && f.value !== '')
    .map((f) => {
      const v = String(f.value);
      return { value: v, label: statusNames.get(v) ?? names?.get(v) ?? v, count: f.count };
    });
}

function FacetList({ label, choices, value, loading, onPick }: { label: string; choices: Choice[]; value: string; loading: boolean; onPick: (value: string) => void }) {
  const [all, setAll] = useState(false);
  // The picked value stays in view even when it is past the short list.
  const visible = all ? choices : choices.filter((c, i) => i < SHORT_LIST || c.value === value);

  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold text-tertiary">{label}</p>
      {loading ? (
        <div aria-busy="true" data-skeleton="" className="space-y-2.5 py-1">
          {[70, 50, 60].map((w) => (
            <div key={w} className="h-3 animate-pulse rounded bg-tertiary motion-reduce:animate-none" style={{ width: `${w}%` }} />
          ))}
        </div>
      ) : choices.length === 0 ? (
        <p className="text-sm text-quaternary">{t('Nothing to pick.')}</p>
      ) : (
        // Fades in once, when its values first come; new counts after a pick update them in place.
        <ul className="-mx-2 space-y-0.5 animate-in fade-in duration-200 motion-reduce:animate-none">
          {visible.map((c) => {
            const picked = c.value === value;
            return (
              <li key={c.value}>
                <button
                  type="button"
                  aria-pressed={picked}
                  onClick={() => onPick(c.value)}
                  className={cx(
                    'flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2',
                    picked ? 'bg-brand-primary_alt font-semibold text-brand-secondary' : c.count ? 'text-secondary hover:bg-primary_hover' : 'text-quaternary hover:bg-primary_hover',
                  )}
                >
                  <span className="min-w-0 truncate">{c.label}</span>
                  <span className={cx('shrink-0 text-xs tabular-nums', picked ? 'text-brand-secondary' : 'text-quaternary')}>{c.count}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {choices.length > SHORT_LIST && (
        <Button size="sm" color="link-gray" className="mt-1" onPress={() => setAll((a) => !a)}>
          {all ? t('Show fewer') : t('Show all {count}', { count: choices.length })}
        </Button>
      )}
    </div>
  );
}

/** Text or a number, applied once typing pauses. */
function TypedFilter({ label, type, value, onChange, onTyping }: { label: string; type: 'text' | 'number'; value: string; onChange: (value: string) => void; onTyping: (on: boolean) => void }) {
  const [text, setText] = useState(value);
  const settled = useDebounced(text);

  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (settled !== value) onChange(settled);
  }, [settled]);

  return <Input label={label} size="sm" type={type} value={text} onChange={setText} onFocus={() => onTyping(true)} onBlur={() => onTyping(false)} placeholder={type === 'text' ? t('Contains…') : undefined} />;
}
