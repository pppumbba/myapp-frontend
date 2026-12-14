import { api } from './api';

export type ChartType = 'column' | 'bar' | 'line' | 'area' | 'pie' | 'donut' | 'kpi' | 'table';
export type Aggregate = 'count' | 'sum' | 'avg' | 'min' | 'max';
export type Bucket = 'day' | 'week' | 'month' | 'quarter' | 'year';
export type FilterOp = '=' | '!=' | '>' | '>=' | '<' | '<=' | 'contains' | 'empty' | 'not_empty';
export type ChartFormat = 'number' | 'money' | 'percent';

/** What a chart meta's json_config holds (backend: ChartQuery). */
export interface ChartConfig {
  type?: ChartType;
  /** The column to group by. */
  x?: string | null;
  /** Groups a date x by period. */
  bucket?: Bucket | null;
  measures?: { agg: Aggregate; column?: string | null; label?: string | null }[];
  /** A column whose values become the series. */
  split?: string | null;
  /** Whoever views the chart may change a filter's value; this one is the default. */
  filters?: { column: string; op: FilterOp; value?: string | number | null; label?: string | null }[];
  /** The date column a dashboard's date range applies to. */
  date_field?: string | null;
  sort?: 'value' | 'label' | null;
  limit?: number | null;
  /** x holds ids of this meta's table; show its label_field instead. */
  x_lookup?: { meta_id: number; label_field: string } | null;
  format?: ChartFormat;
  /** What clicking a mark opens (see render/drilldown). */
  drilldown?: { meta_id: number; params?: Record<string, string>; label?: string | null } | null;
}

export interface ChartRow {
  /** The group's value: a column value or a period key like 2026-10 or 2026-W43. null when empty. */
  x: string | null;
  label: string | null;
  values: Record<string, number | null>;
}

export interface ChartData {
  type: ChartType;
  format: ChartFormat;
  /** The column the rows are grouped by. */
  group_by: string | null;
  bucket: Bucket | null;
  series: { key: string; label: string }[];
  rows: ChartRow[];
  /** Some groups or series were left out (see limit). */
  truncated: boolean;
  kpi?: { value: number | null; previous: number | null };
  /** The chart's filters: value the default, current what this load used (null: dropped). */
  filters?: ChartFilter[];
}

export interface ChartFilter {
  column: string;
  label: string;
  op: FilterOp;
  value: string | number | null;
  current: string | number | null;
  kind: ChartColumn['kind'];
}

export interface ChartColumn {
  name: string;
  kind: 'number' | 'date' | 'text' | 'boolean';
}

/** A dashboard's date range, both days included, as YYYY-MM-DD. */
export interface DateRange {
  from?: string;
  to?: string;
}

/** A dashboard's own filters: its id, and the values set (column → value). */
export interface DashboardFilters {
  id: number;
  values: Record<string, string>;
}

/**
 * The query string: the date range, filter[column]=value for each filter value the viewer changed,
 * and the dashboard's filter values (dashboard=id&dash[column]=value; charts without that column skip it).
 */
const range = (r: DateRange, filters: Record<string, string> = {}, dashboard?: DashboardFilters) => {
  const q = new URLSearchParams(Object.entries(r).filter(([, v]) => v) as [string, string][]);
  for (const [column, value] of Object.entries(filters)) q.append(`filter[${column}]`, value);
  const shared = Object.entries(dashboard?.values ?? {}).filter(([, v]) => v !== '');
  if (dashboard && shared.length) {
    q.append('dashboard', String(dashboard.id));
    for (const [column, value] of shared) q.append(`dash[${column}]`, value);
  }
  const s = q.toString();
  return s ? `?${s}` : '';
};

/** Chart metas: their numbers, and for the builder previews and columns (backend: ChartController). */
export const chartApi = {
  data: (metaId: number, r: DateRange = {}, filters: Record<string, string> = {}, dashboard?: DashboardFilters) => api<ChartData>(`/metas/${metaId}/chart${range(r, filters, dashboard)}`),
  preview: (metaId: number, config: ChartConfig, r: DateRange = {}) =>
    api<ChartData>(`/metas/${metaId}/chart/preview`, { method: 'POST', body: JSON.stringify({ config, ...r }) }),
  columns: (metaId: number) => api<ChartColumn[]>(`/metas/${metaId}/columns`),
};
