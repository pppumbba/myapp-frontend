import { shortcutKey } from '@/lib/shortcutKey';
import { useContext, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../../lib/api';
import { CodeEditor } from '@/components/CodeEditor';
import { metaApi, type AddedColumns, type Meta, type MetaOption, type MetaParam, type MetaParamInput } from '../../lib/metaApi';
import { CornerDownRight, Edit01, Grid01, Link01, List, Plus, Trash01 } from '@untitledui/icons';
import { Alert, IconAction } from '../../components/ui';
import { ComboField } from '../../components/ComboField';
import { Section, ShownSection } from '../../components/form';
import { Badge, BadgeWithIcon } from '@/components/base/badges/badges';
import { ButtonGroup, ButtonGroupItem } from '@/components/base/button-group/button-group';
import { Button } from '@/components/base/buttons/button';
import { Input, InputBase } from '@/components/base/input/input';
import { InputGroup } from '@/components/base/input/input-group';
import { NativeSelect } from '@/components/base/select/select-native';
import { TextArea } from '@/components/base/textarea/textarea';
import { Toggle } from '@/components/base/toggle/toggle';
import { Tooltip } from '@/components/base/tooltip/tooltip';
import { ConfirmDialog, Modal } from '../../components/Modal';
import { typeLook } from '../../components/TypePreview';
import { AutonumberEditor } from './AutonumberEditor';
import { MetaLookupDialog, MetaLookupField, metaChoices } from './MetaLookupField';
import { SectionNav } from './SectionNav';
import { typeUses, type ParamSetting } from './paramFields';
import { parse as parseFormula } from '../../render/formula';
import { t } from '@/i18n';
import { EmptyArt } from '../../components/EmptyArt';
import { IconPicker } from '../../components/IconPicker';
import { MENU_ICONS } from '../../render/AppView';
import { SaveButton } from '@/components/SaveButton';
import { useAuth } from '../../auth/AuthContext';
import { NarrowSettings } from './SettingRow';

import { SkeletonCard, SkeletonList } from '@/components/Skeletons';
type RowsView = 'cards' | 'inline';
const ROWS_VIEW_KEY = 'meta_rows_view';

function readRowsView(): RowsView {
  try {
    return localStorage.getItem(ROWS_VIEW_KEY) === 'cards' ? 'cards' : 'inline';
  } catch {
    return 'inline';
  }
}

function saveRowsView(view: RowsView) {
  try {
    localStorage.setItem(ROWS_VIEW_KEY, view);
  } catch {
    // Storage can be blocked; the toggle still works for this visit.
  }
}

/** Every render_type the views and the seeded metas use, with what each draws. */
const RENDER_TYPES: [string, string][] = [
  ['textarea', 'Text area: several lines'],
  ['email', 'Email: checked as an email address'],
  ['money', 'Money: amount with 2 decimals'],
  ['select', 'Select: a list of options'],
  ['lookup', 'Lookup: picked from another meta'],
  ['status', 'Status: a coloured status badge'],
  ['active', 'Active: an on/off badge'],
  ['table', 'Table: rows in a table'],
];

/** The render types to pick from, keeping a stored one that is not in the list. Clearing the box picks none (follows the data type). */
export function renderTypeChoices(current: string) {
  const items = [...RENDER_TYPES.map(([id, label]) => ({ id, label: t(label) }))];
  return current && !RENDER_TYPES.some(([id]) => id === current) ? [...items, { id: current, label: current }] : items;
}

const DATA_TYPES = ['string', 'text', 'integer', 'decimal', 'boolean', 'date', 'datetime', 'time', 'map', 'json', 'detail', 'subgrid', 'signature', 'singlefile', 'multifile', 'document', 'gl', 'button'];

/** What "Refers to" means depends on the type of the meta that owns the row. */
function refHint(ownerType?: string | null): string {
  switch (ownerType) {
    case 'app':
      return t("The screen this menu item opens.");
    case 'datagrid':
      return t("A lookup meta that supplies this column’s values. Optional.");
    case 'form':
      return t("A lookup or related meta for this field. Optional.");
    case 'tabs':
      return t("The screen shown inside this tab.");
    case 'dashboard':
      return t("The chart placed here.");
    case 'excel_import':
      return t("For a lookup: the meta whose records the file names; the import saves their ids.");
    case 'statement':
    case 'report':
      return t("A lookup meta that names this column’s values, or for a detail, the form describing one line.");
    default:
      return t("Another meta this row links to. Optional.");
  }
}

/** An example config for the data type, shown as the placeholder. */
function configHint(dataType: string, ownerType?: string | null): string {
  if (ownerType === 'excel_import') return '{ "options": ["pcs", "box"] }  or { "column": "C" } to read a column by letter  or { "header": "Heading in the file" }  or, for dates, { "format": "d/m/Y" }';
  if (ownerType === 'tabs' || ownerType === 'app') return '{ "filters": { "status": "draft" } } — filters start at it   { "fixed": { "requested_by": "{user_name}" } } — always, and new records get it   { "defaults": { "needed_by": "{today}" } } — a form starts with it.   Also {user_id}, {user_email}.';
  if (dataType === 'subgrid') return '{ "params": { "supplier_id": "id" } }   // subgrid parameter <- field of the picked row.   Add "display": "nested" to open it inside each row instead of under the grid';
  if (dataType === 'detail') return '{ "foreign_key": "order_id", "amount": ["quantity", "unit_price"], "total_field": "total" }   or one-to-one, one record shown as a section: { "foreign_key": "supplier_id", "one": true }   Add "criteria": "roleId == 1 || appMetaId == 2 || supplierTypeId == 3" to use it only when that holds';
  if (dataType === 'singlefile' || dataType === 'multifile')
    return t("Files dropped on the form, kept in contents and put on the record when it saves; no table column needed. Optional: { \"accept\": [\"pdf\", \"jpg\"], \"max_size\": 10240 (KB), \"max_files\": 5, \"public\": false, \"type_id\": 1 }.");
  if (dataType === 'document')
    return t("Set Ref meta to a report meta: the form opens its page to fill in, where only the fields this form lets you change can be changed. Each save keeps the PDF on the record. No table column needed. Optional: { \"keep_pdf\": false } to not keep it, \"public\", \"type_id\".");
  if (dataType === 'gl')
    return t("The record's journal entry. Set Ref meta to a get meta: it gets the form's values as :params (e.g. :id, :debit_amount) and returns one row per journal line with account_id, debit_amount, credit_amount, customer_id, sub_number, description. The lines show under the form, can be changed, and save with the record as its gl_book entry. One per form; no table column needed.");
  if (dataType === 'button') return t("A button on the form, labelled by this row's label; no table column needed. Pressing it runs click(['{field}'], () => { … }) in the form's On change script (dblclick(…) for a double-click).");
  if (dataType === 'signature') return t("Nothing needed: a report prints a line to sign, named by this row’s label.");
  return '{ "options": ["draft", "sent"] }  or, in a statement or a grid footer, { "aggregate": "sum" } (count, sum, avg, min, max)  or, to open another meta from this column, { "drilldown": { "meta_id": 12, "params": { "id": "id" } } }';
}

function rowLabel(p: MetaParam): string {
  return p.label_name || p.param_name || p.field_path;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Flattens the tree for the parent dropdown, indented by depth. */
function flatten(nodes: MetaParam[], depth = 0, out: { id: number; label: string }[] = []) {
  for (const n of nodes) {
    out.push({ id: n.id, label: `${'   '.repeat(depth)}${rowLabel(n)}` });
    if (n.children?.length) flatten(n.children, depth + 1, out);
  }
  return out;
}

function findNode(nodes: MetaParam[], id: number): MetaParam | undefined {
  for (const n of nodes) {
    if (n.id === id) return n;
    const found = n.children && findNode(n.children, id);
    if (found) return found;
  }
  return undefined;
}

function descendantIds(node: MetaParam, out = new Set<number>()): Set<number> {
  for (const c of node.children ?? []) {
    out.add(c.id);
    descendantIds(c, out);
  }
  return out;
}

interface ParamForm {
  label_name: string;
  param_name: string;
  field_path: string;
  data_type: string;
  parent_id: string;
  ref_meta_id: string;
  order_number: number;
  render_type: string;
  icon_cls: string;
  is_show: boolean;
  is_required: boolean;
  is_select: boolean;
  is_criteria: boolean;
  is_mandatory_criteria: boolean;
  is_primary: boolean;
  is_label: boolean;
  is_parent: boolean;
  display_field: string;
  value_field: string;
  default_value: string;
  /** Min and max: numbers, or for dates now/today(+offset), {field} or a date (backend: DateLimit). */
  min_value: string;
  max_value: string;
  /** A grid column's width in px; empty: it fits its content. */
  column_width: string;
  /** A calculated field's formula (render/formula.ts); empty: typed in. */
  expression_string: string;
  /** How a consolidate merges this field (GroupType); empty: first. */
  group_type: string;
  /** json_config as text; it must be valid JSON. */
  json_config: string;
}

/** What the add box makes a row from. */
type AddMode = 'name' | 'meta' | 'query' | 'excel';

/** Every row of the tree, nested ones included. */
function allRows(nodes: MetaParam[], out: MetaParam[] = []): MetaParam[] {
  for (const n of nodes) {
    out.push(n);
    if (n.children?.length) allRows(n.children, out);
  }
  return out;
}

/**
 * The names a row typed into the quick add gets. Latin ("Unit price"): label as typed, param name
 * and field path in snake case (unit_price). Cyrillic or anything else that makes no column name:
 * the label only, and column1, column2… for the rest (the next number no row uses). A name already
 * taken gets _2, _3….
 */
export function quickNames(typed: string, rows: { param_name: string | null; field_path?: string | null }[]): { label_name: string; param_name: string } {
  const label = typed.trim();
  const taken = new Set(rows.flatMap((r) => [r.param_name, r.field_path]).filter((n): n is string => !!n).map((n) => n.toLowerCase()));
  const snake = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!/[Ѐ-ӿ]/.test(label) && /^[a-z]/.test(snake)) {
    let name = snake;
    for (let i = 2; taken.has(name); i++) name = `${snake}_${i}`;
    return { label_name: label, param_name: name };
  }
  let n = 1;
  for (const name of taken) {
    const m = /^column(\d+)$/.exec(name);
    if (m) n = Math.max(n, Number(m[1]) + 1);
  }
  while (taken.has(`column${n}`)) n++;
  return { label_name: label, param_name: `column${n}` };
}

function emptyParam(order: number, parentId: number | null): ParamForm {
  return {
    label_name: '',
    param_name: '',
    field_path: '',
    data_type: 'string',
    parent_id: parentId ? String(parentId) : '',
    ref_meta_id: '',
    order_number: order,
    render_type: '',
    icon_cls: '',
    is_show: true,
    is_required: false,
    is_select: false,
    is_criteria: false,
    is_mandatory_criteria: false,
    is_primary: false,
    is_label: false,
    is_parent: false,
    display_field: '',
    value_field: '',
    default_value: '',
    min_value: '',
    max_value: '',
    column_width: '',
    expression_string: '',
    group_type: '',
    json_config: '',
  };
}

function toParamForm(p: MetaParam): ParamForm {
  return {
    label_name: p.label_name ?? '',
    param_name: p.param_name,
    field_path: p.field_path,
    data_type: p.data_type,
    parent_id: p.parent_id ? String(p.parent_id) : '',
    ref_meta_id: p.ref_meta_id ? String(p.ref_meta_id) : '',
    order_number: p.order_number,
    render_type: p.render_type ?? '',
    icon_cls: p.icon_cls ?? '',
    is_show: p.is_show,
    is_required: p.is_required,
    is_select: p.is_select,
    is_criteria: p.is_criteria,
    is_mandatory_criteria: p.is_mandatory_criteria,
    is_primary: p.is_primary,
    is_label: p.is_label,
    is_parent: !!p.is_parent,
    display_field: p.display_field ?? '',
    value_field: p.value_field ?? '',
    default_value: p.default_value ?? '',
    min_value: p.min_value ?? '',
    max_value: p.max_value ?? '',
    column_width: p.column_width ?? '',
    expression_string: p.expression_string ?? '',
    group_type: p.group_type ?? '',
    json_config: p.json_config ? JSON.stringify(p.json_config, null, 2) : '',
  };
}

function toParamInput(f: ParamForm): MetaParamInput {
  return {
    label_name: f.label_name || null,
    param_name: f.param_name.trim(),
    field_path: f.field_path.trim(),
    data_type: f.data_type,
    parent_id: f.parent_id ? Number(f.parent_id) : null,
    ref_meta_id: f.ref_meta_id ? Number(f.ref_meta_id) : null,
    order_number: Number(f.order_number) || 0,
    render_type: f.render_type || null,
    icon_cls: f.icon_cls || null,
    is_show: f.is_show,
    is_required: f.is_required,
    is_select: f.is_select,
    is_criteria: f.is_criteria,
    is_mandatory_criteria: f.is_criteria && f.is_mandatory_criteria,
    is_primary: f.is_primary,
    is_label: f.is_label,
    is_parent: f.is_parent,
    display_field: f.is_select ? f.display_field.trim() || null : null,
    value_field: f.is_select ? f.value_field.trim() || null : null,
    default_value: f.default_value || null,
    min_value: f.min_value.trim() || null,
    max_value: f.max_value.trim() || null,
    column_width: f.column_width.trim() || null,
    expression_string: f.expression_string.trim() || null,
    group_type: (f.group_type || null) as MetaParam['group_type'],
    json_config: f.json_config.trim() ? (JSON.parse(f.json_config) as Record<string, unknown>) : null,
  };
}

/** How a consolidate merges a field (meta_params.group_type). */
export const GROUP_TYPES: [string, string][] = [
  ['', 'First value (default)'],
  ['group', 'Group by'],
  ['sum', 'Sum'],
  ['avg', 'Average'],
  ['min', 'Smallest'],
  ['max', 'Largest'],
  ['count', 'Count'],
  ['concat', 'Join the values (concat)'],
  ['last', 'Last value'],
];

/** Param types that hold no value of their own, so they can't be calculated. */
export const NOT_CALCULATED = ['detail', 'subgrid', 'singlefile', 'multifile', 'document', 'gl', 'signature', 'button'];

/**
 * A field's formula (expression_string): with one, forms work it out and keep it read-only.
 * It is read as it is typed; the names in it are checked against the form when it is saved.
 */
export function FormulaInput({ value, error, onChange }: { value: string; error?: string; onChange: (value: string) => void }) {
  let problem: string | null = null;
  if (value.trim()) {
    try {
      parseFormula(value.trim());
    } catch (err) {
      problem = err instanceof Error ? err.message : String(err);
    }
  }
  return (
    <CodeEditor
      language="js"
      label={t("Formula")}
      rows={2}
      value={value}
      onChange={onChange}
      placeholder="quantity * unit_price"
      isInvalid={!!(error || problem)}
      isOptional
      tooltip={t("Empty: typed in. Use the form's fields, + - * / %, = != < >, and/or, if(test, then, else), round(x, 2), min, max, coalesce, concat, today(), days(from, to), adddays(date, n); sum(lines.amount), avg, count(lines) for a detail's lines; parent.field on a line.")}
      // Only a problem shows under it.
      hint={error ?? problem}
    />
  );
}

/** The groups a form's params use so far (json_config.group), in order. */
function groupNames(params: MetaParam[]): string[] {
  return [...new Set(params.map((p) => (typeof p.json_config?.group === 'string' ? p.json_config.group.trim() : '')).filter(Boolean))];
}

/** A yes/no option kept in the config JSON text (e.g. json_config.map_popup); unusable while that JSON is invalid. */
function JsonFlag({ json, flag, label, tooltip, onChange }: { json: string; flag: string; label: string; tooltip?: string; onChange: (json: string) => void }) {
  let config: Record<string, unknown> | null = null;
  try {
    config = json.trim() ? (JSON.parse(json) as Record<string, unknown>) : {};
  } catch {
    config = null;
  }
  return (
    <Toggle
      label={label}
      tooltip={tooltip}
      isDisabled={config === null}
      isSelected={config?.[flag] === true}
      onChange={(on) => {
        const next = { ...(config ?? {}) };
        if (on) next[flag] = true;
        else delete next[flag];
        onChange(Object.keys(next).length ? JSON.stringify(next, null, 2) : '');
      }}
    />
  );
}

/** A form field's group (json_config.group), kept in the config JSON text; unusable while that JSON is invalid. */
export function GroupInput({ json, groups, onChange }: { json: string; groups: string[]; onChange: (json: string) => void }) {
  let config: Record<string, unknown> | null = null;
  try {
    config = json.trim() ? (JSON.parse(json) as Record<string, unknown>) : {};
  } catch {
    config = null;
  }
  const value = typeof config?.group === 'string' ? config.group : '';
  const setGroup = (group: string) => {
    const next = { ...(config ?? {}) };
    if (group.trim()) next.group = group;
    else delete next.group;
    onChange(Object.keys(next).length ? JSON.stringify(next, null, 2) : '');
  };
  return (
    <div className="space-y-2">
      <Input
        label={t("Group")}
        isOptional
        value={value}
        onChange={setGroup}
        isDisabled={config === null}
        placeholder={t("General")}
        labelTooltip={t("The section, tab or wizard step it sits in, when the form has a layout (form settings). Same name, same group.")}
        // Only why it is disabled shows under it.
        hint={config === null ? t("Fix the config JSON below first.") : undefined}
      />
      {groups.length > 0 && config !== null && (
        <div className="flex flex-wrap gap-1.5">
          {groups.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroup(g)}
              className={`rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset outline-focus-ring focus-visible:outline-2 ${g === value ? 'bg-brand-primary text-brand-secondary ring-brand' : 'bg-primary text-secondary ring-secondary hover:bg-primary_hover'}`}
            >
              {g}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function MetaParamsPanel({ meta, options }: { meta: Meta; options: MetaOption[] }) {
  const look = typeLook(meta.type?.code);
  const noun = look.rowNoun;

  const [pickedView, setView] = useState<RowsView>(readRowsView);
  // In a narrow side panel: no heading or view switch, the add box full width, one card per line.
  const narrow = useContext(NarrowSettings);
  const view: RowsView = narrow ? 'inline' : pickedView;
  const [tree, setTree] = useState<MetaParam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // The edit dialog shows one section at a time, picked in its sections sidebar (SectionNav reads them from editSections).
  const editSections = useRef<HTMLDivElement>(null);
  const [shownSection, setShownSection] = useState(() => t("Basics"));

  // undefined: closed, 'new': creating, MetaParam: editing.
  const [editing, setEditing] = useState<MetaParam | 'new' | undefined>(undefined);
  const [form, setForm] = useState<ParamForm>(() => emptyParam(1, null));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<MetaParam | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const optionName = useMemo(() => new Map(options.map((o) => [o.id, o.name])), [options]);

  async function load() {
    setError(null);
    try {
      setTree(await metaApi.params(meta.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('The {rows} could not be loaded.', { rows: t(`${noun}s`) }));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta.id]);

  function openNew(parentId: number | null) {
    const siblings = parentId ? findNode(tree, parentId)?.children ?? [] : tree;
    setForm(emptyParam(siblings.length + 1, parentId));
    setShownSection(t("Basics"));
    setFieldErrors({});
    setError(null);
    setEditing('new');
  }

  // Quick add: a name and Enter makes a top-level row at once (names from quickNames).
  const [quick, setQuick] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);
  const quickInput = useRef<HTMLInputElement>(null);

  /** Makes a top-level row named from typed text (quickNames), or from a picked meta: its name, its code. */
  async function addQuick(from?: MetaOption) {
    const typed = from ? from.code : quick;
    if (!typed.trim() || quickBusy) return;
    setQuickBusy(true);
    setError(null);
    try {
      const names = quickNames(typed, allRows(tree));
      const row = { ...emptyParam(tree.length + 1, null), ...names, field_path: names.param_name };
      await metaApi.createParam(meta.id, toParamInput(from ? { ...row, label_name: from.name, ref_meta_id: String(from.id), render_type: 'lookup', data_type: 'integer' } : row));
      if (!from) setQuick('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('The {row} could not be saved.', { row: t(noun) }));
    } finally {
      setQuickBusy(false);
      if (!from) quickInput.current?.focus();
    }
  }

  // The add box's mode, picked on its right: a name, a meta (Enter searches for it), a query
  // (admins: Enter runs it and adds its columns) or an Excel file's header row.
  const { isAdmin } = useAuth();
  const [mode, setMode] = useState<AddMode>('name');
  const [metaPicking, setMetaPicking] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkNote, setBulkNote] = useState<string | null>(null);
  const excelInput = useRef<HTMLInputElement>(null);
  const modes: { label: string; value: AddMode }[] = [
    { label: t('Name'), value: 'name' },
    { label: t('Meta'), value: 'meta' },
    ...(isAdmin ? [{ label: t('Query'), value: 'query' as const }] : []),
    { label: 'Excel', value: 'excel' },
  ];
  const modeLook: Record<AddMode, { placeholder: string; tip: string }> = {
    name: {
      placeholder: t('Type a {row} name, Enter', { row: t(noun) }),
      tip: t('Latin names also become the param name and field path (unit_price); others get column1, column2….'),
    },
    meta: { placeholder: t('Search a meta, Enter'), tip: t('Adds a lookup {row}: label the meta’s name, param name and field path its code.', { row: t(noun) }) },
    query: { placeholder: 'SELECT id, code, name FROM …', tip: t('Each column the query returns becomes a {row}, unless one already reads it.', { row: t(noun) }) },
    excel: { placeholder: t('Choose an Excel or CSV file…'), tip: t('Each header of the first row becomes a {row}, unless one already has its label.', { row: t(noun) }) },
  };

  function submitAdd() {
    if (quickBusy || bulkBusy) return;
    if (mode === 'name') void addQuick();
    else if (mode === 'meta') setMetaPicking(true);
    else if (mode === 'query') void runQuery();
    else excelInput.current?.click();
  }

  function noteAdded({ added, skipped }: AddedColumns) {
    const parts = [added.length ? t('Added {n}: {names}.', { n: added.length, names: added.join(', ') }) : t('Nothing new to add.')];
    if (skipped.length) parts.push(t('Already there: {names}.', { names: skipped.join(', ') }));
    setBulkNote(parts.join(' '));
  }

  async function runQuery() {
    if (!quick.trim()) return;
    setBulkBusy(true);
    setError(null);
    try {
      noteAdded(await metaApi.paramsFromQuery(meta.id, quick));
      setQuick('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('Something went wrong. Try again.'));
    } finally {
      setBulkBusy(false);
      quickInput.current?.focus();
    }
  }

  async function fromExcel(file: File | undefined) {
    if (!file) return;
    setBulkBusy(true);
    setError(null);
    try {
      noteAdded(await metaApi.paramsFromExcel(meta.id, file));
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('Something went wrong. Try again.'));
    } finally {
      setBulkBusy(false);
      if (excelInput.current) excelInput.current.value = '';
    }
  }

  function openEdit(p: MetaParam) {
    setForm(toParamForm(p));
    setShownSection(t("Basics"));
    setFieldErrors({});
    setError(null);
    setEditing(p);
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFieldErrors({});
    try {
      if (form.json_config.trim()) JSON.parse(form.json_config);
    } catch {
      setFieldErrors({ json_config: [t("This is not valid JSON.")] });
      setSaving(false);
      return;
    }
    try {
      const input = toParamInput(form);
      if (editing === 'new') await metaApi.createParam(meta.id, input);
      else if (editing) await metaApi.updateParam(editing.id, input);
      setEditing(undefined);
      await load();
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.errors ?? {});
        if (!err.errors) setError(err.message);
      } else {
        setError(t('The {row} could not be saved.', { row: t(noun) }));
      }
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await metaApi.removeParam(deleting.id);
      setDeleting(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('The {row} could not be deleted.', { row: t(noun) }));
      setDeleting(null);
    } finally {
      setDeleteBusy(false);
    }
  }

  const set = <K extends keyof ParamForm>(key: K, value: ParamForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const fe = (field: string) => fieldErrors[field]?.[0];

  // A failed save opens the section holding the first field it complains about.
  useEffect(() => {
    if (!Object.keys(fieldErrors).length) return;
    const bad = editSections.current?.querySelector(':scope > fieldset:has([data-invalid], [aria-invalid="true"])');
    const title = bad?.querySelector('legend')?.textContent?.trim();
    if (title) setShownSection(title);
  }, [fieldErrors]);

  // Only the settings this meta's type reads, plus any the param had when opened (so nothing set disappears;
  // judged on the opened param, so switching one off doesn't make it vanish under the cursor).
  const typeCode = meta.type?.code;
  const opened = editing && editing !== 'new' ? editing : null;
  const shows = (setting: ParamSetting, ...fields: (keyof MetaParam)[]) =>
    typeUses(typeCode, setting) || (!!opened && fields.some((f) => opened[f] !== null && opened[f] !== undefined && opened[f] !== '' && opened[f] !== false));
  const showsDataType = typeUses(typeCode, 'data_type') || (!!opened && !!opened.data_type && opened.data_type !== 'string');
  const showsLimits = ['integer', 'decimal', 'date', 'datetime', 'time'].includes(form.data_type) && shows('limits', 'min_value', 'max_value');
  const linkSettings = [shows('ref_meta_id', 'ref_meta_id'), shows('render_type', 'render_type'), shows('default_value', 'default_value'), showsLimits, shows('icon_cls', 'icon_cls')];

  // Ctrl+S (⌘S) saves the dialog, wherever the focus is in it.
  const editForm = useRef<HTMLFormElement>(null);
  const isEditing = editing !== undefined;
  useEffect(() => {
    if (!isEditing) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && shortcutKey(e) === 's') {
        e.preventDefault();
        if (!saving) editForm.current?.requestSubmit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isEditing, saving]);

  // A row can't be moved under itself or anything nested inside it.
  const blocked = editing && editing !== 'new' ? descendantIds(editing).add(editing.id) : new Set<number>();
  const parentChoices = flatten(tree).filter((c) => !blocked.has(c.id));
  const dataTypes = DATA_TYPES.includes(form.data_type) ? DATA_TYPES : [form.data_type, ...DATA_TYPES];
  const listClass = view === 'cards' ? 'grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5' : 'flex flex-col gap-2';

  return (
    <section aria-labelledby="rows-heading">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className={narrow ? 'sr-only' : undefined}>
          <h2 id="rows-heading" className="text-lg font-semibold text-primary">
            {t(capitalize(`${noun}s`))}
          </h2>
          <p className="mt-1 text-sm text-tertiary">{refHint(meta.type?.code)}</p>
        </div>
        <div className={narrow ? 'w-full' : 'flex items-center gap-3'}>
          {!narrow && (
          <ButtonGroup
            aria-label={t("View")}
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={[view]}
            onSelectionChange={(keys) => {
              const next: RowsView = keys.has('cards') ? 'cards' : 'inline';
              setView(next);
              saveRowsView(next);
            }}
          >
            <Tooltip title={t("Cards")}>
              <ButtonGroupItem id="cards" aria-label={t("Cards")} iconLeading={Grid01} />
            </Tooltip>
            <Tooltip title={t("Inline cards")}>
              <ButtonGroupItem id="inline" aria-label={t("Inline cards")} iconLeading={List} />
            </Tooltip>
          </ButtonGroup>
          )}
          <div className={narrow ? 'w-full' : 'w-[30rem] max-w-full'} onClick={(e) => mode === 'excel' && (e.target as HTMLElement).tagName === 'INPUT' && submitAdd()}>
            <InputGroup
              aria-label={t('Add {rows}', { rows: t(`${noun}s`) })}
              value={quick}
              onChange={setQuick}
              isReadOnly={mode === 'excel'}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  submitAdd();
                }
              }}
              trailingAddon={
                <NativeSelect
                  aria-label={t('Add from')}
                  value={mode}
                  onChange={(e) => {
                    setMode(e.target.value as AddMode);
                    setQuick('');
                    quickInput.current?.focus();
                  }}
                  options={modes}
                />
              }
            >
              <InputBase ref={quickInput} placeholder={modeLook[mode].placeholder} tooltip={modeLook[mode].tip} />
            </InputGroup>
          </div>
          <input ref={excelInput} type="file" accept=".xlsx,.csv" className="hidden" aria-label={t('Excel file')} onChange={(e) => void fromExcel(e.target.files?.[0])} />
        </div>
      </div>

      {bulkNote && <p role="status" className="mb-4 text-sm text-tertiary">{bulkNote}</p>}

      {metaPicking && (
        <MetaLookupDialog
          title={t('the new {row}', { row: t(noun) })}
          items={metaChoices(options)}
          initialQuery={quick}
          onPick={(id) => {
            setMetaPicking(false);
            const picked = options.find((o) => String(o.id) === id);
            if (picked) {
              setQuick('');
              void addQuick(picked);
            }
          }}
          onClose={() => setMetaPicking(false)}
        />
      )}

      {error && !editing && (
        <div className="mb-5">
          <Alert>{error}</Alert>
        </div>
      )}

      {loading ? (
        <div className={listClass}>
          {[0, 1, 2].map((i) => (
            view === 'cards' ? <SkeletonCard key={i} index={i} className="h-44" /> : <SkeletonList key={i} rows={1} />
          ))}
        </div>
      ) : tree.length === 0 ? (
        <div className="rounded-xl border border-dashed border-primary bg-primary px-6 py-12 text-center">
          <EmptyArt kind="listPlus" className="mb-4" />
          <p className="text-md font-semibold text-primary">{t('No {rows} yet', { rows: t(`${noun}s`) })}</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-tertiary">{t('Add the first one in the box above. You can nest more inside it afterwards.')}</p>
        </div>
      ) : (
        <div className={listClass}>
          {tree.map((p) => {
            const Row = view === 'cards' ? RowCard : RowInline;
            return (
              <Row
                key={p.id}
                node={p}
                accent={look.ink}
                noun={noun}
                optionName={optionName}
                onAdd={openNew}
                onEdit={openEdit}
                onDelete={setDeleting}
              />
            );
          })}
        </div>
      )}


      {editing !== undefined && (
        <Modal
          title={editing === 'new' ? t('Add {row}', { row: t(noun) }) : t('Edit {name}', { name: rowLabel(editing) })}
          description={t('In {name}', { name: meta.name })}
          onClose={() => setEditing(undefined)}
          size="xl"
        >
          {/* Like the meta's own dialog: only .modal-scroll scrolls, so the scrollbar stops above the buttons (index.css).
              The sections sidebar sits inside it (sticky), so the split keeps the nesting index.css expects. */}
          <form ref={editForm} onSubmit={onSave} className="modal-split space-y-8">
            <div className="modal-scroll">
            <div className="grid gap-4 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-8">
            <SectionNav sections={editSections} active={shownSection} onPick={setShownSection} />
            {/* A steady height, so moving between short and long sections doesn't make the dialog jump. */}
            <div ref={editSections} className="min-w-0 space-y-8 sm:min-h-[24rem]">
            <ShownSection.Provider value={shownSection}>
            {error && <Alert>{error}</Alert>}

            <Section title={t("Basics")}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label={t("Label")}
                  isOptional
                  labelTooltip={t("The name people see: column header, field label, menu item or tab. Translated per language in Translations.")}
                  autoFocus
                  value={form.label_name}
                  onChange={(v) => set('label_name', v)}
                  isInvalid={!!fe('label_name')}
                  hint={fe('label_name')}
                />
                <Input
                  label={t("Param name")}
                  labelTooltip={t("The name scripts, formulas and queries use for it (:name in a query). Letters, digits and _; unique in this meta.")}
                  isRequired
                  hideRequiredIndicator
                  value={form.param_name}
                  onChange={(v) => set('param_name', v)}
                  isInvalid={!!fe('param_name')}
                  hint={fe('param_name')}
                />
                <Input
                  label={t("Field path")}
                  labelTooltip={t("Where the value lives: a column of the meta's table or query, or a key of a service's JSON. Dots reach into nested data, e.g. customer.name.")}
                  isRequired
                  hideRequiredIndicator
                  value={form.field_path}
                  onChange={(v) => set('field_path', v)}
                  isInvalid={!!fe('field_path')}
                  hint={fe('field_path')}
                />
                {showsDataType && (
                  <NativeSelect
                    label={t("Data type")}
                    labelTooltip={t("What kind of value it holds. Decides the input (text, number, date picker, toggle…), how it is formatted and checked, and which settings below apply.")}
                    value={form.data_type}
                    onChange={(e) => set('data_type', e.target.value)}
                    hint={fe('data_type')}
                    options={dataTypes.map((item) => ({ label: item, value: item }))}
                  />
                )}
              </div>
            </Section>

            <Section title={t("Placement")}>
              <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
                <NativeSelect
                  label={t("Inside")}
                  labelTooltip={t("Nests it under another one: a field in a detail's lines, a column in a group, a menu item in a folder.")}
                  value={form.parent_id}
                  onChange={(e) => set('parent_id', e.target.value)}
                  hint={fe('parent_id')}
                  options={[{ label: t("Top level"), value: '' }, ...parentChoices.map((c) => ({ label: c.label, value: String(c.id) }))]}
                />
                <Input
                  label={t("Order")}
                  labelTooltip={t("Its place among the ones beside it; lower comes first.")}
                  type="number"
                  value={String(form.order_number)}
                  onChange={(v) => set('order_number', Number(v))}
                  isInvalid={!!fe('order_number')}
                  hint={fe('order_number')}
                />
              </div>
            </Section>

            {linkSettings.some(Boolean) && (
            <Section title={t("Link and display")}>
              <div className="grid gap-4 sm:grid-cols-2">
                {shows('ref_meta_id', 'ref_meta_id') && (
                  <MetaLookupField
                    label={t("Refers to")}
                    isOptional
                    labelTooltip={refHint(meta.type?.code)}
                    value={form.ref_meta_id}
                    onChange={(v) => set('ref_meta_id', v)}
                    hint={fe('ref_meta_id')}
                    items={metaChoices(options.filter((o) => o.id !== meta.id))}
                  />
                )}
                {shows('render_type', 'render_type') && (
                  <ComboField
                    label={t("Render as")}
                    isOptional
                    labelTooltip={t("Draws it differently from its data type. Empty: follows the data type.")}
                    placeholder={t("Follows the data type")}
                    items={renderTypeChoices(form.render_type)}
                    value={form.render_type}
                    onChange={(v) => set('render_type', v)}
                    isInvalid={!!fe('render_type')}
                    hint={fe('render_type')}
                  />
                )}
                {shows('default_value', 'default_value') && (
                  <Input
                    label={t("Default value")}
                    isOptional
                    labelTooltip={t("Filled in on a new record or run. Can use {path} session values, e.g. {user.id}; for settings it is the value itself.")}
                    value={form.default_value}
                    onChange={(v) => set('default_value', v)}
                    isInvalid={!!fe('default_value')}
                    hint={fe('default_value')}
                  />
                )}
                {showsLimits && (
                  <>
                    <Input
                      label={t('Min')}
                      isOptional
                      labelTooltip={form.data_type === 'integer' || form.data_type === 'decimal' ? t("The smallest value allowed, checked in the form and again on save.") : t("The earliest date allowed: now, today, today+1, now+2h, {other_field} or a date.")}
                      value={form.min_value}
                      onChange={(v) => set('min_value', v)}
                      isInvalid={!!fe('min_value')}
                      hint={fe('min_value')}
                    />
                    <Input
                      label={t('Max')}
                      isOptional
                      labelTooltip={form.data_type === 'integer' || form.data_type === 'decimal' ? t("The largest value allowed, checked in the form and again on save.") : t("The latest date allowed: now, today, today+1, now+2h, {other_field} or a date.")}
                      value={form.max_value}
                      onChange={(v) => set('max_value', v)}
                      isInvalid={!!fe('max_value')}
                      hint={fe('max_value')}
                    />
                  </>
                )}
                {shows('icon_cls', 'icon_cls') && (
                  <IconPicker
                    label={t("Icon")}
                    isOptional
                    tooltip={t("Shown beside a menu item, tab, section or button.")}
                    icons={MENU_ICONS}
                    value={form.icon_cls}
                    onChange={(v) => set('icon_cls', v ?? '')}
                    isInvalid={!!fe('icon_cls')}
                    hint={fe('icon_cls')}
                  />
                )}
              </div>
            </Section>
            )}

            {['form', 'excel_import'].includes(meta.type?.code ?? '') && ['string', 'integer'].includes(form.data_type) && (
              <Section title={t("Autonumber")}>
                <AutonumberEditor
                  json={form.json_config}
                  fields={tree.map((p) => p.field_path).filter((f) => f !== form.field_path)}
                  onChange={(v) => set('json_config', v)}
                />
              </Section>
            )}

            {meta.type?.code === 'datagrid' && !form.parent_id && (
              <Section title={t("Grid column")}>
                <Input
                  label={t("Width (px)")}
                  isOptional
                  labelTooltip={t("The column's starting width in the grid. Empty: fits its content. People can still drag the column's edge to their own width.")}
                  type="number"
                  value={form.column_width}
                  onChange={(v) => set('column_width', v)}
                  isInvalid={!!fe('column_width')}
                  hint={fe('column_width')}
                />
              </Section>
            )}

            {meta.type?.code === 'form' && !NOT_CALCULATED.includes(form.data_type) && (
              <Section title={t("Calculated")}>
                <FormulaInput value={form.expression_string} error={fe('expression_string')} onChange={(v) => set('expression_string', v)} />
              </Section>
            )}

            {meta.type?.code === 'form' && !NOT_CALCULATED.includes(form.data_type) && !form.is_primary && (
              <Section title={t("Consolidate")}>
                <NativeSelect
                  label={t("Group")}
                  isOptional
                  labelTooltip={t("When a consolidate button merges picked records into this form: how this field takes its value from theirs. On lines, Group by puts records with the same value on one line.")}
                  value={form.group_type}
                  onChange={(e) => set('group_type', e.target.value)}
                  hint={fe('group_type')}
                  options={GROUP_TYPES.map(([value, label]) => ({ value, label: t(label) }))}
                />
              </Section>
            )}

            {meta.type?.code === 'form' && !form.parent_id && (
              <Section title={t("Form layout")}>
                <GroupInput json={form.json_config} groups={groupNames(tree)} onChange={(v) => set('json_config', v)} />
              </Section>
            )}

            <Section title={t("Behaviour")}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Toggle label={t("Visible")} tooltip={t("Shown on the screen.")} isSelected={form.is_show} onChange={(v) => set('is_show', v)} />
                {form.data_type === 'map' && <JsonFlag json={form.json_config} flag="map_popup" label={t('Map in a popup')} tooltip={t('The form shows the address box with a pin button that opens the map, instead of the map under it.')} onChange={(v) => set('json_config', v)} />}
                {shows('is_required', 'is_required') && (
                  <Toggle label={t("Required")} tooltip={t("Must have a value.")} isSelected={form.is_required} onChange={(v) => set('is_required', v)} />
                )}
                {shows('is_select', 'is_select') && (
                  <Toggle label={t("Lookup")} tooltip={t("Picked from a list.")} isSelected={form.is_select} onChange={(v) => set('is_select', v)} />
                )}
                {shows('is_criteria', 'is_criteria') && (
                  <Toggle label={t("Use as filter")} tooltip={t("Offered as a search filter.")} isSelected={form.is_criteria} onChange={(v) => set('is_criteria', v)} />
                )}
                {shows('is_primary', 'is_primary') && (
                  <Toggle label={t("Primary key")} tooltip={t("Identifies each record.")} isSelected={form.is_primary} onChange={(v) => set('is_primary', v)} />
                )}
                {shows('is_label', 'is_label') && (
                  typeCode === 'excel_import' ? (
                    // On an import, is_label marks the columns that match the record a row updates.
                    <Toggle label={t("Matches records")} tooltip={t("When updating, a file row updates the record with the same values in these columns.")} isSelected={form.is_label} onChange={(v) => set('is_label', v)} />
                  ) : (
                    <Toggle label={t("Names the record")} tooltip={t("Shown for a record in lookups and pickers.")} isSelected={form.is_label} onChange={(v) => set('is_label', v)} />
                  )
                )}
                {shows('is_parent', 'is_parent') && (
                  <Toggle label={t("Parent of the record")} tooltip={t("Holds the id of the record it sits under, in the same table (e.g. parent_id): grids show the records as a tree.")} isSelected={form.is_parent} onChange={(v) => set('is_parent', v)} />
                )}
                {form.is_select && (
                  <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
                    <Input label={t("Shows field")} isOptional labelTooltip={t("The looked-up record's field shown in the box. Empty: the field that names it, else name.")} value={form.display_field} onChange={(v) => set('display_field', v)} isInvalid={!!fe('display_field')} hint={fe('display_field')} />
                    <Input label={t("Stores field")} isOptional labelTooltip={t("The looked-up record's field saved into this one. Empty: id.")} value={form.value_field} onChange={(v) => set('value_field', v)} isInvalid={!!fe('value_field')} hint={fe('value_field')} />
                  </div>
                )}
                {form.is_criteria && (
                  <Toggle
                    label={t("Required filter")}
                    tooltip={t("No records show until it has a value.")}
                    isSelected={form.is_mandatory_criteria}
                    onChange={(v) => set('is_mandatory_criteria', v)}
                  />
                )}
              </div>
              <CodeEditor
                language="json"
                label={t("Config (JSON)")}
                isOptional
                tooltip={t("Everything without its own box here: list options, a subgrid's params, autonumber rules, layout group, sizes. Must be valid JSON.")}
                rows={4}
                value={form.json_config}
                onChange={(v) => set('json_config', v)}
                placeholder={configHint(form.data_type, meta.type?.code)}
                isInvalid={!!fe('json_config')}
                hint={fe('json_config')}
              />
            </Section>
            </ShownSection.Provider>
            </div>
            </div>
            </div>

            <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-5">
              <Button size="xs" color="secondary" onPress={() => setEditing(undefined)}>
                {t("Cancel")}
              </Button>
              <SaveButton size="xs" type="submit" isLoading={saving} showTextWhileLoading>
                {saving ? t("Saving…") : editing === 'new' ? t('Add {row}', { row: t(noun) }) : t("Save changes")}
              </SaveButton>
            </div>
          </form>
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog
          title={t('Delete {name}?', { name: rowLabel(deleting) })}
          message={
            descendantIds(deleting).size > 0
              ? t("Everything nested inside it ({count}) is deleted too. This can't be undone.", { count: descendantIds(deleting).size })
              : t("This can't be undone.")
          }
          confirmLabel={t('Delete {row}', { row: t(noun) })}
          busy={deleteBusy}
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  );
}

interface RowProps {
  node: MetaParam;
  noun: string;
  optionName: Map<number, string>;
  onAdd: (parentId: number) => void;
  onEdit: (p: MetaParam) => void;
  onDelete: (p: MetaParam) => void;
}

/** Facts about a row worth seeing without opening it. */
function RowFacts({ node, optionName }: { node: MetaParam; optionName: Map<number, string> }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <Badge type="color" size="sm" color="gray">{node.data_type}</Badge>
      {node.ref_meta_id && (
        <BadgeWithIcon type="color" size="sm" color="brand" iconLeading={Link01}>
          {optionName.get(node.ref_meta_id) ?? t('Meta {id}', { id: node.ref_meta_id })}
        </BadgeWithIcon>
      )}
      {node.is_required && <Badge type="color" size="sm" color="warning">{t("Required")}</Badge>}
      {node.is_select && <Badge type="color" size="sm" color="success">{t("Lookup")}</Badge>}
      {node.is_primary && <Badge type="color" size="sm" color="indigo">{t("Primary key")}</Badge>}
      {!node.is_show && <Badge type="color" size="sm" color="gray">{t("Hidden")}</Badge>}
    </div>
  );
}

/** A top-level row as a card. Its nested rows are listed inside. */
function RowCard({ node, accent, noun, optionName, onAdd, onEdit, onDelete }: RowProps & { accent: string }) {
  const children = node.children ?? [];
  return (
    <article className={`flex flex-col rounded-xl bg-primary shadow-xs ring-1 ring-secondary ring-inset ${node.is_show ? '' : 'opacity-75'}`}>
      <div className="flex items-start gap-3 p-5 pb-4">
        <span
          className="mt-1 size-2.5 shrink-0 rounded-full"
          style={{ background: accent }}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-md font-semibold text-primary">{rowLabel(node)}</h3>
          <p className="truncate text-sm text-tertiary">{node.field_path}</p>
        </div>
        <div className="-mt-1 -mr-2 flex shrink-0 gap-0.5">
          <IconAction icon={Edit01} label={t('Edit {name}', { name: rowLabel(node) })} onPress={() => onEdit(node)} />
          <IconAction icon={Trash01} danger label={t('Delete {name}', { name: rowLabel(node) })} onPress={() => onDelete(node)} />
        </div>
      </div>

      <div className="px-5">
        <RowFacts node={node} optionName={optionName} />
      </div>

      {children.length > 0 && (
        <ul className="mt-4 space-y-0.5 border-t border-secondary px-3 pt-3">
          {children.map((c) => (
            <NestedRow
              key={c.id}
              node={c}
              depth={0}
              noun={noun}
              optionName={optionName}
              onAdd={onAdd}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </ul>
      )}

      <div className="mt-auto px-3 pt-3 pb-3">
        <Button color="tertiary" size="sm" iconLeading={Plus} className="w-full" onPress={() => onAdd(node.id)}>
          {t("Add inside")}
        </Button>
      </div>
    </article>
  );
}

/** A top-level row on one line, its nested rows listed under it. */
function RowInline({ node, accent, noun, optionName, onAdd, onEdit, onDelete }: RowProps & { accent: string }) {
  const children = node.children ?? [];
  return (
    <article className={`rounded-xl bg-primary shadow-xs ring-1 ring-secondary ring-inset ${node.is_show ? '' : 'opacity-75'}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: accent }} aria-hidden="true" />
        <div className="min-w-0 flex-1 sm:w-64 sm:flex-none">
          <h3 className="truncate text-sm font-semibold text-primary">{rowLabel(node)}</h3>
          <p className="truncate text-sm text-tertiary">{node.field_path}</p>
        </div>
        <div className="order-last w-full sm:order-none sm:w-auto sm:min-w-0 sm:flex-1">
          <RowFacts node={node} optionName={optionName} />
        </div>
        <div className="flex shrink-0 gap-0.5">
          <IconAction icon={Plus} label={t('Add {row} inside {name}', { row: t(noun), name: rowLabel(node) })} onPress={() => onAdd(node.id)} />
          <IconAction icon={Edit01} label={t('Edit {name}', { name: rowLabel(node) })} onPress={() => onEdit(node)} />
          <IconAction icon={Trash01} danger label={t('Delete {name}', { name: rowLabel(node) })} onPress={() => onDelete(node)} />
        </div>
      </div>

      {children.length > 0 && (
        <ul className="space-y-0.5 border-t border-secondary px-3 py-2">
          {children.map((c) => (
            <NestedRow
              key={c.id}
              node={c}
              depth={0}
              noun={noun}
              optionName={optionName}
              onAdd={onAdd}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </ul>
      )}
    </article>
  );
}

function NestedRow({ node, depth, noun, optionName, onAdd, onEdit, onDelete }: RowProps & { depth: number }) {
  const children = node.children ?? [];
  return (
    <li>
      <div className="group flex items-center gap-2 rounded-md py-1 pr-1 hover:bg-primary_hover" style={{ paddingLeft: `${8 + depth * 16}px` }}>
        <CornerDownRight className="size-4 shrink-0 text-fg-quaternary" />
        <div className="min-w-0 flex-1">
          <span className={`block truncate text-sm font-medium ${node.is_show ? 'text-secondary' : 'text-quaternary'}`}>{rowLabel(node)}</span>
        </div>
        <span className="hidden shrink-0 text-xs text-tertiary sm:inline">{node.data_type}</span>
        {node.ref_meta_id && (
          <span className="shrink-0 text-fg-brand-secondary" title={t('Links to {name}', { name: optionName.get(node.ref_meta_id) ?? t('another meta') })}>
            <Link01 className="size-3.5" />
          </span>
        )}
        <div className="flex shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
          <IconAction icon={Plus} label={t('Add {row} inside {name}', { row: t(noun), name: rowLabel(node) })} onPress={() => onAdd(node.id)} />
          <IconAction icon={Edit01} label={t('Edit {name}', { name: rowLabel(node) })} onPress={() => onEdit(node)} />
          <IconAction icon={Trash01} danger label={t('Delete {name}', { name: rowLabel(node) })} onPress={() => onDelete(node)} />
        </div>
      </div>
      {children.length > 0 && (
        <ul className="space-y-0.5">
          {children.map((c) => (
            <NestedRow
              key={c.id}
              node={c}
              depth={depth + 1}
              noun={noun}
              optionName={optionName}
              onAdd={onAdd}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
