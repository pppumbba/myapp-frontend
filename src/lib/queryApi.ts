import { api } from './api';
import type { Meta } from './metaApi';

/** A column of a table on the canvas, or an SQL expression written by hand. */
export type Operand = { table: string; column: string } | { custom: string };

export type JoinType = 'inner' | 'left' | 'right' | 'cross';
export type Aggregate = 'group' | 'sum' | 'avg' | 'min' | 'max' | 'count' | 'count_distinct';
export type Operator =
  | '=' | '<>' | '<' | '<=' | '>' | '>='
  | 'like' | 'not_like' | 'contains' | 'starts' | 'ends'
  | 'in' | 'not_in' | 'between' | 'not_between' | 'null' | 'not_null';

export interface JoinCondition {
  left: { table: string; column: string };
  op: '=' | '<>' | '<' | '<=' | '>' | '>=';
  right: { table: string; column: string };
}

/** A table, view or another query meta on the canvas; key is its alias. Every table after the first joins the ones before. */
export interface QueryTable {
  key: string;
  source: 'table' | 'query';
  name: string | null;
  meta_id: number | null;
  label?: string | null;
  x: number;
  y: number;
  join: { type: JoinType; on: JoinCondition[] } | null;
  /** A stored query's :parameters, filled with a value or this query's parameter; one left out stays a parameter. */
  bind?: Record<string, { value: string } | { param: string }>;
}

export interface QueryColumn {
  expr: Operand;
  alias: string;
  label: string | null;
  data_type: string;
  show: boolean;
  aggregate: Aggregate | null;
  sort: 'asc' | 'desc' | null;
  sort_order: number | null;
}

export interface Condition {
  type: 'condition';
  left: Operand;
  /** HAVING only: the total the left side is compared as. */
  aggregate?: Exclude<Aggregate, 'group'> | null;
  op: Operator;
  /** value: typed in; param: a :name the screen fills (left empty, the condition is skipped); column / custom: compared with another operand. */
  value_type: 'value' | 'param' | 'column' | 'custom';
  value: string | string[] | null;
  value2?: string | null;
  right?: Operand | null;
}

export interface ConditionGroup {
  type?: 'group';
  logic: 'and' | 'or';
  items: (Condition | (ConditionGroup & { type: 'group' }))[];
}

export interface QueryDesignDef {
  tables: QueryTable[];
  columns: QueryColumn[];
  where: ConditionGroup;
  having: ConditionGroup;
  /** Stored queries whose rows are added. */
  unions: { meta_id: number | null; all: boolean }[];
  distinct: boolean;
  limit: number | null;
  offset: number | null;
}

export interface SchemaTable {
  name: string;
  type: 'table' | 'view';
}

export interface SchemaColumn {
  name: string;
  type: string;
  data_type: string;
  nullable: boolean;
}

export interface TableInfo {
  name: string;
  columns: SchemaColumn[];
  foreign_keys: { columns: string[]; foreign_table: string; foreign_columns: string[] }[];
}

/** A meta whose stored SELECT can be a sub-query, and the :parameters it takes. */
export interface StoredQuery {
  id: number;
  code: string;
  name: string;
  type: string | null;
  params: string[];
}

export interface QueryRun {
  sql: string;
  columns: string[];
  rows: Record<string, unknown>[];
  truncated: boolean;
  /** The :named parameters the SQL takes. */
  params: string[];
}

/** The query builder (backend: QueryDesignController). */
export const queryApi = {
  tables: () => api<SchemaTable[]>('/query-builder/tables'),
  table: (name: string) => api<TableInfo>(`/query-builder/tables/${encodeURIComponent(name)}`),
  sources: () => api<StoredQuery[]>('/query-builder/sources'),
  source: (metaId: number) => api<{ id: number; name: string; columns: SchemaColumn[]; params: string[] }>(`/query-builder/sources/${metaId}`),
  get: (metaId: number) => api<{ design: QueryDesignDef; sql: string; params: string[] }>(`/metas/${metaId}/query-design`),
  /** quiet: saved on its own (no toast or error dialog; the caller shows any error). */
  save: (metaId: number, design: QueryDesignDef, quiet = false) =>
    api<{ design: QueryDesignDef; sql: string; params: string[] }>(`/metas/${metaId}/query-design`, { method: 'PUT', body: JSON.stringify({ design }), notify: !quiet }),
  preview: (metaId: number, design: QueryDesignDef, params: Record<string, string>) =>
    api<QueryRun>(`/metas/${metaId}/query-design/preview`, { method: 'POST', body: JSON.stringify({ design, params }) }),
  rows: (metaId: number, params: Record<string, string>) =>
    api<QueryRun>(`/metas/${metaId}/query-design/rows?${new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '').map(([k, v]) => [`params[${k}]`, v]))}`),
  makeGrid: (metaId: number) => api<Meta>(`/metas/${metaId}/query-design/grid`, { method: 'POST' }),
};
