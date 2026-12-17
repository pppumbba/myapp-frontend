import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BarChart01, FilterLines, Table } from '@untitledui/icons';
import { ApiError } from '../lib/api';
import { chartApi, type ChartConfig, type ChartData, type ChartFilter, type ChartRow, type DashboardFilters, type DateRange } from '../lib/chartApi';
import { Dialog, DialogTrigger, Popover } from 'react-aria-components';
import { Button } from '@/components/base/buttons/button';
import { GridFilters, type Filters } from './GridFilters';
import { Input } from '@/components/base/input/input';
import type { MetaParam } from '../lib/metaApi';
import { Alert, IconAction } from '../components/ui';
import { SlidingButtonGroup } from '@/components/base/button-group/sliding-button-group';
import { cx } from '@/utils/cx';
import { ChartTable, ChartView, rowName } from './charts/ChartView';
import { title, useMetaDef, useMetaDefs, type MetaDef } from './definitions';
import { BlurWords, wordCount } from '../components/motion';
import { drilldownOf, drillParams, periodRange, useDrilldown } from './drilldown';
import { ymd } from './palette';
import { t } from '@/i18n';
import { EmptyArt } from '../components/EmptyArt';

import { SkeletonChart } from '@/components/Skeletons';
/** Widths a chart can take on the dashboard's 12-column grid, and the rows it can span. */
export const WIDTHS = [3, 4, 6, 8, 9, 12] as const;
export const HEIGHTS = [1, 2, 3] as const;

// Below lg, narrow charts pair up and wide ones take the row; on phones everything stacks.
const span: Record<number, string> = {
  3: 'md:col-span-6 lg:col-span-3',
  4: 'md:col-span-6 lg:col-span-4',
  6: 'md:col-span-6',
  8: 'md:col-span-12 lg:col-span-8',
  9: 'md:col-span-12 lg:col-span-9',
  12: 'md:col-span-12',
};
const heightPx: Record<number, number> = { 1: 148, 2: 340, 3: 520 };

/** Where a dashboard param puts its chart: json_config.w (of 12) and json_config.h (rows). */
export function placement(p: MetaParam): { w: number; h: number } {
  const w = Number(p.json_config?.w);
  const h = Number(p.json_config?.h);
  return { w: WIDTHS.includes(w as never) ? w : 6, h: HEIGHTS.includes(h as never) ? h : 2 };
}

export const spanClass = (w: number) => span[w] ?? span[6];
export const cardHeight = (h: number) => heightPx[h] ?? heightPx[2];

/** A dashboard's params that place a chart, in order (its filters are params too: is_criteria). */
export function chartParams(params: MetaParam[]): (MetaParam & { ref_meta_id: number })[] {
  return params.filter((p): p is MetaParam & { ref_meta_id: number } => p.is_show && !!p.ref_meta_id && !p.is_criteria);
}

/** A dashboard's own filters: params marked is_criteria, field_path the column every chart is filtered by. */
export const dashboardFilterParams = (params: MetaParam[]) => params.filter((p) => p.is_criteria);

type Preset = 'all' | '7' | '30' | '90' | 'year';
const presets: { id: Preset; label: string }[] = [
  { id: 'all', label: 'All time' },
  { id: '7', label: '7 days' },
  { id: '30', label: '30 days' },
  { id: '90', label: '90 days' },
  { id: 'year', label: 'This year' },
];

function rangeOf(preset: Preset): DateRange {
  const today = new Date();
  if (preset === 'all') return {};
  if (preset === 'year') return { from: `${today.getFullYear()}-01-01`, to: ymd(today) };
  const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - Number(preset) + 1);
  return { from: ymd(from), to: ymd(today) };
}

/**
 * A dashboard meta: each param places the chart meta it refers to (ref_meta_id) on a
 * 12-column grid. When any chart has a date_field, a date range above applies to them all.
 */
export function DashboardView({ def }: { def: MetaDef }) {
  const params = useMemo(() => chartParams(def.params), [def]);
  const { defs } = useMetaDefs(useMemo(() => params.map((p) => p.ref_meta_id), [params]));
  const [preset, setPreset] = useState<Preset>('all');
  const range = useMemo(() => rangeOf(preset), [preset]);
  const dated = defs?.some((d) => typeof d.meta.json_config?.date_field === 'string' && d.meta.json_config.date_field);
  // The dashboard's filters: one value per column, sent to every chart (each skips a column it hasn't).
  const filterParams = useMemo(() => dashboardFilterParams(def.params), [def]);
  const [filters, setFilters] = useState<Filters>({});
  const [showFilters, setShowFilters] = useState(false);
  const shared = useMemo<DashboardFilters | undefined>(() => (Object.keys(filters).length ? { id: def.meta.id, values: filters } : undefined), [filters, def.meta.id]);
  const applied = Object.keys(filters).length;

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-primary">
            <BlurWords text={title(def.meta)} />
          </h2>
          {def.meta.description && (
            <p className="mt-0.5 text-sm text-tertiary">
              <BlurWords text={def.meta.description} delay={wordCount(title(def.meta))} />
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {filterParams.length > 0 && (
            <DialogTrigger isOpen={showFilters} onOpenChange={setShowFilters}>
              <Button size="sm" color="secondary" iconLeading={FilterLines} className="blur-in">
                {applied ? t('Filters ({count})', { count: applied }) : t('Filters')}
              </Button>
              <Popover
                placement="bottom end"
                offset={6}
                className={({ isEntering, isExiting }) =>
                  cx(
                    'max-h-[min(36rem,calc(100vh-4rem))] overflow-y-auto rounded-xl bg-primary shadow-lg outline-hidden will-change-transform dark:shadow-[0_8px_24px_-6px_rgb(255_255_255/0.09)]',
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
          )}
          {dated && <DateRangePresets value={preset} onChange={setPreset} />}
        </div>
      </div>

      {params.length ? (
        <DashboardGrid>
          {params.map((p, i) => {
            const { w, h } = placement(p);
            return <ChartCard key={p.id} metaId={p.ref_meta_id} title={p.label_name} range={range} shared={shared} className={spanClass(w)} height={cardHeight(h)} style={{ '--i': i } as React.CSSProperties} />;
          })}
        </DashboardGrid>
      ) : (
        <div className="rounded-xl bg-primary px-6 py-14 text-center shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]">
          <EmptyArt kind="bars" className="mb-4" />
          <p className="text-md font-semibold text-primary">{t('This dashboard has no charts yet')}</p>
          <p className="mt-1 text-sm text-tertiary">{t('Place chart metas on it in the builder.')}</p>
        </div>
      )}
    </div>
  );
}

export function DashboardGrid({ children }: { children: ReactNode }) {
  // Each card arrives a moment after the one before (.blur-in, --i).
  return <div className="grid grid-cols-1 gap-4 md:grid-cols-12 cards-in">{children}</div>;
}

export function DateRangePresets({ value, onChange }: { value: Preset; onChange: (p: Preset) => void }) {
  return (
    <SlidingButtonGroup
      aria-label={t('Date range')}
      value={value}
      options={presets.map((p) => ({ id: p.id, label: t(p.label) }))}
      onChange={onChange}
      // It blurs in, then its buttons one after another (.cards-in, --i).
      className="blur-in cards-in"
    />
  );
}

/**
 * One chart in a card: its title, the chart, and a switch to see the numbers as a table.
 * preview draws an unsaved config instead (the builder); actions go in the card's corner.
 */
export function ChartCard({
  metaId,
  title: titleOverride,
  range = {},
  preview,
  height = cardHeight(2),
  className,
  style,
  actions,
  shared,
}: {
  metaId: number;
  title?: string | null;
  range?: DateRange;
  preview?: ChartConfig;
  height?: number;
  className?: string;
  /** E.g. --i, its place in the dashboard's entrance. */
  style?: React.CSSProperties;
  actions?: ReactNode;
  /** The dashboard's filter values, applied to this chart when its data has the column. */
  shared?: DashboardFilters;
}) {
  const { def } = useMetaDef(metaId);
  const [data, setData] = useState<ChartData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asTable, setAsTable] = useState(false);
  // Filter values the viewer changed (column → value; '' drops that filter), and whether the inputs show.
  const [filterValues, setFilterValues] = useState<Record<string, string>>({});
  const [showFilters, setShowFilters] = useState(false);
  const previewKey = preview ? JSON.stringify(preview) : '';
  const filtersKey = JSON.stringify(filterValues);
  const sharedKey = shared ? JSON.stringify(shared) : '';

  useEffect(() => {
    let live = true;
    setError(null);
    const load = preview ? chartApi.preview(metaId, preview, range) : chartApi.data(metaId, range, filterValues, shared);
    load.then(
      (d) => {
        if (!live) return;
        setData(d);
      },
      (err) => live && setError(err instanceof ApiError ? err.message : t('This chart could not be loaded.')),
    );
    return () => {
      live = false;
    };
    // filterValues is in filtersKey, shared in sharedKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metaId, range.from, range.to, previewKey, filtersKey, sharedKey]);

  const name = titleOverride || (def ? title(def.meta) : '');

  // A saved chart with a drilldown opens what a mark stands for (previews never drill).
  const drill = useDrilldown();
  const target = drill && !preview ? drilldownOf(def?.meta.json_config) : null;
  const onSelect =
    drill && target && data
      ? (row: ChartRow | null) => {
          const period = periodRange(row?.x ?? null, data.bucket);
          const values = { x: row?.x, 'x.from': period.from, 'x.to': period.to, 'range.from': range.from, 'range.to': range.to };
          drill({ metaId: target.meta_id, params: drillParams(target, values), open: target.open_in, label: row ? `${name} · ${rowName(row, data.bucket)}` : name });
        }
      : undefined;
  const kpi = data?.type === 'kpi';
  // The kind it will be, known before its data: the skeleton is drawn like it.
  const kind = data?.type ?? preview?.type ?? (def?.meta.json_config as ChartConfig | undefined)?.type;
  const kpiLook = kind === 'kpi';
  const canTable = data && !kpi && data.type !== 'table';
  // Filters a viewer can set (empty / not empty have no value); previews show the builder's own.
  const editable = preview ? [] : (data?.filters ?? []).filter((f) => f.op !== 'empty' && f.op !== 'not_empty');
  const changed = Object.keys(filterValues).length > 0;

  return (
    <section
      aria-label={name || t('Chart')}
      // Like the datagrid: a soft shadow, no border; dark mode swaps the shadow for a faint light glow.
      // Tabular figures everywhere in it (axes, tooltips, KPI, table; SVG text inherits it), so numbers line up.
      className={cx('flex min-w-0 flex-col rounded-xl bg-primary p-4 tabular-nums shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]', className)}
      style={{ ...style, height }}
    >
      <header className="mb-2 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {name ? (
            <h3 className={cx('truncate font-semibold text-primary', kpiLook ? 'text-sm text-tertiary' : 'text-md')}>
              <BlurWords text={name} />
            </h3>
          ) : (
            // Its name still to come: a bone in its place, at the heading's line height.
            <div className={cx('flex items-center', kpiLook ? 'h-5' : 'h-6')} aria-hidden="true">
              <div className="h-3.5 w-1/3 rounded bg-tertiary motion-safe:animate-pulse" />
            </div>
          )}
          {!kpiLook && def?.meta.description && (
            <p className="truncate text-xs text-tertiary">
              <BlurWords text={def.meta.description} delay={wordCount(name)} />
            </p>
          )}
        </div>
        {editable.length > 0 && (
          <span className="relative">
            <IconAction icon={FilterLines} label={showFilters ? t('Hide filters') : t('Filters')} onPress={() => setShowFilters((on) => !on)} />
            {changed && <span aria-label={t('Filters changed')} className="pointer-events-none absolute top-0.5 right-0.5 size-1.5 rounded-full bg-brand-solid" />}
          </span>
        )}
        {canTable && (
          <IconAction icon={asTable ? BarChart01 : Table} label={asTable ? t('Show as chart') : t('Show as table')} onPress={() => setAsTable((item) => !item)} />
        )}
        {actions}
      </header>
      {showFilters && editable.length > 0 && (
        <ChartFilters filters={editable} values={filterValues} onChange={setFilterValues} />
      )}
      <div className="min-h-0 flex-1">
        {error ? (
          <Alert>{error}</Alert>
        ) : !data ? (
          <SkeletonChart kind={kind} title={false} className="h-full" />
        ) : asTable ? (
          <div className="blur-in h-full">
            <ChartTable data={data} onSelect={onSelect} />
          </div>
        ) : (
          <div className="blur-in h-full">
            <ChartView data={data} onSelect={onSelect} />
          </div>
        )}
      </div>
      {data?.truncated && !kpi && <p className="mt-1 text-xs text-quaternary">{t('Some groups are left out; raise the limit to see more.')}</p>}
    </section>
  );
}

/**
 * The inputs for a chart's filters: each starts at the builder's value; a change applies once
 * typing stops. Empty shows everything; Reset goes back to the builder's values.
 */
function ChartFilters({ filters, values, onChange }: { filters: ChartFilter[]; values: Record<string, string>; onChange: (values: Record<string, string>) => void }) {
  const shownValue = (f: ChartFilter) => (f.column in values ? values[f.column] : f.value === null ? '' : String(f.value));
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(filters.map((f) => [f.column, shownValue(f)])));
  const draftKey = JSON.stringify(draft);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next: Record<string, string> = {};
      for (const f of filters) {
        const v = draft[f.column] ?? '';
        if (v !== (f.value === null ? '' : String(f.value))) next[f.column] = v;
      }
      if (JSON.stringify(next) !== JSON.stringify(values)) onChange(next);
    }, 500);
    return () => window.clearTimeout(timer);
    // draft is in draftKey; filters and values come from the last load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);

  const symbol: Record<string, string> = { '=': '', '!=': '≠', '>': '>', '>=': '≥', '<': '<', '<=': '≤', contains: t('contains') };
  return (
    <div className="mb-2 flex flex-wrap items-end gap-2">
      {filters.map((f) => (
        <div key={f.column} className="w-40 min-w-0">
          <Input
            size="sm"
            label={symbol[f.op] ? `${f.label} ${symbol[f.op]}` : f.label}
            type={f.kind === 'number' ? 'number' : f.kind === 'date' ? 'date' : 'text'}
            value={draft[f.column] ?? ''}
            onChange={(v) => setDraft((d) => ({ ...d, [f.column]: v }))}
            placeholder={t('Any')}
          />
        </div>
      ))}
      {Object.keys(values).length > 0 && (
        <button
          type="button"
          onClick={() => {
            setDraft(Object.fromEntries(filters.map((f) => [f.column, f.value === null ? '' : String(f.value)])));
            onChange({});
          }}
          className="mb-1.5 cursor-pointer text-xs font-semibold text-brand-secondary hover:text-brand-secondary_hover"
        >
          {t('Reset')}
        </button>
      )}
    </div>
  );
}
