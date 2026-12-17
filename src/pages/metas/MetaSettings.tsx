import { useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_ROW_HEIGHT, ROW_HEIGHT_LABELS, rowHeightOf, type RowHeight } from '../../render/rowHeight';
import { Link } from 'react-router-dom';
import { Bold01, CheckCircle, Download01, Italic01, MagicWand01, Plus, Trash01, Underline01, Upload01 } from '@untitledui/icons';
import { conditionProblem, ruleClasses, STYLE_COLOR_LABELS, STYLE_COLORS, styleRulesOf, type StyleColor, type StyleRule } from '../../render/cellStyles';
import { ApiError } from '../../lib/api';
import { GANTT_POSITIONS, gridPagingOf, metaApi, DEFAULT_PAGE_SIZES, NO_PAGES_MAX, PAGE_SIZE_CHOICES, type FieldPosition, type Meta, type MetaOption, type MetaParam, type MetaUse } from '../../lib/metaApi';
import { ComboField } from '../../components/ComboField';
import { MetaLookupField, metaChoices } from './MetaLookupField';
import { Alert, IconAction } from '../../components/ui';
import { Button } from '@/components/base/buttons/button';
import { ButtonGroup, ButtonGroupItem } from '@/components/base/button-group/button-group';
import { Checkbox } from '@/components/base/checkbox/checkbox';
import { Input } from '@/components/base/input/input';
import { NativeSelect } from '@/components/base/select/select-native';
import { Toggle } from '@/components/base/toggle/toggle';
import { clearRenderCache, optionsOf, useActions, useMetaDef, visibleParams, type MetaDef } from '../../render/definitions';
import { swatchFor } from '../../render/palette';
import { drilldownOf, type Drilldown } from '../../render/drilldown';
import { ImportView } from '../../render/ImportView';
import { StatementView, aggregateOf } from '../../render/StatementView';
import { DocumentDesigner } from './DocumentDesigner';
import { DrilldownEditor } from './DrilldownEditor';
import type { Matrix, MatrixConfig } from '../../lib/matrixApi';
import { MENU_STYLES, menuSideOf, menuStyleOf, type MenuSide, type MenuStyle } from '../../components/AppSidebar';
import { menuSurface, useMenuStyles, type MenuSettings } from '../../lib/menuStyle';
import { mobileApi, mobilePreviewUrl, type MobileSettings } from '../../lib/mobileApi';
import { appImageApi, type AppImageKind, type AppImagePaths } from '../../lib/appImageApi';
import { AppImage } from '../../components/AppArt';
import { cx } from '@/utils/cx';
import { t, tLabels } from '@/i18n';
import { NarrowSettings, SettingRow } from './SettingRow';
import { useAutoSave, usePendingSave } from './PendingSaves';
import { TAB_STYLES, tabStyleOf, type TabStyle } from '../../render/tabStyle';
import { SaveButton } from '@/components/SaveButton';
import { pageApi, type Widget } from '../../lib/pageApi';
import { paymentsApi, type PaySettings } from '../../lib/paymentsApi';
import { bankApi } from '../../lib/bankApi';
import { ebarimtApi, type EBarimtSettings } from '../../lib/ebarimtApi';
import { designApi, type CanvaSettings, type CanvaTemplate, type DesignConnection } from '../../lib/designApi';

import { SkeletonList, SkeletonSettings } from '@/components/Skeletons';
/*
 * Builder panels for the meta-level settings in json_config: a grid's drilldown, a
 * statement's grouping and totals, a report's heading, an Excel import's mode and match
 * columns. Saving merges into the meta's current json_config, so keys set elsewhere (e.g. a
 * calendar's fields) are kept.
 */

/** Sets some json_config keys, merged into what the server has (so settings saved together keep each other's keys). */
async function saveConfig(metaId: number, patch: Record<string, unknown>) {
  await metaApi.update(metaId, { json_config_patch: patch });
  clearRenderCache();
}

function useParams(metaId: number) {
  const [params, setParams] = useState<MetaParam[] | null>(null);
  useEffect(() => {
    if (!metaId) return setParams([]);
    metaApi.params(metaId, true).then(setParams, () => setParams([]));
  }, [metaId]);
  return params;
}

/** The fields of a row, as drilldown sources. */
const fieldSources = (params: MetaParam[]) =>
  params.filter((p) => p.data_type !== 'detail' && p.data_type !== 'subgrid').map((p) => ({ id: p.field_path, label: t('{field} (this row)', { field: p.label_name || p.field_path }) }));

function Panel({ title, description, actions, children, bare = false }: { title: string; description: string; actions?: ReactNode; children: ReactNode; /** Only the settings (a narrow side panel). */ bare?: boolean }) {
  if (bare) return <div aria-label={title}>{children}</div>;
  return (
    <section className="rounded-xl bg-primary shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]" aria-label={title}>
      <div className="flex flex-col gap-3 border-b border-secondary px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-primary">{title}</h2>
          <p className="mt-0.5 max-w-prose text-sm text-tertiary">{description}</p>
        </div>
        {actions && <div className="shrink-0">{actions}</div>}
      </div>
      <div className="px-4 py-5 sm:px-5">{children}</div>
    </section>
  );
}

/** The meta as saved, loaded afresh each time it is remounted (keyed on the save count). */
function SavedPreview({ metaId, render }: { metaId: number; render: (def: MetaDef) => ReactNode }) {
  const { def } = useMetaDef(metaId);
  return (
    <div className="mt-6">
      <p className="mb-2 text-sm font-medium text-secondary">{t('Preview (saved settings)')}</p>
      {def ? render(def) : <SkeletonSettings rows={3} />}
    </div>
  );
}

/** Save button state shared by the panels. */
function useSaving() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  async function run(task: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await task();
      setVersion((v) => v + 1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('The settings could not be saved.'));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, version, run };
}

/** A datagrid's row drilldown: each row gets a button that opens another meta. */
export function GridDrilldownPanel({ meta, options }: { meta: Meta; options: MetaOption[] }) {
  const params = useParams(meta.id);
  const [drill, setDrill] = useState<Drilldown | null>(() => drilldownOf(meta.json_config));
  const [saved, setSaved] = useState(() => JSON.stringify(drill));
  const { busy, error, run } = useSaving();
  const dirty = JSON.stringify(drill) !== saved;
  // A narrow side panel: no heading or Save button; a change saves by itself shortly after (and on leaving).
  const narrow = useContext(NarrowSettings);
  useAutoSave(narrow, JSON.stringify(drill), dirty, () =>
    run(async () => {
      await saveConfig(meta.id, { drilldown: drill });
      setSaved(JSON.stringify(drill));
    }),
  );

  if (narrow)
    return (
      <div className="space-y-3">
        {error && <Alert>{error}</Alert>}
        <div className="divide-y divide-secondary">
          <DrilldownEditor value={drill} onChange={setDrill} options={options} sources={fieldSources(params ?? [])} selfId={meta.id} withLabel rows />
        </div>
      </div>
    );

  return (
    <Panel
      title={t('Drilldown')}
      description={
        meta.type?.code === 'gantt' || meta.type?.code === 'calendar' || meta.type?.code === 'map'
          ? t('Pressing a record opens another meta with its values, instead of its form; also in its right-click menu.')
          : t('A row button that opens another meta with the row’s values.')
      }
      actions={
        <SaveButton
          size="sm"
          isDisabled={!dirty}
          isLoading={busy}
          showTextWhileLoading
          onPress={() =>
            run(async () => {
              await saveConfig(meta.id, { drilldown: drill });
              setSaved(JSON.stringify(drill));
            })
          }
        >
          {dirty ? t('Save drilldown') : t('Saved')}
        </SaveButton>
      }
    >
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="divide-y divide-secondary">
        <DrilldownEditor value={drill} onChange={setDrill} options={options} sources={fieldSources(params ?? [])} selfId={meta.id} withLabel rows />
      </div>
    </Panel>
  );
}

const AGGREGATE_CHOICES = [
  { value: '', label: 'No total' },
  { value: 'sum', label: 'Sum' },
  { value: 'count', label: 'Count' },
  { value: 'avg', label: 'Average' },
  { value: 'min', label: 'Lowest' },
  { value: 'max', label: 'Highest' },
];

/**
 * A statement's settings: the columns it groups by (outer first), its order, which columns
 * total up (each param's json_config.aggregate), whether records show under their groups,
 * and a row drilldown. The statement below shows the saved result.
 */
export function StatementDesigner({ meta, options }: { meta: Meta; options: MetaOption[] }) {
  const params = useParams(meta.id);
  const config = meta.json_config ?? {};
  const [groups, setGroups] = useState<string[]>(() => (Array.isArray(config.group_by) ? (config.group_by as string[]) : []));
  const [sort, setSort] = useState<{ field: string; dir: 'asc' | 'desc' }[]>(() => (Array.isArray(config.sort) ? (config.sort as { field: string; dir: 'asc' | 'desc' }[]) : []));
  const [details, setDetails] = useState(config.show_details !== false);
  const [drill, setDrill] = useState<Drilldown | null>(() => drilldownOf(config));
  const [totals, setTotals] = useState<Record<string, string>>({});
  const { busy, error, version, run } = useSaving();

  const columns = useMemo(() => (params ? visibleParams(params) : []), [params]);
  useEffect(() => setTotals(Object.fromEntries(columns.map((p) => [p.field_path, aggregateOf(p) ?? '']))), [columns]);
  const fields = columns.map((p) => ({ id: p.field_path, label: p.label_name || p.field_path }));

  const save = () =>
    run(async () => {
      await saveConfig(meta.id, { group_by: groups.filter(Boolean), sort: sort.filter((s) => s.field), show_details: details, drilldown: drill });
      await Promise.all(
        columns
          .filter((p) => (aggregateOf(p) ?? '') !== totals[p.field_path])
          .map((p) => {
            const { aggregate: _, ...rest } = p.json_config ?? {};
            return metaApi.updateParam(p.id, { json_config: totals[p.field_path] ? { ...rest, aggregate: totals[p.field_path] } : Object.keys(rest).length ? rest : null });
          }),
      );
      clearRenderCache();
    });

  return (
    <>
      <Panel
        title={t('Statement')}
        description={t('Groups, totals and what a row opens. Columns and filters are under Columns.')}
        actions={
          <SaveButton size="sm" isDisabled={!params} isLoading={busy} showTextWhileLoading onPress={save}>
            {t('Save settings')}
          </SaveButton>
        }
      >
        {error && (
          <div className="mb-4">
            <Alert>{error}</Alert>
          </div>
        )}
        {!params ? (
          <SkeletonSettings rows={2} />
        ) : (
          <div className="divide-y divide-secondary">
            <SettingRow title={t('Group by')} hint={t('Outer group first; each group gets a subtotal.')}>
              {groups.map((g, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-14 shrink-0 text-xs text-tertiary">{t('Level {n}', { n: i + 1 })}</span>
                  <div className="min-w-0 flex-1">
                    <ComboField aria-label={t('Group level {n}', { n: i + 1 })} size="sm" items={fields} value={g} onChange={(v) => setGroups(groups.map((x, j) => (j === i ? v : x)))} />
                  </div>
                  <IconAction icon={Trash01} danger label={t('Remove group level {n}', { n: i + 1 })} onPress={() => setGroups(groups.filter((_, j) => j !== i))} />
                </div>
              ))}
              <Button size="sm" color="link-color" iconLeading={Plus} onPress={() => setGroups([...groups, ''])}>
                {t('Add a group level')}
              </Button>
            </SettingRow>

            <SettingRow title={t('Order within groups')}>
              {sort.map((s, i) => (
                <div key={i} className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <ComboField
                      aria-label={t('Order by {n}', { n: i + 1 })}
                      size="sm"
                      items={fields}
                      value={s.field}
                      onChange={(field) => setSort(sort.map((x, j) => (j === i ? { ...x, field } : x)))}
                    />
                  </div>
                  <NativeSelect
                    aria-label={t('Direction {n}', { n: i + 1 })}
                    size="sm"
                    value={s.dir}
                    onChange={(e) => setSort(sort.map((x, j) => (j === i ? { ...x, dir: e.target.value as 'asc' | 'desc' } : x)))}
                    options={[
                      { value: 'asc', label: t('Ascending') },
                      { value: 'desc', label: t('Descending') },
                    ]}
                  />
                  <IconAction icon={Trash01} danger label={t('Remove order {n}', { n: i + 1 })} onPress={() => setSort(sort.filter((_, j) => j !== i))} />
                </div>
              ))}
              <Button size="sm" color="link-color" iconLeading={Plus} onPress={() => setSort([...sort, { field: '', dir: 'asc' }])}>
                {t('Add an order')}
              </Button>
            </SettingRow>

            <SettingRow title={t('List the records under each group')} hint={t('Off: one line per group, with its totals.')}>
              <Toggle aria-label={t('List the records under each group')} label={details ? t('On') : t('Off')} isSelected={details} onChange={setDetails} />
            </SettingRow>
            <SettingRow title={t('Totals')} hint={t('Shown for each group and for the whole statement.')}>
              <div className="divide-y divide-secondary rounded-lg ring-1 ring-secondary">
                {columns.map((p) => (
                  <div key={p.field_path} className="flex items-center justify-between gap-3 px-3 py-1.5">
                    <span className="min-w-0 truncate text-sm text-secondary">{p.label_name || p.field_path}</span>
                    <NativeSelect
                      aria-label={t('Total of {field}', { field: p.label_name || p.field_path })}
                      size="sm"
                      value={totals[p.field_path] ?? ''}
                      onChange={(e) => setTotals({ ...totals, [p.field_path]: e.target.value })}
                      options={tLabels(AGGREGATE_CHOICES)}
                    />
                  </div>
                ))}
                {!columns.length && <p className="px-3 py-3 text-sm text-tertiary">{t('Add columns under Columns first.')}</p>}
              </div>
            </SettingRow>

            <SettingRow title={t('A record opens')} hint={t('Its first column becomes a link.')}>
              <DrilldownEditor value={drill} onChange={setDrill} options={options} sources={fieldSources(params)} selfId={meta.id} />
            </SettingRow>
          </div>
        )}
      </Panel>

      <SavedPreview key={version} metaId={meta.id} render={(def) => <StatementView def={def} />} />
    </>
  );
}

/** A report's document: laid out in the designer, printed by the server as PDF. */
export function ReportDesigner({ meta }: { meta: Meta }) {
  return <DocumentDesigner meta={meta} />;
}

const IMPORT_MODES = [
  { value: 'insert', label: 'Add every row as a new record' },
  { value: 'upsert', label: 'Update matching records, add the rest' },
  { value: 'update', label: 'Only update matching records' },
];

/**
 * An Excel import's settings: whether rows add or update records, the columns that find the
 * record to update (json_config.key), and where the table sits in the file. The rows below
 * map the file's columns: each row's label is the heading it reads, its field path the table
 * column it fills. The import itself shows below, to try a file.
 */
export function ExcelImportDesigner({ meta }: { meta: Meta }) {
  const params = useParams(meta.id);
  const config = meta.json_config ?? {};
  const [mode, setMode] = useState(typeof config.mode === 'string' ? config.mode : 'insert');
  const [keys, setKeys] = useState<string[]>(() => (Array.isArray(config.key) ? (config.key as string[]) : []));
  const [sheet, setSheet] = useState(config.sheet != null ? String(config.sheet) : '');
  const [headerRow, setHeaderRow] = useState(config.header_row != null ? String(config.header_row) : '1');
  const { busy, error, version, run } = useSaving();

  const fields = (params ?? []).filter((p) => p.data_type !== 'detail' && p.data_type !== 'subgrid').map((p) => ({ id: p.field_path, label: p.label_name || p.field_path }));
  const save = () =>
    run(() =>
      saveConfig(meta.id, {
        mode,
        key: mode === 'insert' ? [] : keys.filter(Boolean),
        sheet: sheet.trim() || null,
        header_row: Math.max(1, Number(headerRow) || 1),
      }),
    );

  return (
    <>
      <Panel
        title={t('Excel import')}
        description={t('Each row under Columns is a file column, saved into this meta’s table.')}
        actions={
          <SaveButton size="sm" isDisabled={!params} isLoading={busy} showTextWhileLoading onPress={save}>
            {t('Save settings')}
          </SaveButton>
        }
      >
        {error && (
          <div className="mb-4">
            <Alert>{error}</Alert>
          </div>
        )}
        <div className="divide-y divide-secondary">
          <SettingRow title={t('Each row')} hint={t('Add, update, or both.')}>
            <NativeSelect aria-label={t('Each row')} value={mode} onChange={(e) => setMode(e.target.value)} options={tLabels(IMPORT_MODES)} />
          </SettingRow>
          {mode !== 'insert' && (
            <SettingRow title={t('Match records by')} hint={t('Rows matching these values update a record. None: unique columns or the key.')}>
              {keys.map((k, i) => (
                <div key={i} className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <ComboField aria-label={t('Match column {n}', { n: i + 1 })} size="sm" items={fields} value={k} onChange={(v) => setKeys(keys.map((x, j) => (j === i ? v : x)))} />
                  </div>
                  <IconAction icon={Trash01} danger label={t('Remove match column {n}', { n: i + 1 })} onPress={() => setKeys(keys.filter((_, j) => j !== i))} />
                </div>
              ))}
              <Button size="sm" color="link-color" iconLeading={Plus} onPress={() => setKeys([...keys, ''])}>
                {t('Add a column')}
              </Button>
            </SettingRow>
          )}
          <SettingRow title={t('Sheet')} hint={t('Its name, or its position (1, 2, …).')}>
            <Input aria-label={t('Sheet')} placeholder={t('The first one')} value={sheet} onChange={setSheet} />
          </SettingRow>
          <SettingRow title={t('Headings on row')} hint={t('Rows under it are imported.')}>
            <Input aria-label={t('Headings on row')} type="number" value={headerRow} onChange={setHeaderRow} />
          </SettingRow>
        </div>
      </Panel>

      <SavedPreview key={version} metaId={meta.id} render={(def) => <ImportView def={def} />} />
    </>
  );
}

/** The fields of a grid or form, for picking a label or weight column; empty until one is picked. */
function useGridFields(metaId: number | null | undefined) {
  const params = useParams(metaId ?? 0);
  return useMemo(() => (metaId && params ? params.filter((p) => !p.is_primary).map((p) => ({ id: p.field_path, label: p.label_name || p.field_path })) : []), [metaId, params]);
}

/**
 * A matrix's settings (json_config): the grid down the side and the one across the top,
 * which columns of its table hold the pair and the value, and how values compare and add up.
 */
export function MatrixDesigner({ meta, options }: { meta: Meta; options: MetaOption[] }) {
  const [config, setConfig] = useState<MatrixConfig>(() => (meta.json_config ?? {}) as MatrixConfig);
  const { busy, error, run } = useSaving();
  const grids = metaChoices(options.filter((o) => o.type === 'datagrid'));
  const rowFields = useGridFields(config.rows?.meta_id);
  const columnFields = useGridFields(config.columns?.meta_id);
  const set = <K extends keyof MatrixConfig>(key: K, value: MatrixConfig[K]) => setConfig((c) => ({ ...c, [key]: value }));
  const cell = config.cell ?? {};
  const table = meta.table_name || 'this meta’s table';
  // In a narrow side panel: saved a moment after each change.
  const narrow = useContext(NarrowSettings);
  const state = JSON.stringify(config);
  const [saved, setSaved] = useState(state);
  const save = () =>
    run(async () => {
      await saveConfig(meta.id, { ...config });
      setSaved(state);
    });
  useAutoSave(narrow, state, state !== saved, () => save());

  return (
    <Panel
      bare={narrow}
      title={t('Matrix')}
      description={t('One value per pair of records from two grids, saved in {table}.', { table })}
      actions={
        <SaveButton size="sm" isLoading={busy} showTextWhileLoading onPress={save}>
          {t('Save settings')}
        </SaveButton>
      }
    >
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className={narrow ? undefined : 'divide-y divide-secondary'}>
        <SettingRow title={t('Rows')} hint={t('The grid down the side, e.g. items.')}>
          <MetaLookupField
            aria-label={t('Rows grid')}
            placeholder={t('Pick a grid…')}
            value={String(config.rows?.meta_id ?? '')}
            onChange={(v) => set('rows', { ...config.rows, meta_id: Number(v) || undefined })}
            items={grids}
          />
          <ComboField aria-label={t('Row label')} size="sm" placeholder="name" items={rowFields} value={config.rows?.label ?? ''} onChange={(v) => set('rows', { ...config.rows, label: v })} />
        </SettingRow>
        <SettingRow title={t('Columns')} hint={t('The grid across the top, e.g. bidders.')}>
          <MetaLookupField
            aria-label={t('Columns grid')}
            placeholder={t('Pick a grid…')}
            value={String(config.columns?.meta_id ?? '')}
            onChange={(v) => set('columns', { ...config.columns, meta_id: Number(v) || undefined })}
            items={grids}
          />
          <ComboField
            aria-label={t('Column label')}
            size="sm"
            placeholder="name"
            items={columnFields}
            value={config.columns?.label ?? ''}
            onChange={(v) => set('columns', { ...config.columns, label: v })}
          />
        </SettingRow>
        <SettingRow wide title={t('Value table columns')} hint={t('Row id, column id and value columns of {table}.', { table })}>
          <div className="grid gap-2 sm:grid-cols-3">
            <Input aria-label={t('Row id column')} size="sm" placeholder="item_id" value={cell.row ?? ''} onChange={(v) => set('cell', { ...cell, row: v })} />
            <Input aria-label={t('Column id column')} size="sm" placeholder="bidder_id" value={cell.column ?? ''} onChange={(v) => set('cell', { ...cell, column: v })} />
            <Input aria-label={t('Value column')} size="sm" placeholder="unit_price" value={cell.value ?? ''} onChange={(v) => set('cell', { ...cell, value: v })} />
          </div>
          <NativeSelect
            aria-label={t('Value type')}
            value={cell.type ?? 'decimal'}
            onChange={(e) => set('cell', { ...cell, type: e.target.value as Matrix['type'] })}
            options={[
              { value: 'decimal', label: t('Number') },
              { value: 'integer', label: t('Whole number') },
              { value: 'string', label: t('Text') },
            ]}
          />
        </SettingRow>
        <SettingRow wide title={t('Comparing')} hint={t('The best value in a row, and column totals.')}>
          <div className={narrow ? 'grid gap-2' : 'grid gap-2 sm:grid-cols-3'}>
            <NativeSelect
              aria-label={t('Best value')}
              value={config.best ?? ''}
              onChange={(e) => set('best', (e.target.value || null) as Matrix['best'])}
              options={[
                { value: '', label: t('No best') },
                { value: 'min', label: t('Lowest is best') },
                { value: 'max', label: t('Highest is best') },
              ]}
            />
            <NativeSelect
              aria-label={t('Column total')}
              value={config.total ?? ''}
              onChange={(e) => set('total', (e.target.value || null) as Matrix['total'])}
              options={[
                { value: '', label: t('No total') },
                { value: 'sum', label: t('Sum') },
                { value: 'avg', label: t('Average') },
                { value: 'weighted', label: t('Weighted average') },
                { value: 'amount', label: t('Value × weight, summed') },
              ]}
            />
            <ComboField aria-label={t('Weight')} size="sm" placeholder={t('Weight')} items={rowFields} value={config.weight ?? ''} onChange={(v) => set('weight', v || null)} />
          </div>
        </SettingRow>
      </div>
    </Panel>
  );
}

/**
 * A workspace's settings: the field that names the record and the fields shown above the
 * sections. The sections are the rows below: each refers to a grid or matrix, with
 * json_config.scope saying how it keeps to the record ({"tender_id": "id"}).
 */
export function WorkspaceDesigner({ meta }: { meta: Meta }) {
  const config = meta.json_config ?? {};
  const formFields = useGridFields(meta.ref_meta_id);
  const [titleField, setTitleField] = useState(typeof config.title_field === 'string' ? config.title_field : '');
  const [header, setHeader] = useState<string[]>(() => (Array.isArray(config.header) ? (config.header as string[]) : []));
  const { busy, error, run } = useSaving();

  return (
    <Panel
      title={t('Workspace')}
      description={meta.ref_meta_id ? t('The record’s name and the fields shown above the sections.') : t('Set “Refers to” to the record’s form first.')}
      actions={
        <SaveButton
          size="sm"
          isDisabled={!meta.ref_meta_id}
          isLoading={busy}
          showTextWhileLoading
          onPress={() => run(() => saveConfig(meta.id, { title_field: titleField || null, header: header.filter(Boolean) }))}
        >
          {t('Save settings')}
        </SaveButton>
      }
    >
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="divide-y divide-secondary">
        <SettingRow title={t('Named by')} hint={t('The field shown as the record’s title.')}>
          <ComboField aria-label={t('Title field')} size="sm" items={formFields} value={titleField} onChange={setTitleField} />
        </SettingRow>
        <SettingRow title={t('Shown at the top')} hint={t('In this order. None: the form’s first six fields.')}>
          {header.map((h, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <ComboField aria-label={t('Header field {n}', { n: i + 1 })} size="sm" items={formFields} value={h} onChange={(v) => setHeader(header.map((x, j) => (j === i ? v : x)))} />
              </div>
              <IconAction icon={Trash01} danger label={t('Remove this field')} onPress={() => setHeader(header.filter((_, j) => j !== i))} />
            </div>
          ))}
          <Button size="sm" color="link-color" iconLeading={Plus} onPress={() => setHeader([...header, ''])}>
            {t('Add a field')}
          </Button>
        </SettingRow>
      </div>
    </Panel>
  );
}

const FILTER_LAYOUTS = [
  { value: 'dropdown', label: 'Dropdown from the button', hint: 'Opens from the Filters button.' },
  { value: 'panel', label: 'Panel above the grid', hint: 'Above the grid, applied with Apply.' },
  { value: 'sidebar', label: 'Sidebar beside the grid', hint: 'Always open, with counts.' },
  { value: 'modal', label: 'Modal from the button', hint: 'Opens in a window from the Filters button.' },
];

/** A tiny grey grid with the filters drawn where that layout puts them (brand-tinted). */
function FilterLayoutSketch({ layout }: { layout: string }) {
  const rows = (
    <div className="flex flex-1 flex-col gap-1 p-1.5">
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className="h-1.5 rounded-xs bg-primary ring-1 ring-secondary" />
      ))}
    </div>
  );
  return (
    <div aria-hidden="true" className="relative flex h-16 overflow-hidden rounded-md bg-secondary ring-1 ring-secondary">
      {layout === 'sidebar' && (
        <div className="m-1 mr-0 flex w-7 flex-col gap-1 rounded-sm bg-brand-primary p-1 ring-1 ring-brand">
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-1 rounded-full bg-brand-solid opacity-40" />
          ))}
        </div>
      )}
      <div className="flex flex-1 flex-col">
        {layout !== 'sidebar' && (
          <div className="flex items-center gap-1 px-1.5 pt-1.5">
            <span className="h-2 w-5 rounded-xs bg-brand-solid opacity-70" />
            <span className="h-2 flex-1" />
          </div>
        )}
        {layout === 'panel' && (
          <div className="mx-1.5 mt-1 flex gap-1 rounded-sm bg-brand-primary p-1 ring-1 ring-brand">
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-1 flex-1 rounded-full bg-brand-solid opacity-40" />
            ))}
          </div>
        )}
        {rows}
      </div>
      {layout === 'modal' && (
        <div className="absolute inset-0 flex items-center justify-center bg-overlay/30">
          <div className="flex w-14 flex-col gap-1 rounded-sm bg-primary p-1.5 shadow-md ring-1 ring-brand">
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-1 rounded-full bg-brand-solid opacity-40" />
            ))}
          </div>
        </div>
      )}
      {layout === 'dropdown' && (
        <div className="absolute top-4 left-1.5 flex w-12 flex-col gap-1 rounded-sm bg-primary p-1 shadow-md ring-1 ring-brand">
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-1 rounded-full bg-brand-solid opacity-40" />
          ))}
        </div>
      )}
    </div>
  );
}

/** A tiny grey screen with the tabs drawn the way that style draws them (brand-tinted where the picked tab is). */
function TabStyleSketch({ style }: { style: TabStyle }) {
  const body = (
    <div className="flex flex-1 flex-col gap-1 p-1.5">
      {[0, 1, 2].map((i) => (
        <span key={i} className="h-1.5 rounded-xs bg-primary ring-1 ring-secondary" />
      ))}
    </div>
  );
  const names = [0, 1, 2];
  return (
    <div aria-hidden="true" className="flex h-16 overflow-hidden rounded-md bg-secondary ring-1 ring-secondary">
      {style === 'sidebar' && (
        <div className="m-1 mr-0 flex w-8 flex-col gap-1 p-0.5">
          {names.map((i) => (
            <span key={i} className={cx('h-2 rounded-xs', i === 0 ? 'bg-brand-solid opacity-70' : 'bg-quaternary opacity-40')} />
          ))}
        </div>
      )}
      <div className="flex flex-1 flex-col">
        {style === 'underline' && (
          <div className="mx-1.5 mt-1.5 flex gap-1.5 border-b border-secondary">
            {names.map((i) => (
              <span key={i} className={cx('mb-[-1px] h-2.5 w-5 border-b-2', i === 0 ? 'border-brand-solid' : 'border-transparent')}>
                <span className={cx('block h-1 rounded-full', i === 0 ? 'bg-brand-solid opacity-70' : 'bg-quaternary opacity-40')} />
              </span>
            ))}
          </div>
        )}
        {style === 'pill' && (
          <div className="mx-1.5 mt-1.5 flex w-max gap-0.5 rounded-full bg-primary p-0.5 shadow-sm">
            {names.map((i) => (
              <span key={i} className={cx('h-2 w-5 rounded-full', i === 0 ? 'bg-brand-solid opacity-70' : 'bg-quaternary opacity-30')} />
            ))}
          </div>
        )}
        {body}
      </div>
    </div>
  );
}

/** How a tabs meta draws its tabs: underline (the default), pill or sidebar (json_config.tab_style). */
export function TabsSettingsPanel({ meta }: { meta: Meta }) {
  const [style, setStyle] = useState<TabStyle>(tabStyleOf(meta.json_config?.tab_style));
  const [saved, setSaved] = useState(style);
  const { busy, error, run } = useSaving();
  const narrow = useContext(NarrowSettings);
  useAutoSave(narrow, style, style !== saved, () =>
    run(async () => {
      await saveConfig(meta.id, { tab_style: style === 'underline' ? null : style });
      setSaved(style);
    }),
  );

  return (
    <Panel
      bare={narrow}
      title={t('Tab style')}
      description={t('How the tabs are drawn.')}
      actions={
        <SaveButton
          size="sm"
          isDisabled={style === saved}
          isLoading={busy}
          showTextWhileLoading
          onPress={() =>
            run(async () => {
              await saveConfig(meta.id, { tab_style: style === 'underline' ? null : style });
              setSaved(style);
            })
          }
        >
          {style === saved ? t('Saved') : t('Save')}
        </SaveButton>
      }
    >
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <div role="radiogroup" aria-label={t('Tab style')} className="grid gap-3 sm:grid-cols-3">
        {TAB_STYLES.map((s) => {
          const on = style === s.value;
          return (
            <button
              key={s.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setStyle(s.value)}
              className={cx(
                'relative flex flex-col gap-2 rounded-lg p-2.5 text-left outline-focus-ring transition-shadow duration-100 focus-visible:outline-2 focus-visible:outline-offset-2',
                on ? 'ring-2 ring-brand' : 'ring-1 ring-secondary hover:ring-primary',
              )}
            >
              <TabStyleSketch style={s.value} />
              <span className="pr-6">
                <span className="block text-sm font-semibold text-primary">{t(s.label)}</span>
                <span className="block text-xs text-tertiary">{t(s.hint)}</span>
              </span>
              {on && <CheckCircle className="absolute right-2.5 bottom-3 size-5 text-fg-brand-primary" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </Panel>
  );
}

/** Where a grid's filters sit: a dropdown from the Filters button (the default), a panel above it, or a sidebar beside it (json_config.filter_layout). */
const hourLabel = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' });

/**
 * A calendar's fields and look, all in json_config: start_field, end_field, duration_field,
 * title_field, color_field (its value is the colour), group_field, default_view, day_start, day_end.
 * Left empty, each key falls back the way CalendarView does (first date field, first text field…).
 */
export function CalendarSettingsPanel({ meta }: { meta: Meta }) {
  const config = meta.json_config ?? {};
  const text = (key: string) => (typeof config[key] === 'string' ? (config[key] as string) : '');
  const hour = (key: string) => (typeof config[key] === 'number' ? String(config[key]) : '');
  const [start, setStart] = useState(text('start_field'));
  const [end, setEnd] = useState(text('end_field'));
  const [duration, setDuration] = useState(text('duration_field'));
  const [titleField, setTitleField] = useState(text('title_field'));
  const [colorField, setColorField] = useState(text('color_field'));
  const [legendField, setLegendField] = useState(text('legend_field'));
  const [group, setGroup] = useState(text('group_field'));
  const [defaultView, setDefaultView] = useState(text('default_view'));
  const [dayStart, setDayStart] = useState(hour('day_start'));
  const [dayEnd, setDayEnd] = useState(hour('day_end'));
  const state = JSON.stringify([start, end, duration, titleField, colorField, legendField, group, defaultView, dayStart, dayEnd]);
  const [saved, setSaved] = useState(state);
  const { busy, error, run } = useSaving();
  const dirty = state !== saved;
  const params = useParams(meta.id);
  // Resizing saves through the calendar's Edit button's form, so its length field is one of the form's.
  const editForm = useActions(meta.id)?.find((a) => a.action === 'edit')?.form_meta_id ?? null;
  const formParams = useParams(editForm ?? 0);

  const fields = (params ?? []).filter((p) => p.data_type !== 'detail' && p.data_type !== 'subgrid');
  const nameOf = (p: MetaParam) => p.label_name || p.field_path;
  // A saved field that is not in the list any more stays picked (and shown as missing) rather than being dropped on Save.
  const choices = (list: MetaParam[], none: string, current = '') => [
    { value: '', label: none },
    ...list.map((p) => ({ value: p.field_path, label: nameOf(p) })),
    ...(current && !list.some((p) => p.field_path === current) ? [{ value: current, label: t('{field} (not found)', { field: current }) }] : []),
  ];
  const dates = fields.filter((p) => p.data_type === 'date' || p.data_type === 'datetime');
  const numbers = (formParams ?? []).filter((p) => (p.data_type === 'integer' || p.data_type === 'decimal') && !p.is_primary);
  const firstDate = dates[0];
  const firstText = fields.find((p) => p.is_show && !p.is_primary && p.data_type === 'string');

  const save = () =>
    run(async () => {
      await saveConfig(meta.id, {
        start_field: start || null,
        end_field: end || null,
        duration_field: duration || null,
        title_field: titleField || null,
        color_field: colorField || null,
        legend_field: colorField && legendField ? legendField : null,
        group_field: group || null,
        default_view: defaultView || null,
        day_start: dayStart === '' ? null : Number(dayStart),
        day_end: dayEnd === '' ? null : Number(dayEnd),
      });
      setSaved(state);
    });

  const hours = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => ({ value: String(from + i), label: hourLabel((from + i) % 24) }));
  const narrow = useContext(NarrowSettings);
  useAutoSave(narrow, state, dirty, () => save());

  return (
    <Panel
      bare={narrow}
      title={t('Calendar')}
      description={t('Which fields place each record on the calendar, what its bar says and its colour.')}
      actions={
        <SaveButton size="sm" isDisabled={!dirty} isLoading={busy} showTextWhileLoading onPress={save}>
          {dirty ? t('Save') : t('Saved')}
        </SaveButton>
      }
    >
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      {!params ? (
        <SkeletonSettings rows={4} />
      ) : (
        <div className={narrow ? undefined : 'divide-y divide-secondary'}>
          <SettingRow title={t('Starts')} hint={t('A date puts it on a day; a date and time also on an hour.')}>
            <NativeSelect
              aria-label={t('Starts')}
              value={start}
              onChange={(e) => setStart(e.target.value)}
              options={choices(dates, firstDate ? t('Automatic ({field})', { field: nameOf(firstDate) }) : t('Pick a date field'), start)}
            />
          </SettingRow>
          <SettingRow title={t('Ends')} hint={t('It shows on every day up to its end. Without one, only on its start day.')}>
            <NativeSelect aria-label={t('Ends')} value={end} onChange={(e) => setEnd(e.target.value)} options={choices(dates.filter((p) => p.field_path !== start), t('None'), end)} />
          </SettingRow>
          <SettingRow title={t('Length in minutes')} hint={t('A number field on the form. Resizing a bar changes it when the form has no end field.')}>
            <NativeSelect aria-label={t('Length in minutes')} value={duration} onChange={(e) => setDuration(e.target.value)} options={choices(numbers, editForm ? t('None') : t('None (needs an Edit button)'), duration)} />
          </SettingRow>
          <SettingRow title={t('Bar text')} hint={t('What each bar says.')}>
            <NativeSelect
              aria-label={t('Bar text')}
              value={titleField}
              onChange={(e) => setTitleField(e.target.value)}
              options={choices(fields, firstText ? t('Automatic ({field})', { field: nameOf(firstText) }) : t('Automatic'), titleField)}
            />
          </SettingRow>
          <SettingRow title={t('Colour by')} hint={t('Its value is the colour itself, like red or fe9a00 (e.g. a CASE … END AS color in the query); anything else is grey.')}>
            <NativeSelect aria-label={t('Colour by')} value={colorField} onChange={(e) => setColorField(e.target.value)} options={choices(fields, t('None (all grey)'), colorField)} />
          </SettingRow>
          {colorField && (
            <SettingRow title={t('Key names from')} hint={t('When the field holds colours itself, the colour key names each colour by this field, e.g. the status.')}>
              <NativeSelect aria-label={t('Key names from')} value={legendField} onChange={(e) => setLegendField(e.target.value)} options={choices(fields, t('None'), legendField)} />
            </SettingRow>
          )}
          <SettingRow title={t('Day view rows')} hint={t('A row for each value of this field, e.g. a row per stylist. Dragging a bar to another row changes it.')}>
            <NativeSelect aria-label={t('Day view rows')} value={group} onChange={(e) => setGroup(e.target.value)} options={choices(fields, t('None (one row)'), group)} />
          </SettingRow>
          <SettingRow title={t('Opens on')} hint={t('The first time; after that each person gets the view they used last.')}>
            <NativeSelect
              aria-label={t('Opens on')}
              value={defaultView}
              onChange={(e) => setDefaultView(e.target.value)}
              options={[
                { value: '', label: t('Month') + ' ' + t('(default)') },
                { value: 'week', label: t('Week') },
                { value: 'day', label: t('Day') },
              ]}
            />
          </SettingRow>
          <SettingRow title={t('Hours shown')} hint={t('In the week and day views. Records outside them widen the range.')}>
            <div className="flex items-center gap-2">
              <NativeSelect
                className="min-w-0 flex-1"
                aria-label={t('From')}
                value={dayStart}
                onChange={(e) => setDayStart(e.target.value)}
                options={[{ value: '', label: hourLabel(7) + ' ' + t('(default)') }, ...hours(0, 23).filter((h) => dayEnd === '' || Number(h.value) < Number(dayEnd))]}
              />
              <span className="text-sm text-tertiary">{t('to')}</span>
              <NativeSelect
                className="min-w-0 flex-1"
                aria-label={t('To')}
                value={dayEnd}
                onChange={(e) => setDayEnd(e.target.value)}
                options={[{ value: '', label: hourLabel(21) + ' ' + t('(default)') }, ...hours(1, 24).filter((h) => dayStart === '' || Number(h.value) > Number(dayStart))]}
              />
            </div>
          </SettingRow>
        </div>
      )}
    </Panel>
  );
}

/**
 * A map's fields, shown in json_config and kept as positions on its params: location_field (a map
 * field, "lat,lng"), title_field (the pin's tooltip), color_field (its value is the colour) and
 * legend_field. Left empty, each falls back the way MapView does (first map field, first text field).
 */
export function MapSettingsPanel({ meta }: { meta: Meta }) {
  const config = meta.json_config ?? {};
  const text = (key: string) => (typeof config[key] === 'string' ? (config[key] as string) : '');
  const [location, setLocation] = useState(text('location_field'));
  const [titleField, setTitleField] = useState(text('title_field'));
  const [colorField, setColorField] = useState(text('color_field'));
  const [legendField, setLegendField] = useState(text('legend_field'));
  const state = JSON.stringify([location, titleField, colorField, legendField]);
  const [saved, setSaved] = useState(state);
  const { busy, error, run } = useSaving();
  const dirty = state !== saved;
  const params = useParams(meta.id);

  const fields = (params ?? []).filter((p) => p.data_type !== 'detail' && p.data_type !== 'subgrid');
  const nameOf = (p: MetaParam) => p.label_name || p.field_path;
  // A saved field that is not in the list any more stays picked (and shown as missing) rather than being dropped on Save.
  const choices = (list: MetaParam[], none: string, current = '') => [
    { value: '', label: none },
    ...list.map((p) => ({ value: p.field_path, label: nameOf(p) })),
    ...(current && !list.some((p) => p.field_path === current) ? [{ value: current, label: t('{field} (not found)', { field: current }) }] : []),
  ];
  const places = fields.filter((p) => p.data_type === 'map');
  const firstPlace = places[0];
  const firstText = fields.find((p) => p.is_show && !p.is_primary && p.data_type === 'string');

  const save = () =>
    run(async () => {
      await saveConfig(meta.id, {
        location_field: location || null,
        title_field: titleField || null,
        color_field: colorField || null,
        legend_field: colorField && legendField ? legendField : null,
      });
      setSaved(state);
    });

  const narrow = useContext(NarrowSettings);
  useAutoSave(narrow, state, dirty, () => save());

  return (
    <Panel
      bare={narrow}
      title={t('Map')}
      description={t('Which field places each record on the map, what its pin says and its colour.')}
      actions={
        <SaveButton size="sm" isDisabled={!dirty} isLoading={busy} showTextWhileLoading onPress={save}>
          {dirty ? t('Save') : t('Saved')}
        </SaveButton>
      }
    >
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      {!params ? (
        <SkeletonSettings rows={3} />
      ) : (
        <div className={narrow ? undefined : 'divide-y divide-secondary'}>
          <SettingRow title={t('Place')} hint={t('A map field ("latitude,longitude"). Records without one are left off the map.')}>
            <NativeSelect
              aria-label={t('Place')}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              options={choices(places, firstPlace ? t('Automatic ({field})', { field: nameOf(firstPlace) }) : t('Pick a map field'), location)}
            />
          </SettingRow>
          <SettingRow title={t('Pin text')} hint={t('What a pin says when the pointer is on it.')}>
            <NativeSelect
              aria-label={t('Pin text')}
              value={titleField}
              onChange={(e) => setTitleField(e.target.value)}
              options={choices(fields, firstText ? t('Automatic ({field})', { field: nameOf(firstText) }) : t('Automatic'), titleField)}
            />
          </SettingRow>
          <SettingRow title={t('Colour by')} hint={t('Its value is the colour itself, like red or fe9a00 (e.g. a CASE … END AS color in the query); anything else is grey.')}>
            <NativeSelect aria-label={t('Colour by')} value={colorField} onChange={(e) => setColorField(e.target.value)} options={choices(fields, t('None (brand colour)'), colorField)} />
          </SettingRow>
          {colorField && (
            <SettingRow title={t('Key names from')} hint={t('When the field holds colours itself, the colour key names each colour by this field, e.g. the status.')}>
              <NativeSelect aria-label={t('Key names from')} value={legendField} onChange={(e) => setLegendField(e.target.value)} options={choices(fields, t('None'), legendField)} />
            </SettingRow>
          )}
        </div>
      )}
    </Panel>
  );
}

export function GridFilterLayoutPanel({ meta }: { meta: Meta }) {
  const params = useParams(meta.id);
  const [layout, setLayout] = useState(FILTER_LAYOUTS.some((l) => l.value === meta.json_config?.filter_layout) ? String(meta.json_config?.filter_layout) : 'dropdown');
  const [saved, setSaved] = useState(layout);
  const { busy, error, run } = useSaving();
  const filters = (params ?? []).filter((p) => p.is_criteria);
  // A narrow side panel: only where the filters sit, a row each, saved as it's picked.
  const narrow = useContext(NarrowSettings);
  const held = usePendingSave(
    useId(),
    narrow && layout !== saved,
    () =>
      run(async () => {
        await saveConfig(meta.id, { filter_layout: layout });
        setSaved(layout);
      }),
    layout,
  );
  if (narrow) {
    const pick = (value: string) => {
      setLayout(value);
      if (value !== saved && !held)
        void run(async () => {
          await saveConfig(meta.id, { filter_layout: value });
          setSaved(value);
        });
    };
    return (
      <div className="space-y-3">
        {error && <Alert>{error}</Alert>}
        <div role="radiogroup" aria-label={t('Where the filters sit')} className="divide-y divide-secondary overflow-hidden rounded-lg ring-1 ring-secondary">
          {FILTER_LAYOUTS.map((l) => {
            const on = layout === l.value;
            return (
              <button
                key={l.value}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={busy}
                onClick={() => pick(l.value)}
                title={t(l.hint)}
                className={cx(
                  'flex w-full items-center gap-3 px-3 py-2.5 text-left outline-focus-ring focus-visible:outline-2 focus-visible:-outline-offset-2',
                  on ? 'bg-brand-primary_alt' : 'hover:bg-primary_hover',
                )}
              >
                <span className="w-16 shrink-0">
                  <FilterLayoutSketch layout={l.value} />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-primary">{t(l.label)}</span>
                {on && <CheckCircle className="size-5 shrink-0 text-fg-brand-primary" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <Panel
      title={t('Filters')}
      description={t('Which fields filter the grid, and where the filters sit.')}
      actions={
        <SaveButton
          size="sm"
          isDisabled={layout === saved}
          isLoading={busy}
          showTextWhileLoading
          onPress={() =>
            run(async () => {
              await saveConfig(meta.id, { filter_layout: layout });
              setSaved(layout);
            })
          }
        >
          {layout === saved ? t('Saved') : t('Save')}
        </SaveButton>
      }
    >
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="divide-y divide-secondary">
        <SettingRow title={t('Filter fields')} hint={t('The fields with “Use as filter” turned on, under Columns.')}>
          {!params ? (
            <div aria-busy="true" className="h-6 w-48 animate-pulse rounded-md bg-secondary motion-reduce:animate-none" />
          ) : filters.length ? (
            <div className="flex flex-wrap gap-1.5">
              {filters.map((p) => (
                <span key={p.id} className="rounded-md bg-primary px-2 py-0.5 text-xs font-medium text-secondary ring-1 ring-secondary ring-inset">
                  {p.label_name || p.field_path}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-sm text-tertiary">{t('None yet: turn on “Use as filter” under Columns.')}</p>
          )}
          <Link to="?section=main" className="inline-block text-sm font-semibold text-brand-secondary hover:text-brand-secondary_hover">
            {t('Change under Columns')}
          </Link>
        </SettingRow>
        <SettingRow title={t('Where the filters sit')} hint={t('Each person sees the filters the same way.')} wide>
          <div role="radiogroup" aria-label={t('Where the filters sit')} className="grid gap-3 sm:grid-cols-3">
            {FILTER_LAYOUTS.map((l) => {
              const on = layout === l.value;
              return (
                <button
                  key={l.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setLayout(l.value)}
                  className={cx(
                    'relative flex flex-col gap-2 rounded-lg p-2.5 text-left outline-focus-ring transition-shadow duration-100 focus-visible:outline-2 focus-visible:outline-offset-2',
                    on ? 'ring-2 ring-brand' : 'ring-1 ring-secondary hover:ring-primary',
                  )}
                >
                  <FilterLayoutSketch layout={l.value} />
                  <span className="pr-6">
                    <span className="block text-sm font-semibold text-primary">{t(l.label)}</span>
                    <span className="block text-xs text-tertiary">{t(l.hint)}</span>
                  </span>
                  {on && <CheckCircle className="absolute right-2.5 bottom-3 size-5 text-fg-brand-primary" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </SettingRow>
      </div>
    </Panel>
  );
}

const POSITION_LABELS: Partial<Record<FieldPosition, string>> = {
  start: 'Start date',
  end: 'End date',
  title: 'Bar title',
  group: 'Row group',
  detail: 'Detail under the title',
  color: 'Bar colour',
  progress: 'Progress (0–100)',
};

/**
 * What each of a gantt's fields is on the timeline (meta_params.position): start, end, title…
 * One field each: picking a position for one takes it from the field that had it. Saved as chosen.
 */
export function GanttFieldsPanel({ meta }: { meta: Meta }) {
  const [params, setParams] = useState<MetaParam[] | null>(null);
  const { busy, error, run } = useSaving();
  useEffect(() => {
    metaApi.params(meta.id).then(setParams, () => setParams([]));
  }, [meta.id]);

  const fields = (params ?? []).filter((p) => p.main_meta_id === meta.id && !p.parent_id);
  const place = (param: MetaParam, position: FieldPosition | null) =>
    run(async () => {
      await metaApi.updateParam(param.id, { position });
      setParams((all) => (all ?? []).map((p) => (p.id === param.id ? { ...p, position } : position && p.position === position ? { ...p, position: null } : p)));
      clearRenderCache();
    });
  const missing = (['start', 'title'] as FieldPosition[]).filter((pos) => !fields.some((p) => p.position === pos));

  return (
    <div className="max-w-xl">
      <p className="text-sm text-tertiary">{t('Pick what each field is on the timeline. Each position is one field’s; picking it again moves it.')}</p>
      {error && (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      )}
      {params && missing.length > 0 && (
        <div className="mt-3">
          <Alert>{t('Still to pick: {names}.', { names: missing.map((pos) => t(POSITION_LABELS[pos] ?? pos)).join(', ') })}</Alert>
        </div>
      )}
      {!params ? (
        <SkeletonSettings rows={2} className="mt-3" />
      ) : fields.length === 0 ? (
        <p className="mt-3 text-sm text-tertiary">{t('Add its fields first.')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-secondary rounded-lg ring-1 ring-secondary">
          {fields.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-sm text-primary">
                {p.label_name || p.param_name}
                <span className="ml-2 font-mono text-xs text-quaternary">{p.field_path}</span>
              </span>
              <NativeSelect
                aria-label={t('Position of {field}', { field: p.label_name || p.param_name })}
                size="sm"
                className="w-52"
                disabled={busy}
                value={p.position ?? ''}
                onChange={(e) => void place(p, (e.target.value || null) as FieldPosition | null)}
                options={[{ value: '', label: t('Not on the timeline') }, ...GANTT_POSITIONS.map((pos) => ({ value: pos, label: t(POSITION_LABELS[pos] ?? pos) }))]}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * How a grid's table looks: a # column (json_config.row_numbers), how many leading columns
 * stay in view when it scrolls sideways (json_config.frozen_columns), and a fixed size in px
 * (json_config.height, width) that its rows scroll inside, both ways.
 */
export function GridColumnsPanel({ meta }: { meta: Meta }) {
  const config = meta.json_config ?? {};
  const [rowNumbers, setRowNumbers] = useState(config.row_numbers === true);
  const [rowActions, setRowActions] = useState(config.row_actions === true);
  const [rowHeight, setRowHeight] = useState<RowHeight>(rowHeightOf(config));
  const [frozen, setFrozen] = useState(config.frozen_columns ? String(config.frozen_columns) : '0');
  const [height, setHeight] = useState(config.height ? String(config.height) : '');
  const [width, setWidth] = useState(config.width ? String(config.width) : '');
  // Paging: on unless json_config.pagination is false; the page sizes offered and the one it opens with.
  const [paged, setPaged] = useState(config.pagination !== false);
  const [pageSizes, setPageSizes] = useState<number[]>(() => gridPagingOf({ ...config, pagination: true }).sizes);
  const [pageSize, setPageSize] = useState(() => gridPagingOf({ ...config, pagination: true }).size);
  const openSize = pageSizes.includes(pageSize) ? pageSize : pageSizes[0];
  const state = JSON.stringify([rowNumbers, rowActions, rowHeight, frozen, height, width, paged, pageSizes, openSize]);
  const [saved, setSaved] = useState(state);
  const { busy, error, run } = useSaving();
  const dirty = state !== saved;
  const px = (v: string) => (Number(v) > 0 ? Math.round(Number(v)) : null);
  const params = useParams(meta.id);
  const count = params ? visibleParams(params).length : 0;
  const nested = (params ?? []).filter((p) => p.data_type === 'subgrid' && p.json_config?.display === 'nested').length;

  const save = () =>
    run(async () => {
      await saveConfig(meta.id, {
        row_numbers: rowNumbers,
        row_actions: rowActions || null,
        row_height: rowHeight === DEFAULT_ROW_HEIGHT ? null : rowHeight,
        frozen_columns: Number(frozen) || null,
        height: px(height),
        width: px(width),
        // The defaults are saved as null, so the config only holds what was changed.
        pagination: paged ? null : false,
        page_sizes: JSON.stringify(pageSizes) === JSON.stringify(DEFAULT_PAGE_SIZES) ? null : pageSizes,
        page_size: openSize === pageSizes[0] ? null : openSize,
      });
      setSaved(state);
    });
  const narrow = useContext(NarrowSettings);
  useAutoSave(narrow, state, dirty, () => save());

  return (
    <Panel
      bare={narrow}
      title={t('Layout')}
      description={`${t('How the grid shows its records, and its size.')} ${nested ? t('Rows open their nested subgrid.') : t('To open a subgrid inside each row, give it {code}.', { code: '{ "display": "nested" }' })}`}
      actions={
        <SaveButton size="sm" isDisabled={!dirty} isLoading={busy} showTextWhileLoading onPress={save}>
          {dirty ? t('Save') : t('Saved')}
        </SaveButton>
      }
    >
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="divide-y divide-secondary">
        <LayoutGroup on={narrow}>
        <SettingRow title={t('Row numbers')} hint={t('A # column counting rows.')}>
          <Toggle aria-label={t('Row numbers')} label={rowNumbers ? t('Shown') : t('Hidden')} isSelected={rowNumbers} onChange={setRowNumbers} />
        </SettingRow>
        <SettingRow title={t('Row height')} hint={t('How tall each row of the table is.')}>
          <NativeSelect
            aria-label={t('Row height')}
            value={rowHeight}
            onChange={(e) => setRowHeight(e.target.value as RowHeight)}
            options={(Object.keys(ROW_HEIGHT_LABELS) as RowHeight[]).map((h) => ({ value: h, label: t(ROW_HEIGHT_LABELS[h]) }))}
          />
        </SettingRow>
        <SettingRow title={t('Row actions')} hint={t('Buttons at the end of each row. Off: the same actions stay in the right-click menu.')}>
          <Toggle aria-label={t('Row actions')} label={rowActions ? t('Shown') : t('Hidden')} isSelected={rowActions} onChange={setRowActions} />
        </SettingRow>
        </LayoutGroup>
        <LayoutGroup on={narrow}>
        <SettingRow title={t('Frozen columns')} hint={t('Stay in view when the table scrolls sideways.')}>
          <NativeSelect
            aria-label={t('Frozen columns')}
            value={frozen}
            onChange={(e) => setFrozen(e.target.value)}
            options={[{ value: '0', label: t('None') }, ...Array.from({ length: Math.min(count, 5) }, (_, i) => ({ value: String(i + 1), label: t('First {n}', { n: i + 1 }) }))]}
          />
        </SettingRow>
        <SettingRow title={t('Size')} hint={t('Empty fits the window.')}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label={t('Height (px)')} type="number" placeholder={t('Fits the window')} value={height} onChange={setHeight} />
            <Input label={t('Width (px)')} type="number" placeholder={t('Fills the page')} value={width} onChange={setWidth} />
          </div>
        </SettingRow>
        </LayoutGroup>
        <LayoutGroup on={narrow}>
        <SettingRow title={t('Pagination')} hint={t('Off: every record on one page, up to {max}.', { max: NO_PAGES_MAX.toLocaleString() })}>
          <Toggle aria-label={t('Pagination')} label={paged ? t('On') : t('Off')} isSelected={paged} onChange={setPaged} />
        </SettingRow>
        {paged && (
          <>
            <SettingRow title={t('Page sizes')} hint={t('The choices in the page size picker. Only one: no picker.')}>
              <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1">
                {PAGE_SIZE_CHOICES.map((n) => (
                  <Checkbox
                    key={n}
                    label={String(n)}
                    // The last one can't be taken away: a grid always has a page size.
                    isDisabled={pageSizes.length === 1 && pageSizes.includes(n)}
                    isSelected={pageSizes.includes(n)}
                    onChange={(on) => setPageSizes((current) => (on ? [...current, n].sort((a, b) => a - b) : current.filter((x) => x !== n)))}
                  />
                ))}
              </div>
            </SettingRow>
            <SettingRow title={t('Rows per page')} hint={t('How many records a page shows when the grid opens.')}>
              <NativeSelect
                aria-label={t('Rows per page')}
                value={String(openSize)}
                onChange={(e) => setPageSize(Number(e.target.value))}
                options={pageSizes.map((n) => ({ value: String(n), label: String(n) }))}
              />
            </SettingRow>
          </>
        )}
        </LayoutGroup>
      </div>
    </Panel>
  );
}

/** Rows that share one block between dividers in the narrow panel; elsewhere just the rows. */
function LayoutGroup({ on, children }: { on: boolean; children: ReactNode }) {
  return on ? <div className="py-4 first:pt-0 last:pb-0">{children}</div> : <>{children}</>;
}

/**
 * A form's buttons besides Save: Save and add (json_config.save_and_add, on unless false),
 * Remove duplicates (json_config.remove_duplicates: a new record matching every is_unique field updates that one)
 * and Save and print, with the report that prints the saved record (json_config.print_meta_id,
 * kept as a print link in meta_meta_map).
 */
export function FormSettingsPanel({ meta, options }: { meta: Meta; options: MetaOption[] }) {
  const config = meta.json_config ?? {};
  const [printId, setPrintId] = useState(typeof config.print_meta_id === 'number' ? String(config.print_meta_id) : '');
  const [saveAndAdd, setSaveAndAdd] = useState(config.save_and_add !== false);
  const [layout, setLayout] = useState(typeof config.layout === 'string' ? config.layout : '');
  const [dedupe, setDedupe] = useState(config.remove_duplicates === true);
  const [saved, setSaved] = useState(() => JSON.stringify([printId, saveAndAdd, layout, dedupe]));
  // A canvas of this form shows the layout as soon as it is picked.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(FORM_LAYOUT_EVENT, { detail: { metaId: meta.id, layout } }));
  }, [meta.id, layout]);
  const { busy, error, run } = useSaving();
  const dirty = JSON.stringify([printId, saveAndAdd, layout, dedupe]) !== saved;
  const reports = options.filter((o) => o.type === 'report');
  const formState = JSON.stringify([printId, saveAndAdd, layout, dedupe]);
  const narrow = useContext(NarrowSettings);
  useAutoSave(narrow, formState, dirty, () =>
    run(async () => {
      await saveConfig(meta.id, { print_meta_id: printId ? Number(printId) : null, save_and_add: saveAndAdd, remove_duplicates: dedupe, layout: layout || null });
      setSaved(formState);
    }),
  );

  return (
    <Panel
      bare={narrow}
      title={t('Layout and buttons')}
      description={t('Field layout and extra buttons.')}
      actions={
        <SaveButton
          size="sm"
          isDisabled={!dirty}
          isLoading={busy}
          showTextWhileLoading
          onPress={() =>
            run(async () => {
              await saveConfig(meta.id, { print_meta_id: printId ? Number(printId) : null, save_and_add: saveAndAdd, remove_duplicates: dedupe, layout: layout || null });
              setSaved(JSON.stringify([printId, saveAndAdd, layout, dedupe]));
            })
          }
        >
          {dirty ? t('Save settings') : t('Saved')}
        </SaveButton>
      }
    >
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className={narrow ? undefined : 'divide-y divide-secondary'}>
        <SettingRow title={t('Layout')} hint={t('Groups fields by their Group setting.')}>
          {narrow ? (
            <ChoiceRows label={t('Layout')} value={layout} onPick={setLayout} options={FORM_LAYOUTS} />
          ) : (
            <NativeSelect aria-label={t('Layout')} value={layout} onChange={(e) => setLayout(e.target.value)} options={FORM_LAYOUTS.map((o) => ({ value: o.value, label: t(o.label) }))} />
          )}
        </SettingRow>
        <SettingRow title={t('Save and add')} hint={t('Shown in dialogs and when editing a record.')}>
          <Toggle label={t('Show Save and add')} isSelected={saveAndAdd} onChange={setSaveAndAdd} />
        </SettingRow>
        <SettingRow title={t('Remove duplicates')} hint={t('A new record whose unique fields all match one already there updates that one instead.')}>
          <Toggle label={t('Update the matching record')} isSelected={dedupe} onChange={setDedupe} />
        </SettingRow>
        <SettingRow title={t('Save and print')} hint={reports.length ? t('The report it prints. None: no button.') : t('Make a report meta on this table first.')}>
          <MetaLookupField aria-label={t('Print with')} placeholder={t('No printing')} value={printId} onChange={setPrintId} items={metaChoices(reports)} />
        </SettingRow>
      </div>
    </Panel>
  );
}

/** Sent on window when a form's layout is picked in its settings (detail: metaId, layout), so a canvas shows it before Save. */
export const FORM_LAYOUT_EVENT = 'form-layout-picked';

const FORM_LAYOUTS = [
  { value: '', label: 'One page, no groups' },
  { value: 'sections', label: 'Sections: groups one under another' },
  { value: 'tabs', label: 'Tabs: one group at a time' },
  { value: 'sidebar', label: 'Sidebar: groups listed at the side, one shown at a time' },
  { value: 'wizard', label: 'Wizard: steps with Back and Next' },
];

/** Choices as a list of rows, for a narrow column: "Name: what it does" shows only the name (the rest on hover). */
function ChoiceRows({ label, value, onPick, options }: { label: string; value: string; onPick: (value: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div role="radiogroup" aria-label={label} className="divide-y divide-secondary overflow-hidden rounded-lg ring-1 ring-secondary">
      {options.map((o) => {
        const on = value === o.value;
        const [name, ...rest] = t(o.label).split(': ');
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onPick(o.value)}
            title={rest.length ? rest.join(': ') : undefined}
            className={cx(
              'flex w-full items-center gap-3 px-3 py-2.5 text-left outline-focus-ring focus-visible:outline-2 focus-visible:-outline-offset-2',
              on ? 'bg-brand-primary_alt' : 'hover:bg-primary_hover',
            )}
          >
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-primary">{name}</span>
            {on && <CheckCircle className="size-5 shrink-0 text-fg-brand-primary" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}

/** A small drawing of a menu style: the menu on the left, the screen on the right. */
function MenuStyleSketch({ style, side }: { style: MenuStyle; side: MenuSide }) {
  if (style === 'header') {
    // The header: logo, a long search and the user across the top; a few icons down the left.
    return (
      <div aria-hidden="true" className="flex h-16 flex-col overflow-hidden rounded-md bg-secondary ring-1 ring-secondary">
        <div className="flex items-center gap-1.5 border-b border-secondary bg-primary px-1.5 py-1">
          <span className="size-1.5 rounded-xs bg-brand-solid" />
          <span className="h-1.5 flex-1 rounded-full ring-1 ring-secondary" />
          <span className="size-1.5 rounded-full bg-quaternary" />
        </div>
        <div className="flex flex-1">
          <div className="m-1 flex w-4 flex-col items-center justify-center gap-1 self-center rounded-md bg-primary py-1 shadow-sm ring-1 ring-secondary">
            {[0, 1, 2].map((i) => (
              <span key={i} className="size-1 rounded-full bg-quaternary" />
            ))}
          </div>
          <div className="flex-1 p-1.5 pl-0.5">
            <span className="block h-full rounded-sm bg-primary ring-1 ring-secondary" />
          </div>
        </div>
      </div>
    );
  }
  const onRight = side === 'right' && style !== 'topbar';
  return (
    <div
      aria-hidden="true"
      className={cx('flex h-16 overflow-hidden rounded-md ring-1 ring-secondary', style === 'inset' ? 'bg-tertiary' : 'bg-secondary', style === 'topbar' && 'flex-col', onRight && 'flex-row-reverse')}
    >
      <div
        className={cx(
          style === 'topbar' ? 'flex items-center gap-1.5 border-b border-secondary bg-primary px-1.5 py-1' : cx('flex flex-col gap-1 p-1.5', style === 'compact' ? 'w-6' : 'w-1/3'),
          style === 'classic' && (onRight ? 'border-l' : 'border-r'),
          style === 'classic' && 'border-secondary bg-primary',
          style === 'floating' && 'm-1 rounded-md bg-primary shadow-sm ring-1 ring-secondary',
          style === 'compact' && 'm-1 self-center rounded-md bg-primary shadow-sm ring-1 ring-secondary',
          style === 'dark' && 'bg-gray-900',
        )}
      >
        {[0, 1, 2].map((i) => (
          <span key={i} className={cx('h-1 rounded-full', style === 'dark' ? 'bg-gray-600' : 'bg-quaternary', style === 'topbar' ? 'w-4' : i === 0 ? 'w-3/4' : 'w-1/2')} />
        ))}
      </div>
      <div className={cx('flex-1 p-1.5', style === 'inset' && 'my-1 rounded-md bg-secondary ring-1 ring-secondary', style === 'inset' && (onRight ? 'ml-1' : 'mr-1'))}>
        <span className="block h-full rounded-sm bg-primary ring-1 ring-secondary" />
      </div>
    </div>
  );
}

/** A small drawing of a menu style meta, from its settings. */
function MenuSettingsSketch({ settings, side }: { settings: MenuSettings; side: MenuSide }) {
  const onRight = side === 'right';
  const { dark, glass, vars } = menuSurface(settings);
  return (
    <div
      aria-hidden="true"
      style={vars as React.CSSProperties}
      className={cx(
        'flex h-16 overflow-hidden rounded-md ring-1 ring-secondary',
        settings.backdrop ? '[background:var(--menu-backdrop)]' : settings.frame ? '[background:var(--menu-fill)]' : 'bg-secondary',
        onRight && 'flex-row-reverse',
      )}
    >
      <div
        className={cx(
          'flex w-1/3 flex-col gap-1 p-1.5',
          (!settings.frame || glass) && '[background:var(--menu-fill)]',
          glass && 'menu-glass',
          dark && 'dark-mode',
          settings.gap > 0 && 'm-1 rounded-md',
          settings.edge === 'line' && (onRight ? 'border-l border-secondary' : 'border-r border-secondary'),
          settings.edge === 'shadow' && 'shadow-sm ring-1 ring-secondary',
        )}
      >
        {[0, 1, 2].map((i) => (
          <span key={i} className={cx('h-1 rounded-full', dark ? 'bg-white/40' : 'bg-quaternary', i === 0 ? 'w-3/4' : 'w-1/2')} />
        ))}
      </div>
      <div className={cx('flex-1 p-1.5', settings.frame && 'my-1 rounded-md bg-secondary ring-1 ring-secondary', settings.frame && (onRight ? 'ml-1' : 'mr-1'))}>
        <span className="block h-full rounded-sm bg-primary ring-1 ring-secondary" />
      </div>
    </div>
  );
}

/**
 * A link app (json_config.path): opening it goes straight to a page of this app, such as
 * /projects, with no menu of its own. Empty: the app opens its menu as usual.
 */
export function AppLinkPanel({ meta }: { meta: Meta }) {
  const narrow = useContext(NarrowSettings);
  const start = typeof meta.json_config?.path === 'string' ? meta.json_config.path : '';
  const [path, setPath] = useState(start);
  const [saved, setSaved] = useState(start);
  const { busy, error, run } = useSaving();
  const value = path.trim();
  const problem = value && (!value.startsWith('/') || value.startsWith('//')) ? t('Start it with /, like /projects.') : null;
  const dirty = value !== saved && !problem;
  const save = () =>
    run(async () => {
      await saveConfig(meta.id, { path: value || null });
      setSaved(value);
    });
  useAutoSave(narrow, value, dirty, save);

  return (
    <Panel
      bare={narrow}
      title={t('Opens')}
      description={t('An app can open a page straight away instead of its menu.')}
      actions={
        <SaveButton size="sm" isDisabled={!dirty} isLoading={busy} showTextWhileLoading onPress={save}>
          {dirty ? t('Save settings') : t('Saved')}
        </SaveButton>
      }
    >
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <SettingRow title={t('Link')} hint={t('A page of this app, like /projects. Empty: the app opens its menu.')}>
        <Input aria-label={t('Link')} placeholder="/projects" value={path} onChange={setPath} isInvalid={!!problem} hint={problem ?? undefined} />
      </SettingRow>
    </Panel>
  );
}

/**
 * An app's menu: a built-in style (json_config.menu_style) or a menu style meta
 * (menu_style_meta_id), and its side (menu_side), saved as soon as they are picked.
 */
export function AppSettingsPanel({ meta }: { meta: Meta }) {
  const narrow = useContext(NarrowSettings);
  const [style, setStyle] = useState<MenuStyle>(menuStyleOf(meta.json_config?.menu_style));
  const [customId, setCustomId] = useState<number | null>(Number(meta.json_config?.menu_style_meta_id) || null);
  const [side, setSide] = useState<MenuSide>(menuSideOf(meta.json_config?.menu_side));
  const customStyles = useMenuStyles();
  const { busy, error, run } = useSaving();
  // A picked style that is gone or turned off shows as the built-in the app falls back to.
  const custom = customStyles?.find((s) => s.id === customId) ?? null;
  // On the project page a pick waits for its Save button, then goes in one change.
  const picked = JSON.stringify({ style, customId, side });
  const [savedPick, setSavedPick] = useState(picked);
  const held = usePendingSave(
    useId(),
    narrow && picked !== savedPick,
    () =>
      run(async () => {
        await saveConfig(meta.id, {
          menu_style: customId || style === 'classic' ? null : style,
          menu_style_meta_id: customId,
          menu_side: side === 'right' ? 'right' : null,
        });
        setSavedPick(picked);
      }),
    picked,
  );

  const pickCustom = (id: number) => {
    const before = { style, customId };
    setStyle('classic');
    setCustomId(id);
    if (held) return;
    void run(async () => {
      try {
        await saveConfig(meta.id, { menu_style: null, menu_style_meta_id: id });
      } catch (err) {
        setStyle(before.style);
        setCustomId(before.customId);
        throw err;
      }
    });
  };

  const pickSide = (next: MenuSide) => {
    const before = side;
    setSide(next);
    if (held) return;
    void run(async () => {
      try {
        await saveConfig(meta.id, { menu_side: next === 'right' ? 'right' : null });
      } catch (err) {
        setSide(before);
        throw err;
      }
    });
  };

  const pick = (next: MenuStyle) => {
    const before = { style, customId };
    setStyle(next);
    setCustomId(null);
    if (held) return;
    void run(async () => {
      try {
        await saveConfig(meta.id, { menu_style: next === 'classic' ? null : next, menu_style_meta_id: null });
      } catch (err) {
        setStyle(before.style);
        setCustomId(before.customId);
        throw err;
      }
    });
  };
  const card = (on: boolean) =>
    cx(
      'flex flex-col gap-2 rounded-lg p-2.5 text-left outline-focus-ring transition-shadow duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-wait',
      on ? 'ring-2 ring-brand' : 'ring-1 ring-secondary hover:ring-primary',
    );

  return (
    <Panel bare={narrow} title={t('App menu')} description={t('Where the menu sits. Phones use the top bar.')}>
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="divide-y divide-secondary">
        <SettingRow title={t('Menu style')} hint={customStyles?.length === 0 ? t('Saved when picked. Add a Menu style meta for your own.') : t('Saved as soon as you pick one.')} wide>
          <div role="radiogroup" aria-label={t('Menu style')} className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
            {MENU_STYLES.map((m) => {
              const on = !custom && style === m.id;
              return (
                <button key={m.id} type="button" role="radio" aria-checked={on} disabled={busy} onClick={() => !on && pick(m.id)} className={card(on)}>
                  <MenuStyleSketch style={m.id} side={side} />
                  <span>
                    <span className="block text-sm font-semibold text-primary">{t(m.name)}</span>
                    <span className="block text-xs text-tertiary">{t(m.hint)}</span>
                  </span>
                </button>
              );
            })}
            {customStyles?.map((s) => {
              const on = custom?.id === s.id;
              return (
                <button key={s.id} type="button" role="radio" aria-checked={on} disabled={busy} onClick={() => !on && pickCustom(s.id)} className={card(on)}>
                  <MenuSettingsSketch settings={s.menu} side={side} />
                  <span>
                    <span className="block text-sm font-semibold text-primary">{s.name}</span>
                    <span className="block text-xs text-tertiary">{t('Your own menu style.')}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </SettingRow>
        {(custom || (style !== 'topbar' && style !== 'header')) && (
          <SettingRow title={t('Menu side')} hint={t('Which side of the screens the menu sits on.')}>
            <ButtonGroup
              size="sm"
              aria-label={t('Menu side')}
              selectionMode="single"
              disallowEmptySelection
              isDisabled={busy}
              selectedKeys={[side]}
              onSelectionChange={(keys) => pickSide([...keys][0] === 'right' ? 'right' : 'left')}
            >
              <ButtonGroupItem id="left">{t('Left')}</ButtonGroupItem>
              <ButtonGroupItem id="right">{t('Right')}</ButtonGroupItem>
            </ButtonGroup>
          </SettingRow>
        )}
      </div>
    </Panel>
  );
}

/** A package id to start from, made from the app's code: mn.wand.assets_app. */
const packageIdFor = (code: string) =>
  `mn.wand.${
    code
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/^[^a-z]+/, '') || 'app'
  }`;

/**
 * An app's pictures, each the Wand mark until one is uploaded: its icon, its brand (the logo
 * inside the app and on its tile, metas.image_path), and its card cover (metas.cover_path).
 */
export function AppPicturePanel({ meta }: { meta: Meta }) {
  const narrow = useContext(NarrowSettings);
  const [config, setConfig] = useState<Record<string, unknown>>(meta.json_config ?? {});
  const [paths, setPaths] = useState<AppImagePaths>({ image_path: meta.image_path ?? null, cover_path: meta.cover_path ?? null, background_path: null });
  const [busy, setBusy] = useState<AppImageKind | null>(null);
  const [error, setError] = useState<string | null>(null);

  const change = async (kind: AppImageKind, work: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await work();
      clearRenderCache();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('The picture could not be saved.'));
    } finally {
      setBusy(null);
    }
  };
  const upload = (kind: AppImageKind, file: File) => change(kind, async () => setPaths(await appImageApi.upload(meta.id, file, kind)));
  const remove = (kind: AppImageKind) => change(kind, async () => setPaths(await appImageApi.remove(meta.id, kind)));

  // Where each picture shows (on unless turned off).
  const toggle = (kind: AppImageKind, on: boolean) =>
    change(kind, async () => {
      const key = `show_${kind}`;
      await saveConfig(meta.id, { [key]: on ? null : false });
      setConfig({ ...config, [key]: on ? null : false });
    });

  return (
    <Panel bare={narrow} title={t('Pictures')} description={t('The app’s logo and its card cover. The background behind its screens comes with its menu style.')}>
      <div className="divide-y divide-secondary">
        <AppPictureRow
          kind="icon"
          title={t('Icon')}
          hint={t('Square. None: the Wand logo.')}
          preview={(faded) => <AppImage app={paths} variant="icon" className={cx('size-16 shrink-0 rounded-xl ring-1 ring-secondary transition-opacity', faded && 'opacity-35')} />}
          has={!!paths.image_path}
          shown={config.show_icon !== false}
          busy={busy}
          onUpload={upload}
          onRemove={remove}
          onToggle={toggle}
        />
        <AppPictureRow
          kind="cover"
          title={t('Cover')}
          hint={t('Wide, about 16 × 7.')}
          preview={(faded) => (
            <AppImage app={paths} variant="cover" className={cx('aspect-[16/7] w-full max-w-xs shrink-0 rounded-xl ring-1 ring-secondary transition-opacity', faded && 'opacity-35')} />
          )}
          has={!!paths.cover_path}
          shown={config.show_cover !== false}
          busy={busy}
          onUpload={upload}
          onRemove={remove}
          onToggle={toggle}
        />
      </div>
      <p className="mt-3 text-sm text-tertiary">{t('A PNG, JPG or WebP up to 5 MB each, cut to fit.')}</p>
      {error && <p className="mt-2 text-sm text-error-primary">{error}</p>}
    </Panel>
  );
}

/** One of an app's pictures: its preview, Upload/Replace and Remove, and whether it shows. */
function AppPictureRow({
  kind,
  title,
  hint,
  preview,
  has,
  shown,
  busy,
  onUpload,
  onRemove,
  onToggle,
}: {
  kind: AppImageKind;
  title: string;
  hint: string;
  preview: (faded: boolean) => ReactNode;
  has: boolean;
  shown: boolean;
  busy: AppImageKind | null;
  onUpload: (kind: AppImageKind, file: File) => void;
  onRemove: (kind: AppImageKind) => void;
  onToggle: (kind: AppImageKind, on: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const pick = (file: File | undefined) => {
    if (input.current) input.current.value = '';
    if (file) onUpload(kind, file);
  };

  return (
    <SettingRow title={title} hint={hint}>
      {/* Faded while switched off. */}
      {preview(!shown)}
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" color="secondary" iconLeading={Upload01} isLoading={busy === kind} showTextWhileLoading isDisabled={!!busy && busy !== kind} onPress={() => input.current?.click()}>
          {has ? t('Replace') : t('Upload')}
        </Button>
        {has && (
          <Button size="sm" color="tertiary" isDisabled={!!busy} onPress={() => onRemove(kind)}>
            {t('Remove')}
          </Button>
        )}
      </div>
      <Toggle label={t('Show it')} isSelected={shown} isDisabled={!!busy} onChange={(on) => onToggle(kind, on)} />
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label={t('{name} file', { name: title })} onChange={(e) => pick(e.target.files?.[0])} />
    </SettingRow>
  );
}

/**
 * Where this meta is used: the fields, buttons, settings, process steps, links, page widgets and
 * schedules that point at it, so it can be changed or removed knowing what it touches.
 */
/**
 * Export: a file with this meta and everything defined with it, to import in another
 * installation of the app. Records are not included.
 */
export function MetaExportPanel({ meta }: { meta: Meta }) {
  const [withUsed, setWithUsed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      await metaApi.exportFile([meta.id], withUsed);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('The meta could not be exported.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel
      title={t('Export')}
      description={t('A file with {name} and its parts, without records.', { name: meta.name })}
      actions={
        <Button size="sm" iconLeading={Download01} isLoading={busy} showTextWhileLoading onPress={download}>
          {t('Export')}
        </Button>
      }
    >
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="divide-y divide-secondary">
        <SettingRow title={t('Also the metas it uses')} hint={t('Lookups, opened forms, linked metas and what they use.')}>
          <Toggle aria-label={t('Also the metas it uses')} label={withUsed ? t('On') : t('Off')} isSelected={withUsed} onChange={setWithUsed} />
        </SettingRow>
      </div>
    </Panel>
  );
}

export function WhereUsedPanel({ meta }: { meta: Meta }) {
  const [uses, setUses] = useState<MetaUse[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    metaApi.usageOf(meta.id).then(setUses, (e) => setError(e instanceof ApiError ? e.message : t('The list could not be loaded.')));
  }, [meta.id]);

  const count = uses?.length ?? 0;
  return (
    <Panel
      title={t('Where used')}
      description={!uses ? t('What uses this meta. Check before changing it.') : count === 0 ? t('Not used anywhere.') : count === 1 ? t('Used in 1 place.') : t('Used in {count} places.', { count })}
    >
      {error ? (
        <Alert>{error}</Alert>
      ) : !uses ? (
        <div className="h-24 animate-pulse rounded-lg bg-secondary_subtle motion-reduce:animate-none" aria-busy="true" />
      ) : count === 0 ? (
        <p className="text-sm text-tertiary">{t('Nothing refers to this meta, so changing or deleting it touches nothing else.')}</p>
      ) : (
        <ul className="divide-y divide-secondary rounded-lg bg-secondary_subtle px-3 ring-1 ring-secondary">
          {uses.map((u, i) => (
            <li key={i} className="flex flex-wrap items-baseline gap-x-2 py-2 text-sm">
              {u.meta ? (
                <>
                  <Link to={`/metas/${u.meta.id}`} className="font-medium text-brand-secondary hover:underline">
                    {u.meta.name}
                  </Link>
                  <span className="text-quaternary">{u.meta.type.name ?? u.meta.type.code}</span>
                  <span className="text-tertiary">· {u.where}</span>
                </>
              ) : (
                <span className="text-secondary">{u.where}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/**
 * An app built into its own phone app (json_config.mobile): its name on the phone, the Android
 * package id it is published under, and its colour. The phone app opens this app and nothing else.
 */
export function MobileSettingsPanel({ meta }: { meta: Meta }) {
  const saved = (meta.json_config?.mobile ?? {}) as MobileSettings;
  const [enabled, setEnabled] = useState(!!saved.enabled);
  const [name, setName] = useState(saved.name ?? '');
  const [packageId, setPackageId] = useState(saved.package_id ?? packageIdFor(meta.code));
  const [color, setColor] = useState(saved.color ?? '#4f39f6');
  // Saved by its own field at once; kept here so Save sends it back unchanged.
  const [icon, setIcon] = useState(saved.icon ?? null);
  // Saved as a phone app: the preview can open it.
  const [live, setLive] = useState(!!saved.enabled);
  const { busy, error, run } = useSaving();
  const validId = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(packageId);

  const mobileState = JSON.stringify([enabled, name, packageId, color, icon]);
  const [mobileSaved, setMobileSaved] = useState(mobileState);
  const save = () =>
    run(async () => {
      await saveConfig(meta.id, { mobile: { enabled, name: name.trim() || null, package_id: packageId.trim(), color, icon } satisfies MobileSettings });
      setLive(enabled);
      setMobileSaved(mobileState);
    });
  const narrow = useContext(NarrowSettings);
  useAutoSave(narrow, mobileState, mobileState !== mobileSaved && !(enabled && !validId), save);

  return (
    <Panel
      bare={narrow}
      title={t('Phone app')}
      description={t('Build this app as its own Android app.')}
      actions={
        <div className="flex items-center gap-4">
          {live && (
            <a href={mobilePreviewUrl(meta.id)} target="_blank" rel="noreferrer" className="text-sm font-semibold text-brand-secondary hover:text-brand-secondary_hover">
              {t('Open phone preview')}
            </a>
          )}
          <SaveButton size="sm" onClick={save} isLoading={busy} isDisabled={enabled && !validId}>
            {t('Save')}
          </SaveButton>
        </div>
      }
    >
      {narrow && live && (
        <a href={mobilePreviewUrl(meta.id)} target="_blank" rel="noreferrer" className="mb-3 inline-block text-sm font-semibold text-brand-secondary hover:text-brand-secondary_hover">
          {t('Open phone preview')}
        </a>
      )}
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="divide-y divide-secondary">
        <SettingRow title={t('Make a phone app')} hint={t('Off: this app is only on the web.')}>
          <Toggle aria-label={t('Make a phone app')} label={enabled ? t('On') : t('Off')} isSelected={enabled} onChange={setEnabled} />
        </SettingRow>
        {enabled && (
          <>
            <SettingRow title={t('Name on the phone')} hint={t('Under the home screen icon. Empty: app name.')}>
              <Input aria-label={t('Name on the phone')} placeholder={meta.name} value={name} onChange={setName} maxLength={30} />
            </SettingRow>
            <SettingRow title={t('Package id')} hint={t('Its Google Play name. Fixed once published.')}>
              <Input
                aria-label={t('Package id')}
                value={packageId}
                onChange={setPackageId}
                isInvalid={!validId}
                hint={validId ? undefined : t('Lower-case words joined by dots, e.g. mn.wand.assets.')}
              />
            </SettingRow>
            <SettingRow title={t('Colour')} hint={t("The sign-in screen and the phone's top bar.")}>
              <div className="flex items-center gap-3">
                <input
                  aria-label={t('Colour')}
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="h-10 w-14 cursor-pointer rounded-lg border border-primary bg-primary p-1"
                />
                <span className="text-sm text-tertiary tabular-nums">{color}</span>
              </div>
            </SettingRow>
            <SettingRow title={t('Icon')} hint={t('Square PNG, JPG or WebP, 512 × 512 or more. Keep the logo centred.')}>
              <MobileIconField appId={meta.id} icon={icon} color={color} onChange={setIcon} />
            </SettingRow>
          </>
        )}
      </div>
    </Panel>
  );
}

/** The :names a stage query's SQL uses, the way the backend finds them: not in comments or '...' text. */
export function sqlNames(sql: string): string[] {
  const code = sql.replace(/'(?:[^']|'')*'|--[^\n]*|\/\*[\s\S]*?\*\//g, ' ');
  return [...new Set([...code.matchAll(/(?<![:\w]):([A-Za-z_]\w*)/g)].map((m) => m[1]))];
}

/** Built in to every query, so they need no parameter. */
const BUILTIN_NAMES = ['user_id', 'today'];

const labelOf = (name: string) => name.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

/**
 * A stage query's SQL and its named parameters side by side: every :name should have a
 * parameter (its params, by field path), and a parameter the SQL doesn't use does nothing.
 * onParamsChanged: parameters were added here, so the list below should reload.
 */
export function StageQueryPanel({ meta, onParamsChanged }: { meta: Meta; onParamsChanged: () => void }) {
  const [version, setVersion] = useState(0);
  const [params, setParams] = useState<MetaParam[] | null>(null);
  const { busy, error, run } = useSaving();
  useEffect(() => {
    metaApi.params(meta.id).then(setParams, () => setParams([]));
  }, [meta.id, version]);

  const sql = meta.query_string ?? '';
  const names = sqlNames(sql).filter((n) => !BUILTIN_NAMES.includes(n));
  const defined = new Set((params ?? []).map((p) => p.field_path));
  const missing = names.filter((n) => !defined.has(n));
  const unused = (params ?? []).filter((p) => !names.includes(p.field_path));

  return (
    <Panel
      title={t('Stage query')}
      description={t('Runs its SQL with its parameters: by hand, in a process flow or on a schedule.')}
      actions={
        missing.length > 0 && (
          <Button
            size="sm"
            iconLeading={Plus}
            isLoading={busy}
            showTextWhileLoading
            onPress={() =>
              run(async () => {
                const last = Math.max(0, ...(params ?? []).map((p) => p.order_number));
                for (const [i, name] of missing.entries()) {
                  await metaApi.createParam(meta.id, { field_path: name, param_name: name, label_name: labelOf(name), data_type: 'string', order_number: last + i + 1, is_show: true });
                }
                setVersion((v) => v + 1);
                onParamsChanged();
              })
            }
          >
            {missing.length === 1 ? t('Add its parameter') : t('Add {count} parameters', { count: missing.length })}
          </Button>
        )
      }
    >
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      {sql.trim() ? (
        <pre className="max-h-72 overflow-auto rounded-lg bg-secondary p-4 font-mono text-sm whitespace-pre-wrap text-primary ring-1 ring-secondary ring-inset">{sql}</pre>
      ) : (
        <p className="text-sm text-tertiary">{t('No SQL yet. Edit the meta to write it.')}</p>
      )}
      <div className="mt-4 space-y-2 text-sm">
        <p className="text-secondary">
          <span className="font-medium">{t('Parameters in the SQL:')} </span>
          {names.length === 0 ? (
            <span className="text-tertiary">{t('none')}</span>
          ) : (
            names.map((n) => (
              <code
                key={n}
                className={`mr-1.5 inline-block rounded px-1.5 py-0.5 font-mono text-xs ring-1 ring-inset ${defined.has(n) ? 'bg-secondary text-secondary ring-secondary' : 'bg-warning-primary text-warning-primary ring-secondary'}`}
              >
                :{n}
              </code>
            ))
          )}
        </p>
        {missing.length > 0 && <p className="text-warning-primary">{t('{names} has no parameter yet, so it is always empty (null).', { names: missing.map((n) => `:${n}`).join(', ') })}</p>}
        {unused.length > 0 && <p className="text-tertiary">{t('Not used by the SQL: {names}.', { names: unused.map((p) => p.field_path).join(', ') })}</p>}
        <p className="text-xs text-quaternary">{t('Plus :user_id and :today. Empty ones use their default.')}</p>
      </div>
    </Panel>
  );
}

/**
 * The phone app's launcher icon: a preview tile in the app's colour (the Wand mark until one is
 * uploaded), Upload/Replace and Remove. Saved at once; the next build of the phone app uses it.
 */
function MobileIconField({ appId, icon, color, onChange }: { appId: number; icon: string | null; color: string; onChange: (icon: string | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The saved icon comes with the token (and this customer), so it is fetched as a blob.
  useEffect(() => {
    if (!icon) return setUrl(null);
    let gone = false;
    let made: string | null = null;
    mobileApi.iconUrl(appId).then(
      (u) => (gone ? URL.revokeObjectURL(u) : setUrl((made = u))),
      () => !gone && setUrl(null),
    );
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [appId, icon]);

  const change = async (work: () => Promise<{ icon?: string | null }>) => {
    setBusy(true);
    setError(null);
    try {
      onChange((await work()).icon ?? null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('The icon could not be saved.'));
    } finally {
      setBusy(false);
    }
  };

  const pick = (file: File | undefined) => {
    if (input.current) input.current.value = '';
    if (file) void change(() => mobileApi.uploadIcon(appId, file));
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-4">
        {/* Rounded like a home screen icon. */}
        <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl shadow-xs ring-1 ring-secondary" style={url ? undefined : { backgroundColor: color }}>
          {url ? <img src={url} alt={t('App icon')} className="size-full object-cover" /> : <MagicWand01 className="size-8 text-white" aria-hidden />}
        </div>
        <div className="flex gap-1.5">
          <Button size="sm" color="secondary" iconLeading={Upload01} isLoading={busy} showTextWhileLoading onPress={() => input.current?.click()}>
            {icon ? t('Replace') : t('Upload')}
          </Button>
          {icon && (
            <Button size="sm" color="tertiary" isDisabled={busy} onPress={() => void change(() => mobileApi.removeIcon(appId))}>
              {t('Remove')}
            </Button>
          )}
        </div>
      </div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label={t('Icon file')} onChange={(e) => pick(e.target.files?.[0])} />
      {error && <p className="text-sm text-error-primary">{error}</p>}
    </div>
  );
}

/** A colour picker for a style rule: none, or one of the theme's adapting colours. */
function StyleColorSelect({ label, value, onChange }: { label: string; value: StyleColor | null | undefined; onChange: (color: StyleColor | null) => void }) {
  return (
    <NativeSelect
      label={label}
      value={value ?? ''}
      onChange={(e) => onChange((e.target.value || null) as StyleColor | null)}
      options={[{ value: '', label: t('None') }, ...STYLE_COLORS.map((c) => ({ value: c, label: t(STYLE_COLOR_LABELS[c]) }))]}
    />
  );
}

/**
 * A datagrid's style rules (json_config.styles): when a row meets a condition, one column's
 * cells or the whole row turn bold, italic, underlined or coloured. Later rules win where they clash.
 */
export function GridStylesPanel({ meta }: { meta: Meta }) {
  const [rules, setRules] = useState<StyleRule[]>(() => styleRulesOf(meta.json_config));
  const state = JSON.stringify(rules);
  const [saved, setSaved] = useState(state);
  const { busy, error, run } = useSaving();
  const params = useParams(meta.id);
  const columns = params ? visibleParams(params) : [];
  // Checked against all its fields (hidden ones too) once they are loaded.
  const fields = (params ?? []).map((p) => p.field_path);
  const problems = rules.map((r) => (params && r.when?.trim() ? conditionProblem(r.when, fields) : null));
  const dirty = state !== saved;

  const change = (i: number, patch: Partial<StyleRule>) => setRules((list) => list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const save = () =>
    run(async () => {
      // Kept short: only what each rule sets.
      const clean = rules.map((r) =>
        Object.fromEntries(
          Object.entries({ ...r, when: r.when?.trim() || undefined }).filter(([, v]) => v !== undefined && v !== null && v !== false && v !== ''),
        ),
      );
      await saveConfig(meta.id, { styles: clean.length ? clean : null });
      setSaved(state);
    });

  const narrow = useContext(NarrowSettings);
  useAutoSave(narrow, state, dirty && !problems.some(Boolean), () => save());

  return (
    <Panel
      bare={narrow}
      title={t('Styles')}
      description={t('Make a column or the whole row bold, italic or coloured when a row meets a condition. Later rules win where they clash.')}
      actions={
        <SaveButton size="sm" isDisabled={!dirty || problems.some(Boolean)} isLoading={busy} showTextWhileLoading onPress={save}>
          {dirty ? t('Save') : t('Saved')}
        </SaveButton>
      }
    >
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="space-y-3">
        {rules.length === 0 && <p className="text-sm text-tertiary">{t('No rules yet: every row looks the same.')}</p>}
        {rules.map((r, i) => {
          const formats = [r.bold && 'bold', r.italic && 'italic', r.underline && 'underline'].filter(Boolean) as string[];
          return (
            <div key={i} className="relative rounded-lg bg-secondary_subtle p-3 ring-1 ring-secondary">
              {/* A narrow side panel stacks it all; the remove button sits in the corner. */}
              <div className={narrow ? 'grid gap-3' : 'grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)_auto]'}>
                <NativeSelect
                  label={t('Applies to')}
                  value={r.field ?? ''}
                  onChange={(e) => change(i, { field: e.target.value || null })}
                  options={[{ value: '', label: t('Whole row') }, ...columns.map((c) => ({ value: c.field_path, label: c.label_name || c.field_path }))]}
                />
                <Input
                  label={t('When')}
                  isOptional
                  labelTooltip={t("A condition on the row's fields, e.g. amount > 1000000, due_date < '2026-11-26', due_date < today, status_id == 3 and paid == 0. An empty value counts as smaller than any date: add due_date != null to leave those out. Empty: every row.")}
                  value={r.when ?? ''}
                  onChange={(v) => change(i, { when: v })}
                  inputClassName="font-mono"
                  placeholder="amount > 1000000"
                  isInvalid={!!problems[i]}
                  hint={problems[i] ?? undefined}
                />
                <IconAction
                  icon={Trash01}
                  danger
                  label={t('Remove this rule')}
                  onPress={() => setRules((list) => list.filter((_, j) => j !== i))}
                  className={narrow ? 'absolute top-2 right-2' : 'self-end sm:mb-1.5'}
                />
              </div>
              <div className={narrow ? 'mt-3 grid grid-cols-2 gap-3' : 'mt-3 flex flex-wrap items-end gap-3'}>
                <div className={narrow ? 'col-span-2' : undefined}>
                  <p className="mb-1.5 text-sm font-medium text-secondary">{t('Text')}</p>
                  <ButtonGroup
                    size="sm"
                    aria-label={t('Text')}
                    selectionMode="multiple"
                    selectedKeys={formats}
                    onSelectionChange={(keys) => {
                      const on = new Set([...keys].map(String));
                      change(i, { bold: on.has('bold'), italic: on.has('italic'), underline: on.has('underline') });
                    }}
                  >
                    <ButtonGroupItem id="bold" iconLeading={Bold01} aria-label={t('Bold')} />
                    <ButtonGroupItem id="italic" iconLeading={Italic01} aria-label={t('Italic')} />
                    <ButtonGroupItem id="underline" iconLeading={Underline01} aria-label={t('Underline')} />
                  </ButtonGroup>
                </div>
                <div className={narrow ? 'min-w-0' : 'w-36'}>
                  <StyleColorSelect label={t('Text colour')} value={r.color} onChange={(color) => change(i, { color })} />
                </div>
                <div className={narrow ? 'min-w-0' : 'w-36'}>
                  <StyleColorSelect label={t('Background')} value={r.background} onChange={(background) => change(i, { background })} />
                </div>
                {/* How a styled cell looks. */}
                <span className={cx('flex h-10 items-center rounded-md bg-primary px-3 text-sm text-secondary tabular-nums ring-1 ring-secondary', narrow && 'col-span-2', ruleClasses(r))}>
                  {t('Sample 1,250,000')}
                </span>
              </div>
            </div>
          );
        })}
        <Button size="sm" color="link-color" iconLeading={Plus} onPress={() => setRules((list) => [...list, { when: '', field: null, bold: true }])}>
          {t('Add a rule')}
        </Button>
      </div>
    </Panel>
  );
}

/** A view being edited: the link's id once saved, the widget, and setting key → column. */
type WidgetViewDraft = { id?: number; widget_id: number; map: Record<string, string> };

/**
 * A datagrid's widget views: each draws the grid's rows as a library widget, picked from a
 * button beside the table's. Each setting of the widget is filled from a column of the row
 * (saved as meta_meta_map widget_view + meta_param_map rows); unmapped settings keep their defaults.
 */
export function GridWidgetViewsPanel({ meta }: { meta: Meta }) {
  const [library, setLibrary] = useState<Widget[] | null>(null);
  const [views, setViews] = useState<WidgetViewDraft[] | null>(null);
  const [saved, setSaved] = useState('');
  const [adding, setAdding] = useState('');
  const params = useParams(meta.id);
  const { busy, error, run } = useSaving();
  const state = JSON.stringify(views);
  const dirty = views !== null && state !== saved;

  useEffect(() => {
    pageApi.widgets().then(setLibrary, () => setLibrary([]));
    pageApi.widgetViews(meta.id).then(
      (list) => {
        const drafts = list.map((v) => ({ id: v.id, widget_id: v.widget.id, map: { ...v.map } }));
        setViews(drafts);
        setSaved(JSON.stringify(drafts));
      },
      () => setViews([]),
    );
  }, [meta.id]);

  const columns = useMemo(
    () => (params ?? []).filter((p) => p.data_type !== 'detail' && p.data_type !== 'subgrid').map((p) => ({ value: p.field_path, label: p.label_name || p.field_path })),
    [params],
  );
  const widgetOf = (id: number) => library?.find((w) => w.id === id);
  const change = (i: number, next: WidgetViewDraft) => setViews((list) => list!.map((v, at) => (at === i ? next : v)));

  const save = () =>
    run(async () => {
      const list = await pageApi.saveWidgetViews(meta.id, views ?? []);
      const drafts = list.map((v) => ({ id: v.id, widget_id: v.widget.id, map: { ...v.map } }));
      setViews(drafts);
      setSaved(JSON.stringify(drafts));
      clearRenderCache();
    });

  return (
    <Panel
      title={t('Widget views')}
      description={meta.type?.code === 'form' ? t('Show the lines of this line form as a widget: with one picked, each line is drawn as it instead of a table row, and each setting of the widget takes its value from a field.') : t('Show the rows as widgets: each view gets a button beside Table, and each setting of the widget takes its value from a column.')}
      actions={
        <SaveButton size="sm" isDisabled={!dirty} isLoading={busy} showTextWhileLoading onPress={save}>
          {dirty ? t('Save') : t('Saved')}
        </SaveButton>
      }
    >
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      {views === null || library === null || params === null ? (
        <SkeletonList rows={2} />
      ) : (
        <div className="flex flex-col gap-4">
          {views.length === 0 && <p className="text-sm text-tertiary">{(meta.type?.code === 'form' ? t('No widget view yet. The lines show as a table.') : t('No widget views yet. The grid shows only its table.'))}</p>}
          {views.map((view, i) => {
            const widget = widgetOf(view.widget_id);
            // Top-level settings only: a list setting's rows aren't one column's value.
            const settings = (widget?.props ?? []).filter((p) => p.type !== 'list');
            return (
              <section key={view.id ?? `new-${i}`} className="rounded-xl bg-secondary_subtle p-4 ring-1 ring-secondary ring-inset" aria-label={widget?.name}>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="truncate text-md font-semibold text-primary">{widget?.name ?? t('Removed widget')}</h3>
                  <IconAction icon={Trash01} label={t('Remove {name}', { name: widget?.name ?? '' })} onPress={() => setViews((list) => list!.filter((_, at) => at !== i))} />
                </div>
                {settings.length === 0 ? (
                  <p className="text-sm text-tertiary">{t('This widget has no settings to fill.')}</p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {settings.map((s) => (
                      <NativeSelect
                        key={s.key}
                        label={s.label || s.key}
                        aria-label={s.label || s.key}
                        value={view.map[s.key] ?? ''}
                        onChange={(e) => {
                          const map = { ...view.map };
                          if (e.target.value) map[s.key] = e.target.value;
                          else delete map[s.key];
                          change(i, { ...view, map });
                        }}
                        options={[{ value: '', label: t('Its default') }, ...columns]}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
          {/* A line form has one: its lines always show as it. */}
          {!(meta.type?.code === 'form' && views.length >= 1) && (
          <div className="flex flex-wrap items-end gap-2">
            <NativeSelect
              aria-label={t('Widget')}
              value={adding}
              onChange={(e) => setAdding(e.target.value)}
              options={[{ value: '', label: t('Pick a widget…') }, ...library.map((w) => ({ value: String(w.id), label: w.name }))]}
            />
            <Button
              size="sm"
              color="secondary"
              iconLeading={Plus}
              isDisabled={!adding}
              onPress={() => {
                setViews((list) => [...(list ?? []), { widget_id: Number(adding), map: {} }]);
                setAdding('');
              }}
            >
              {t('Add view')}
            </Button>
          </div>
          )}
        </div>
      )}
    </Panel>
  );
}

/**
 * A form's payments (json_config.pay; backend: RecordPayments): the gateway, which column is the
 * amount and the invoice's description, and what marks a record paid. Set, the form gets a Take
 * payment button on saved records. The columns are the table's own, as a paid status is often
 * not a field on the form.
 */
export function FormPaymentPanel({ meta }: { meta: Meta }) {
  const start = (meta.json_config?.pay ?? null) as PaySettings | null;
  const [pay, setPay] = useState<PaySettings>(start ?? { amount_field: '', set_field: '', set_value: 'paid' });
  const [saved, setSaved] = useState(JSON.stringify(start));
  const [gateways, setGateways] = useState<{ id: number; name: string }[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const params = useParams(meta.id);
  const { busy, error, run } = useSaving();

  useEffect(() => {
    paymentsApi.gateways().then(setGateways, () => setGateways([]));
    bankApi.columns(meta.id).then(setColumns, () => setColumns([]));
  }, [meta.id]);

  const label = new Map((params ?? []).filter((p) => p.field_path).map((p) => [p.field_path, p.label_name || p.param_name]));
  const choose = [{ value: '', label: t('—') }, ...columns.map((c) => ({ value: c, label: label.get(c) ? `${label.get(c)} (${c})` : c }))];
  const on = !!(pay.amount_field && pay.set_field && pay.set_value.trim());
  const next = on ? JSON.stringify({ ...pay, integration_id: pay.integration_id || null, description_field: pay.description_field || null }) : JSON.stringify(null);
  const save = () =>
    run(async () => {
      await saveConfig(meta.id, { pay: JSON.parse(next) });
      setSaved(next);
    });
  const set = (patch: Partial<PaySettings>) => setPay((p) => ({ ...p, ...patch }));

  return (
    <Panel
      title={t('Payments')}
      description={t('Take payments on saved records: a QR the customer scans, and the record marked paid when the money arrives.')}
      actions={
        <SaveButton size="sm" isDisabled={next === saved} isLoading={busy} showTextWhileLoading onPress={save}>
          {next === saved ? t('Saved') : t('Save')}
        </SaveButton>
      }
    >
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {gateways.length === 0 && (
          <Alert>
            {t('No payment gateway is switched on.')}{' '}
            <Link to="/admin/integrations" className="font-semibold underline">
              {t('Add QPay under Integrations')}
            </Link>
          </Alert>
        )}
        {!columns.length && <p className="text-sm text-tertiary">{t('This form needs a table of its own to take payments.')}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <NativeSelect
            label={t('Payment gateway')}
            value={String(pay.integration_id ?? '')}
            onChange={(e) => set({ integration_id: e.target.value ? Number(e.target.value) : null })}
            options={[{ value: '', label: t('The first one switched on') }, ...gateways.map((g) => ({ value: String(g.id), label: g.name }))]}
          />
          <NativeSelect label={t('Amount field')} value={pay.amount_field} onChange={(e) => set({ amount_field: e.target.value })} options={choose} hint={t('Leave empty to take no payments.')} />
          <NativeSelect label={t('Description field')} value={pay.description_field ?? ''} onChange={(e) => set({ description_field: e.target.value || null })} options={choose} hint={t('Shown to the payer, like an invoice number.')} />
          <div className="grid grid-cols-2 gap-3">
            <NativeSelect label={t('When paid, set')} value={pay.set_field} onChange={(e) => set({ set_field: e.target.value })} options={choose} />
            <Input label={t('To')} value={pay.set_value} onChange={(v) => set({ set_value: v })} />
          </div>
        </div>
      </div>
    </Panel>
  );
}

const TAX_TYPES = [
  { value: 'VAT_ABLE', label: 'With VAT (10%)' },
  { value: 'VAT_FREE', label: 'VAT free' },
  { value: 'VAT_ZERO', label: 'VAT 0%' },
  { value: 'NO_VAT', label: 'Not a VAT payer' },
];

/**
 * A form's e-barimt receipts (json_config.ebarimt; backend: EBarimtReceipts): the items from a
 * detail's lines or one item for an amount, the tax type and city tax, the product
 * classification code, and the field with a company customer's register number. Set, saved
 * records get an E-barimt button.
 */
export function FormEBarimtPanel({ meta }: { meta: Meta }) {
  const start = (meta.json_config?.ebarimt ?? null) as EBarimtSettings | null;
  const [s, setS] = useState<EBarimtSettings>(start ?? { tax_type: 'VAT_ABLE', city_tax: 0, measure_unit: 'ш' });
  const [saved, setSaved] = useState(JSON.stringify(start));
  const [connections, setConnections] = useState<{ id: number; name: string }[] | null>(null);
  const [columns, setColumns] = useState<string[]>([]);
  const params = useParams(meta.id);
  const { busy, error, run } = useSaving();

  useEffect(() => {
    ebarimtApi.connections().then(setConnections, () => setConnections([]));
    bankApi.columns(meta.id).then(setColumns, () => setColumns([]));
  }, [meta.id]);

  const details = (params ?? []).filter((p) => p.data_type === 'detail' && p.ref_meta_id);
  const label = new Map((params ?? []).filter((p) => p.field_path).map((p) => [p.field_path, p.label_name || p.param_name]));
  const choose = [{ value: '', label: t('—') }, ...columns.map((c) => ({ value: c, label: label.get(c) ? `${label.get(c)} (${c})` : c }))];
  const lines = s.lines?.detail ? s.lines : null;
  const detail = details.find((d) => d.field_path === lines?.detail) ?? null;
  const on = (lines ? !!(lines.name_field && lines.price_field) : !!s.amount_field) && /^\d{7}$/.test(s.classification_code ?? '');
  const clean: EBarimtSettings = { ...s, lines: lines ?? null, amount_field: lines ? null : s.amount_field || null, integration_id: s.integration_id || null };
  const next = on ? JSON.stringify(clean) : JSON.stringify(null);
  const set = (patch: Partial<EBarimtSettings>) => setS((p) => ({ ...p, ...patch }));
  const save = () =>
    run(async () => {
      await saveConfig(meta.id, { ebarimt: JSON.parse(next) });
      setSaved(next);
    });

  return (
    <Panel
      title={t('E-barimt')}
      description={t('Issue VAT receipts for saved records through your PosAPI. Prices are taken as including every tax.')}
      actions={
        <SaveButton size="sm" isDisabled={next === saved} isLoading={busy} showTextWhileLoading onPress={save}>
          {next === saved ? t('Saved') : t('Save')}
        </SaveButton>
      }
    >
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {connections?.length === 0 && (
          <Alert>
            {t('E-barimt is not switched on.')}{' '}
            <Link to="/admin/integrations" className="font-semibold underline">
              {t('Add it under Integrations')}
            </Link>
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <NativeSelect
            label={t('E-barimt connection')}
            value={String(s.integration_id ?? '')}
            onChange={(e) => set({ integration_id: e.target.value ? Number(e.target.value) : null })}
            options={[{ value: '', label: t('The first one switched on') }, ...(connections ?? []).map((c) => ({ value: String(c.id), label: c.name }))]}
          />
          <NativeSelect
            label={t('Items from')}
            value={lines?.detail ?? ''}
            onChange={(e) => set({ lines: e.target.value ? { detail: e.target.value, name_field: '', qty_field: null, price_field: '' } : null })}
            options={[{ value: '', label: t('One item for an amount') }, ...details.map((d) => ({ value: d.field_path, label: t('Lines: {detail}', { detail: d.label_name || d.field_path }) }))]}
          />
          {lines && detail?.ref_meta_id ? (
            <LineFieldSelects metaId={detail.ref_meta_id} lines={lines} onChange={(l) => set({ lines: l })} />
          ) : (
            <>
              <NativeSelect label={t('Amount field')} value={s.amount_field ?? ''} onChange={(e) => set({ amount_field: e.target.value || null })} options={choose} hint={t('Leave empty to issue no receipts.')} />
              <Input label={t('Item name')} placeholder={meta.name} value={s.item_name ?? ''} onChange={(v) => set({ item_name: v })} />
            </>
          )}
          <NativeSelect label={t('Tax type')} value={s.tax_type ?? 'VAT_ABLE'} onChange={(e) => set({ tax_type: e.target.value as EBarimtSettings['tax_type'] })} options={TAX_TYPES.map((x) => ({ value: x.value, label: t(x.label) }))} />
          <NativeSelect
            label={t('City tax (НХАТ)')}
            value={String(s.city_tax ?? 0)}
            onChange={(e) => set({ city_tax: Number(e.target.value) })}
            options={[
              { value: '0', label: t('None') },
              { value: '1', label: '1%' },
              { value: '2', label: '2%' },
            ]}
          />
          <Input label={t('Product classification code')} isRequired inputMode="numeric" maxLength={7} value={s.classification_code ?? ''} onChange={(v) => set({ classification_code: v.replace(/\D/g, '') })} hint={t('7 digits, from the national product classification.')} />
          {s.tax_type && s.tax_type !== 'VAT_ABLE' && (
            <Input label={t('Tax product code')} inputMode="numeric" maxLength={3} value={s.tax_product_code ?? ''} onChange={(v) => set({ tax_product_code: v.replace(/\D/g, '') })} hint={t('3 digits: why the goods are VAT free or 0%.')} />
          )}
          <Input label={t('Unit')} value={s.measure_unit ?? ''} onChange={(v) => set({ measure_unit: v })} placeholder="ш" />
          <NativeSelect label={t('Customer register number field')} value={s.customer_field ?? ''} onChange={(e) => set({ customer_field: e.target.value || null })} options={choose} hint={t('When filled, the receipt goes to that company.')} />
        </div>
      </div>
    </Panel>
  );
}

/**
 * A form's Canva brand template (json_config.canva; backend: DesignImports::fill): which
 * template, which of the form's fields fills each of its fields, and the file field the
 * finished PDF or picture is kept in. Set, saved records get a Make in Canva button.
 * Brand templates and filling them need the company's Canva Enterprise plan.
 */
export function FormCanvaPanel({ meta }: { meta: Meta }) {
  const start = (meta.json_config?.canva ?? null) as CanvaSettings | null;
  const [s, setS] = useState<CanvaSettings>(start ?? { template_id: '', fields: {}, format: 'pdf', file_field: '' });
  const [saved, setSaved] = useState(JSON.stringify(start));
  const [connections, setConnections] = useState<DesignConnection[] | null>(null);
  const [templates, setTemplates] = useState<CanvaTemplate[] | null>(null);
  const [dataset, setDataset] = useState<Record<string, 'text' | 'image'> | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const params = useParams(meta.id);
  const { busy, error, run } = useSaving();

  useEffect(() => {
    designApi.connections().then((list) => setConnections(list.filter((c) => c.provider === 'canva' && c.connected)), () => setConnections([]));
  }, []);
  const integration = s.integration_id ?? connections?.[0]?.id ?? null;
  useEffect(() => {
    if (!integration) return;
    setProblem(null);
    designApi.templates(integration).then(
      (r) => setTemplates(r.items),
      (err) => {
        setTemplates([]);
        setProblem(err instanceof ApiError ? err.message : t('Canva could not be reached.'));
      },
    );
  }, [integration]);
  useEffect(() => {
    if (!integration || !s.template_id) return setDataset(null);
    designApi.dataset(integration, s.template_id).then(setDataset, (err) => {
      setDataset({});
      setProblem(err instanceof ApiError ? err.message : t('Canva could not be reached.'));
    });
  }, [integration, s.template_id]);

  const fields = (params ?? []).filter((p) => p.field_path && p.data_type !== 'detail' && p.data_type !== 'subgrid');
  const fileFields = fields.filter((p) => p.data_type === 'singlefile' || p.data_type === 'multifile');
  const name = (p: MetaParam) => p.label_name || p.param_name || p.field_path;
  const choose = (list: MetaParam[]) => [{ value: '', label: t('—') }, ...list.map((p) => ({ value: p.field_path, label: name(p) }))];
  const mapped = Object.fromEntries(Object.entries(s.fields).filter(([k, v]) => v && (!dataset || k in dataset)));
  const on = !!s.template_id && !!s.file_field && Object.keys(mapped).length > 0;
  const clean: CanvaSettings = { ...s, fields: mapped, integration_id: s.integration_id || null, title_field: s.title_field || null };
  const next = on ? JSON.stringify(clean) : JSON.stringify(null);
  const set = (patch: Partial<CanvaSettings>) => setS((p) => ({ ...p, ...patch }));
  const save = () =>
    run(async () => {
      await saveConfig(meta.id, { canva: JSON.parse(next) });
      setSaved(next);
    });

  return (
    <Panel
      title={t('Canva template')}
      description={t('Fill a Canva brand template with a saved record and keep the PDF or picture in one of its file fields. Brand templates need Canva Enterprise.')}
      actions={
        <SaveButton size="sm" isDisabled={next === saved} isLoading={busy} showTextWhileLoading onPress={save}>
          {next === saved ? t('Saved') : t('Save')}
        </SaveButton>
      }
    >
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {problem && <Alert>{problem}</Alert>}
        {connections?.length === 0 && (
          <Alert>
            {t('Canva is not connected.')}{' '}
            <Link to="/admin/integrations" className="font-semibold underline">
              {t('Connect it under Integrations')}
            </Link>
          </Alert>
        )}
        {!!params && fileFields.length === 0 && <Alert>{t('Add a file field to the form first; the finished file is kept there.')}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          {(connections?.length ?? 0) > 1 && (
            <NativeSelect
              label={t('Canva connection')}
              value={String(s.integration_id ?? '')}
              onChange={(e) => set({ integration_id: e.target.value ? Number(e.target.value) : null, template_id: '', template_name: null, fields: {} })}
              options={[{ value: '', label: t('The first one switched on') }, ...(connections ?? []).map((c) => ({ value: String(c.id), label: c.name }))]}
            />
          )}
          <NativeSelect
            label={t('Brand template')}
            value={s.template_id}
            onChange={(e) => set({ template_id: e.target.value, template_name: templates?.find((x) => x.id === e.target.value)?.title ?? null, fields: {} })}
            options={[
              { value: '', label: templates ? t('—') : t('Loading…') },
              ...(templates ?? []).map((x) => ({ value: x.id, label: x.title || x.id })),
              // A saved template Canva no longer lists still shows.
              ...(s.template_id && templates && !templates.some((x) => x.id === s.template_id) ? [{ value: s.template_id, label: s.template_name || s.template_id }] : []),
            ]}
          />
          <NativeSelect label={t('Keep the file in')} value={s.file_field} onChange={(e) => set({ file_field: e.target.value })} options={choose(fileFields)} />
          <NativeSelect
            label={t('Format')}
            value={s.format}
            onChange={(e) => set({ format: e.target.value as CanvaSettings['format'] })}
            options={[
              { value: 'pdf', label: t('PDF (all pages)') },
              { value: 'png', label: t('PNG (first page)') },
              { value: 'jpg', label: t('JPG (first page)') },
            ]}
          />
          <NativeSelect label={t('Name the design after')} value={s.title_field ?? ''} onChange={(e) => set({ title_field: e.target.value || null })} options={choose(fields.filter((p) => !fileFields.includes(p)))} hint={t('Shown in Canva after the template’s name.')} />
        </div>
        {dataset && (
          <div>
            <p className="mb-2 text-sm font-medium text-secondary">{t('Template fields')}</p>
            {Object.keys(dataset).length === 0 ? (
              <p className="text-sm text-tertiary">{t('This template has no text or picture fields to fill.')}</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {Object.entries(dataset).map(([key, type]) => (
                  <NativeSelect
                    key={key}
                    label={type === 'image' ? t('{field} (picture)', { field: key }) : key}
                    value={s.fields[key] ?? ''}
                    onChange={(e) => set({ fields: { ...s.fields, [key]: e.target.value } })}
                    options={choose(type === 'image' ? fileFields : fields.filter((p) => !fileFields.includes(p)))}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}

/** The fields of a detail's lines that make the receipt's items: name, quantity, price. */
function LineFieldSelects({ metaId, lines, onChange }: { metaId: number; lines: NonNullable<EBarimtSettings['lines']>; onChange: (lines: NonNullable<EBarimtSettings['lines']>) => void }) {
  const params = useParams(metaId);
  const fields = [{ value: '', label: t('—') }, ...(params ?? []).filter((p) => p.field_path && p.data_type !== 'detail').map((p) => ({ value: p.field_path, label: p.label_name || p.field_path }))];
  return (
    <>
      <NativeSelect label={t('Item name')} value={lines.name_field} onChange={(e) => onChange({ ...lines, name_field: e.target.value })} options={fields} hint={t('A lookup shows its name.')} />
      <NativeSelect label={t('Quantity')} value={lines.qty_field ?? ''} onChange={(e) => onChange({ ...lines, qty_field: e.target.value || null })} options={fields} />
      <NativeSelect label={t('Unit price')} value={lines.price_field} onChange={(e) => onChange({ ...lines, price_field: e.target.value })} options={fields} />
    </>
  );
}
