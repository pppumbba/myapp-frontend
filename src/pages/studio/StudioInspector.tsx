import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CodeEditor } from '@/components/CodeEditor';
import { ArrowRight, LinkExternal01, Plus } from '@untitledui/icons';
import { ComboField } from '../../components/ComboField';
import { AutonumberEditor } from '../metas/AutonumberEditor';
import { FormulaInput, GroupInput, GROUP_TYPES, NOT_CALCULATED, renderTypeChoices } from '../metas/MetaParamsPanel';
import type { ActionKind } from '../../lib/metaApi';
import { cx } from '@/utils/cx';
import { MetaLookupField } from '../metas/MetaLookupField';
import { Badge } from '@/components/base/badges/badges';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { NativeSelect } from '@/components/base/select/select-native';
import { TextArea } from '@/components/base/textarea/textarea';
import { Toggle } from '@/components/base/toggle/toggle';
import { MENU_ICONS } from '../../render/AppView';
import { IconPicker } from '../../components/IconPicker';
import { HEIGHTS, WIDTHS } from '../../render/DashboardView';
import { buttonValues, isGridLike, linkedType, type ActionNode, type ActionValues, type ParamNode, type ParamValues, type ScreenMeta, type StudioMode } from './tree';
import { t } from '@/i18n';
import { BUTTON_WHEN_TIP } from '../../render/actionWhen';
import { ACTION_CLASSES } from '../../render/actionClass';

const WIDTH_NAMES: Record<number, string> = { 3: 'Quarter', 4: 'Third', 6: 'Half', 8: 'Two thirds', 9: 'Three quarters', 12: 'Full width' };
const HEIGHT_NAMES: Record<number, string> = { 1: 'Short', 2: 'Medium', 3: 'Tall' };

const DATA_TYPES =['string', 'text', 'integer', 'decimal', 'boolean', 'date', 'datetime', 'time', 'map', 'json', 'detail', 'subgrid', 'signature', 'singlefile', 'multifile', 'document', 'button'];

/**
 * A meta something can point at: a saved one (value: its id) or a screen made in this
 * studio and not saved yet (value: "k:" + its key).
 */
export interface Target {
  value: string;
  label: string;
  type: string;
}

/** Shows the inspector's sections as tabs, for a narrow side panel (the project manager). */
const withSlot = (slot: HTMLElement | null, node: ReactNode) => (slot ? createPortal(node, slot) : node);

/** Where the property tabs are drawn, above the panel's scrolling part (so they never scroll or band); inline when not given. */
export const InspectorTabsSlot = createContext<HTMLElement | null>(null);

export function InspectorTabs({ children }: { children: ReactNode }) {
  const slot = useContext(InspectorTabsSlot);
  const [titles, setTitles] = useState<string[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const add = useCallback((title: string) => setTitles((list) => (list.includes(title) ? list : [...list, title])), []);
  const remove = useCallback((title: string) => setTitles((list) => list.filter((x) => x !== title)), []);
  const active = picked && titles.includes(picked) ? picked : (titles[0] ?? null);
  const value = useMemo(() => ({ active, add, remove }), [active, add, remove]);
  return (
    <>
      {titles.length > 1 && withSlot(slot,
        // Every section is a tab; the bar scrolls sideways (no scrollbar, no band; a mouse wheel scrolls it).
        <div
          className={cx('flex h-11 shrink-0 overflow-x-auto scrollbar-hide border-b border-secondary bg-primary text-sm font-medium', !slot && 'sticky -top-4 z-10 -mx-4 -mt-4')}
          role="tablist"
          aria-label={t('Properties')}
          data-no-rubber-band
          onWheel={(e) => {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY;
          }}
        >
          {titles.map((title) => (
            <button
              key={title}
              type="button"
              role="tab"
              aria-selected={active === title}
              onClick={(e) => {
                setPicked(title);
                e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
              }}
              className={cx(
                'shrink-0 grow border-b-2 px-3 py-2.5 whitespace-nowrap outline-focus-ring focus-visible:outline-2 focus-visible:-outline-offset-2',
                active === title ? 'border-fg-brand-primary_alt text-brand-secondary' : 'border-transparent text-tertiary hover:text-secondary',
              )}
            >
              {title}
            </button>
          ))}
        </div>,
      )}
      <SectionTabs.Provider value={value}>{children}</SectionTabs.Provider>
    </>
  );
}

export const targetValue = (id: number | null | undefined, key?: string) => (key ? `k:${key}` : id ? String(id) : '');

/** Inside InspectorTabs, each section is a tab and only the picked one shows. */
const SectionTabs = createContext<{ active: string | null; add: (title: string) => void; remove: (title: string) => void } | null>(null);

export { Section as InspectorSection };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const tabs = useContext(SectionTabs);
  const add = tabs?.add;
  const remove = tabs?.remove;
  useEffect(() => {
    add?.(title);
    return () => remove?.(title);
  }, [add, remove, title]);
  if (tabs && tabs.active !== title) return null;
  return (
    <div className="space-y-4 border-b border-secondary px-4 py-4 last:border-b-0">
      {!tabs && <p className="text-xs font-semibold text-quaternary">{title}</p>}
      {children}
    </div>
  );
}

function TargetPicker({ label, targets, types, value, onChange, hint, warning, exclude }: { label: string; targets: Target[]; types?: string[]; value: string; onChange: (v: string) => void; hint?: string; warning?: string; exclude?: string }) {
  const items = targets
    .filter((o) => o.value !== exclude && (!types || types.includes(o.type)))
    .map((o) => ({ value: o.value, name: o.label, type: o.type }));
  return <MetaLookupField label={label} size="sm" items={items} value={value} onChange={onChange} hint={warning} labelTooltip={hint} />;
}

/** The app or the screen being designed, when nothing on the canvas is picked. */
export function MetaInspector({ mode, typeName, meta, isNew, onChange }: { mode: StudioMode; typeName: string; meta: ScreenMeta; isNew: boolean; onChange: (patch: Partial<ScreenMeta>) => void }) {
  return (
    <>
      <Section title={t('This {type}', { type: typeName })}>
        {isNew && <Badge type="color" size="sm" color="brand">{t('New: made with the next Save')}</Badge>}
        <Input label={t('Name')} size="sm" value={meta.name} onChange={(name) => onChange({ name })} />
        <Input label={t('Title shown')} size="sm" value={meta.label_name ?? ''} onChange={(v) => onChange({ label_name: v || null })} tooltip={t('Left empty, the name is shown.')} />
        <Input
          label={t('Code')}
          size="sm"
          value={meta.code}
          isDisabled={!isNew}
          onChange={(code) => onChange({ code })}
          placeholder={isNew ? t('Made from the name') : undefined}
          tooltip={isNew ? t('Unique; letters, digits and _.') : t('Set when it was made.')}
        />
        {(isGridLike(mode) || mode === 'form') && (
          <Input label={t('Table')} size="sm" value={meta.table_name ?? ''} onChange={(v) => onChange({ table_name: v || null })} tooltip={t('Where its records are read and saved.')} />
        )}
        <TextArea label={t('Description')} rows={3} value={meta.description ?? ''} onChange={(v) => onChange({ description: v || null })} />
        <Toggle end label={t('Active')} isSelected={meta.is_active} onChange={(is_active) => onChange({ is_active })} />
      </Section>
      <p className="px-4 py-4 text-sm text-tertiary">
        {mode === 'app'
          ? t('Drag menu items and new screens from the left. Double-click one to design the screen it opens.')
          : mode === 'map'
            ? t('Drag fields, buttons and forms from the left. A map field places each record\'s pin.')
            : mode === 'calendar'
            ? t('Drag fields, buttons and forms from the left. The first date field places each event; set the rest in its Calendar settings.')
            : mode === 'gantt'
            ? t('Drag fields, buttons and forms from the left. The first two date fields are each bar\'s start and end; set the rest in its Timeline settings.')
            : mode === 'datagrid'
            ? t('Drag columns, buttons and forms from the left. Pick one to change it.')
            : mode === 'dashboard'
              ? t('Drag charts from the left. Pick one to size it, or to change the chart it shows.')
              : mode === 'page'
              ? t('Add widgets from the library on the left; pick one on the page to change its settings.')
              : t('Pick something on the canvas to change it, or drag components from the left.')}
      </p>
    </>
  );
}

/** Advanced settings as JSON: kept as typed until it reads, then applied. */
function JsonField({ label, hint, value, onChange }: { label: string; hint: string; value: unknown; onChange: (v: Record<string, unknown> | null) => void }) {
  const [text, setText] = useState(() => (value && Object.keys(value as object).length ? JSON.stringify(value, null, 2) : ''));
  const [bad, setBad] = useState(false);
  return (
    <CodeEditor
      language="json"
      label={label}
      rows={5}
      value={text}
      isInvalid={bad}
      hint={bad ? t('This is not valid JSON yet.') : undefined}
      tooltip={hint}
      onChange={(v) => {
        setText(v);
        if (!v.trim()) {
          setBad(false);
          onChange(null);
          return;
        }
        try {
          const parsed = JSON.parse(v);
          const ok = parsed && typeof parsed === 'object' && !Array.isArray(parsed);
          setBad(!ok);
          if (ok) onChange(parsed);
        } catch {
          setBad(true);
        }
      }}
    />
  );
}

function OpenScreen({ onOpen, name }: { onOpen?: () => void; name: string | null }) {
  if (!onOpen) return null;
  return (
    <Button size="sm" iconTrailing={ArrowRight} onPress={onOpen} className="w-full">
      {t('Design {name}', { name: name ?? t('this screen') })}
    </Button>
  );
}

/** A menu item, column, field or tab. onRef sets what it opens or looks up (a Target value). */
export function ParamInspector({
  mode,
  node,
  targets,
  self,
  onChange,
  onRef,
  onOpen,
  onCreate,
  siblings,
}: {
  mode: StudioMode;
  node: ParamNode;
  targets: Target[];
  /** The Target value of the meta being designed: it can't point at itself. */
  self: string;
  onChange: (patch: ParamValues) => void;
  onRef: (value: string) => void;
  onOpen?: () => void;
  /** Makes a new line form or grid for it to point at. */
  onCreate?: () => void;
  /** The meta's other params: their fields (autonumber rules) and layout groups. */
  siblings?: ParamValues[];
}) {
  const v = node.values;
  const json = v.json_config ? JSON.stringify(v.json_config, null, 2) : '';
  const setJson = (text: string) => {
    try {
      onChange({ json_config: text.trim() ? (JSON.parse(text) as ParamValues['json_config']) : null });
    } catch {
      // Not JSON yet: left as it was.
    }
  };
  const groups = [...new Set((siblings ?? []).map((p) => (typeof p.json_config?.group === 'string' ? p.json_config.group.trim() : '')).filter(Boolean))];
  const otherFields = (siblings ?? []).map((p) => p.field_path ?? '').filter((x) => x && x !== v.field_path);
  const calculable = !NOT_CALCULATED.includes(String(v.data_type ?? 'string'));
  const config = (v.json_config ?? {}) as Record<string, unknown>;
  const list = Array.isArray(config.options) ? (config.options as unknown[]).map(String) : null;
  const ref = targetValue(v.ref_meta_id, node.refKey);
  const refName = targets.find((x) => x.value === ref)?.label ?? null;
  const pick = (label: string, types: string[] | undefined, hint?: string) => <TargetPicker label={label} targets={targets} types={types} value={ref} onChange={onRef} hint={hint} exclude={self} />;
  const field = isGridLike(mode) || mode === 'form';
  const linked = linkedType(v);
  const create =
    !ref && linked && onCreate ? (
      <Button size="sm" color="secondary" iconLeading={Plus} onPress={onCreate} className="w-full">
        {linked === 'form' ? t('New line form') : t('New datagrid')}
      </Button>
    ) : null;
  const kind = { app: t('Menu item'), tabs: t('Tab'), datagrid: t('Column'), map: t('Field'), calendar: t('Field'), gantt: t('Field'), form: t('Field'), page: t('Widget'), dashboard: t('Chart') }[mode];

  return (
    <>
      <Section title={kind}>
        <Input label={t('Label')} size="sm" value={v.label_name ?? ''} onChange={(label_name) => onChange({ label_name: label_name || null })} />
        <Input
          label={field ? t('Field name') : t('Code')}
          size="sm"
          value={v.field_path ?? ''}
          onChange={(f) => onChange({ field_path: f, param_name: f })}
          tooltip={field ? t('The column in the table.') : undefined}
        />
        {node.id ? <p className="text-xs text-quaternary">{t('Saved as param #{id}', { id: node.id })}</p> : <Badge type="color" size="sm" color="brand">{t('New: saved with the next Save')}</Badge>}
      </Section>

      {(mode === 'app' || mode === 'tabs') && (
        <Section title={t('What it opens')}>
          {pick(t('Screen'), undefined, mode === 'app' ? t('Leave empty for a group that holds other items.') : undefined)}
          <OpenScreen onOpen={onOpen} name={refName} />
          {mode === 'app' && (
            <IconPicker label={t('Icon')} size="sm" icons={MENU_ICONS} value={v.icon_cls} onChange={(icon_cls) => onChange({ icon_cls })} />
          )}
          <Toggle end label={t('Shown')} isSelected={v.is_show !== false} onChange={(is_show) => onChange({ is_show })} />
        </Section>
      )}

      {field && (
        <Section title={t('Data')}>
          <NativeSelect
            label={t('Data type')}
            value={String(v.data_type ?? 'string')}
            onChange={(e) => onChange({ data_type: e.target.value })}
            options={(DATA_TYPES.includes(String(v.data_type)) ? DATA_TYPES : [String(v.data_type), ...DATA_TYPES]).map((d) => ({ value: d, label: d }))}
          />
          {(v.data_type === 'detail' || v.data_type === 'subgrid') && (
            <>
              {pick(v.data_type === 'detail' ? t('Line form') : t('Grid it shows'), v.data_type === 'detail' ? ['form'] : ['datagrid'])}
              <OpenScreen onOpen={onOpen} name={refName} />
              {create}
            </>
          )}
          {!['detail', 'subgrid', 'boolean'].includes(String(v.data_type)) && (
            <Toggle end
              label={t('Lookup (picks a record)')}
              isSelected={!!v.is_select}
              onChange={(is_select) => {
                onChange({ is_select });
                if (!is_select) onRef('');
              }}
            />
          )}
          {v.is_select && (
            <>
              {pick(t('Looks up'), ['datagrid', 'query'], t('The grid whose records are picked from.'))}
              <OpenScreen onOpen={onOpen} name={refName} />
              {create}
            </>
          )}
          {!v.is_select && !['detail', 'subgrid', 'boolean'].includes(String(v.data_type)) && (
            <TextArea
              label={t('Options list')}
              rows={3}
              value={list ? list.join('\n') : ''}
              onChange={(text) => {
                const rows = text.split('\n').map((s) => s.trim()).filter(Boolean);
                const { options: _old, ...rest } = config;
                onChange({ json_config: rows.length ? { ...rest, options: rows } : Object.keys(rest).length ? rest : null });
              }}
              tooltip={t('One choice per line; empty for free input.')}
            />
          )}
        </Section>
      )}

      {mode === 'dashboard' && (
        <Section title={t('Chart')}>
          {pick(t('Chart'), ['chart'])}
          {v.ref_meta_id ? (
            <Button size="sm" color="secondary" iconTrailing={LinkExternal01} href={`/metas/${v.ref_meta_id}`} target="_blank" className="w-full">
              {t('Edit the chart in the meta builder')}
            </Button>
          ) : null}
          <NativeSelect
            label={t('Width')}
            value={String(Number(config.w) || 6)}
            onChange={(e) => onChange({ json_config: { ...config, w: Number(e.target.value) } })}
            options={WIDTHS.map((w) => ({ value: String(w), label: `${t(WIDTH_NAMES[w])} (${w}/12)` }))}
          />
          <NativeSelect
            label={t('Height')}
            value={String(Number(config.h) || 2)}
            onChange={(e) => onChange({ json_config: { ...config, h: Number(e.target.value) } })}
            options={HEIGHTS.map((h) => ({ value: String(h), label: t(HEIGHT_NAMES[h]) }))}
          />
          <Toggle end label={t('Shown')} isSelected={v.is_show !== false} onChange={(is_show) => onChange({ is_show })} />
        </Section>
      )}

      {isGridLike(mode) && (
        <Section title={t('Column')}>
          <Toggle end label={t('Shown')} isSelected={v.is_show !== false} onChange={(is_show) => onChange({ is_show })} />
          <Toggle end label={t('Filter by it')} isSelected={!!v.is_criteria} onChange={(is_criteria) => onChange({ is_criteria })} />
          {v.is_criteria && (
            <Toggle end label={t('Required filter')} tooltip={t('No records show until it has a value.')} isSelected={!!v.is_mandatory_criteria} onChange={(is_mandatory_criteria) => onChange({ is_mandatory_criteria })} />
          )}
          <Toggle end label={t('Names the record')} tooltip={t('Shown for it in lookups.')} isSelected={!!v.is_label} onChange={(is_label) => onChange({ is_label })} />
          <Toggle end label={t('Primary key')} tooltip={t('Identifies each record.')} isSelected={!!v.is_primary} onChange={(is_primary) => onChange({ is_primary })} />
          <Toggle end
            label={t('Parent of the record')}
            tooltip={t('Holds the id of the record it sits under: the grid shows a tree.')}
            isSelected={!!v.is_parent}
            onChange={(is_parent) => onChange({ is_parent })}
          />
          <Input label={t('Width (px)')} size="sm" type="number" value={v.column_width ?? ''} onChange={(w) => onChange({ column_width: w || null })} />
          <Input label={t('Format')} size="sm" value={v.data_mask ?? ''} onChange={(m) => onChange({ data_mask: m || null })} tooltip={t('e.g. #,##0.00')} />
        </Section>
      )}

      {mode === 'form' && (
        <Section title={t('Field')}>
          <Toggle end label={t('Required')} isSelected={!!v.is_required} onChange={(is_required) => onChange({ is_required })} />
          <Toggle end label={t('Shown')} isSelected={v.is_show !== false} onChange={(is_show) => onChange({ is_show })} />
          <Toggle end label={t('Unique')} isSelected={!!v.is_unique} onChange={(is_unique) => onChange({ is_unique })} />
          {v.data_type === 'map' && (
            <Toggle
              end
              label={t('Map in a popup')}
              tooltip={t('The form shows the address box with a pin button that opens the map, instead of the map under it.')}
              isSelected={config.map_popup === true}
              onChange={(on) => {
                const { map_popup: _, ...rest } = config;
                onChange({ json_config: on ? { ...rest, map_popup: true } : Object.keys(rest).length ? rest : null });
              }}
            />
          )}
          <Toggle end label={t('Primary key')} tooltip={t('Identifies each record.')} isSelected={!!v.is_primary} onChange={(is_primary) => onChange({ is_primary })} />
          <Toggle end label={t('Names the record')} tooltip={t('Shown for it in lookups.')} isSelected={!!v.is_label} onChange={(is_label) => onChange({ is_label })} />
          <Input label={t('Default value')} size="sm" value={v.default_value ?? ''} onChange={(d) => onChange({ default_value: d || null })} tooltip={t('{today}, {user_id} and session values work here.')} />
          {['integer', 'decimal', 'date', 'datetime', 'time'].includes(v.data_type ?? '') && (
            <div className="grid grid-cols-2 gap-3">
              <Input label={t('Min')} size="sm" value={v.min_value ?? ''} onChange={(m) => onChange({ min_value: m || null })} />
              <Input label={t('Max')} size="sm" value={v.max_value ?? ''} onChange={(m) => onChange({ max_value: m || null })} />
              {['date', 'datetime', 'time'].includes(v.data_type ?? '') && <p className="col-span-2 -mt-1 text-xs text-tertiary">{t('Dates: now, today, today+1, now+2h, {other_field} or a date.')}</p>}
            </div>
          )}
        </Section>
      )}

      {field && (
        <Section title={t('Display')}>
          <ComboField
            label={t('Render as')}
            isOptional
            placeholder={t('Follows the data type')}
            items={renderTypeChoices(v.render_type ?? '')}
            value={v.render_type ?? ''}
            onChange={(render_type) => onChange({ render_type: render_type || null })}
            labelTooltip={t('Draws it differently from its data type.')}
          />
          {mode === 'datagrid' && <IconPicker label={t('Icon')} size="sm" icons={MENU_ICONS} value={v.icon_cls} onChange={(icon_cls) => onChange({ icon_cls })} />}
          {mode === 'datagrid' && (
            <Input label={t('Default value')} size="sm" value={v.default_value ?? ''} onChange={(d) => onChange({ default_value: d || null })} tooltip={t('{today}, {user_id} and session values work here.')} />
          )}
        </Section>
      )}

      {field && v.is_select && (
        <Section title={t('Lookup')}>
          <Input label={t('Shows field')} size="sm" value={v.display_field ?? ''} onChange={(display_field) => onChange({ display_field: display_field || null })} tooltip={t("The looked-up record's field shown in the box. Empty: the field that names it, else name.")} />
          <Input label={t('Stores field')} size="sm" value={v.value_field ?? ''} onChange={(value_field) => onChange({ value_field: value_field || null })} tooltip={t("The looked-up record's field saved into this one. Empty: id.")} />
        </Section>
      )}

      {mode === 'form' && ['string', 'integer'].includes(String(v.data_type ?? 'string')) && (
        <Section title={t('Autonumber')}>
          <AutonumberEditor key={node.key} json={json} fields={otherFields} onChange={setJson} />
        </Section>
      )}

      {mode === 'form' && calculable && (
        <Section title={t('Calculated')}>
          <FormulaInput value={v.expression_string ?? ''} onChange={(expression_string) => onChange({ expression_string: expression_string || null })} />
        </Section>
      )}

      {mode === 'form' && calculable && !v.is_primary && (
        <Section title={t('Consolidate')}>
          <NativeSelect
            label={t('Group')}
            value={v.group_type ?? ''}
            onChange={(e) => onChange({ group_type: (e.target.value || null) as ParamValues['group_type'] })}
            labelTooltip={t('How this field takes its value when a consolidate button merges records into this form.')}
            options={GROUP_TYPES.map(([value, label]) => ({ value, label: t(label) }))}
          />
        </Section>
      )}

      {mode === 'form' && (
        <Section title={t('Form layout')}>
          <GroupInput key={node.key} json={json} groups={groups} onChange={setJson} />
          <NativeSelect
            label={t('Width')}
            value={typeof config.width === 'string' ? config.width : ''}
            onChange={(e) => onChange({ json_config: withWidth(v.json_config, e.target.value) })}
            options={FIELD_WIDTHS.map(([value, label]) => ({ value, label: t(label) }))}
          />
        </Section>
      )}

      <Section title={t('Advanced')}>
        <JsonField
          key={node.key}
          label={t('Advanced settings (JSON)')}
          hint={t('Presets (filters, fixed, defaults), autonumber and the rest of json_config.')}
          value={v.json_config}
          onChange={(json_config) => onChange({ json_config })}
        />
      </Section>
    </>
  );
}

const KINDS: { value: ActionKind; label: string }[] = [
  { value: 'add', label: 'Add' },
  { value: 'edit', label: 'Edit' },
  { value: 'delete', label: 'Delete' },
  { value: 'custom', label: 'Custom' },
  { value: 'import', label: 'Import' },
  { value: 'stage_query', label: 'Stage query' },
  { value: 'consolidate', label: 'Consolidate' },
];
const ICONS = ['', 'plus', 'edit', 'trash', 'copy', 'eye', 'check', 'file', 'upload'];
const targetType = (kind: ActionKind) => (kind === 'import' ? 'excel_import' : kind === 'stage_query' ? 'stage_query' : 'form');

/** A datagrid's button: what it does and the form it opens (backend: meta_actions). */
/** A form field's width: as its type needs (auto), a quarter or half of the row, or the whole row. In lines, its column's width. */
const FIELD_WIDTHS: [string, string][] = [
  ['', 'Auto'],
  ['small', 'Small'],
  ['quarter', 'Quarter'],
  ['half', 'Half'],
  ['full', 'Full'],
];

/** json_config with its width set ('' takes it out), the rest kept. */
function withWidth(config: ParamValues['json_config'], width: string): ParamValues['json_config'] {
  const next: Record<string, unknown> = { ...(config ?? {}) };
  if (width) next.width = width;
  else delete next.width;
  return (Object.keys(next).length ? next : null) as ParamValues['json_config'];
}

/** Several params picked: the settings they share. A setting that differs shows as mixed; changing it sets it on all of them. */
export function ManyParamsInspector({
  mode,
  nodes,
  others,
  groups,
  onChange,
}: {
  mode: StudioMode;
  nodes: ParamNode[];
  others: number;
  /** The form's layout groups so far, offered as chips. */
  groups: string[];
  /** One change for all, or one made from each param's own values (its json_config kept). */
  onChange: (patch: Partial<ParamValues> | ((v: ParamValues) => Partial<ParamValues>)) => void;
}) {
  const values = nodes.map((n) => n.values);
  const same = <T,>(get: (v: ParamValues) => T): T | undefined => {
    const first = values[0] ? get(values[0]) : undefined;
    return values.every((v) => get(v) === first) ? first : undefined;
  };
  const toggle = (label: string, get: (v: ParamValues) => boolean, key: keyof ParamValues, tooltip?: string) => {
    const now = same(get);
    return <Toggle end label={now === undefined ? `${label} · ${t('mixed')}` : label} tooltip={tooltip} isSelected={now === true} onChange={(on) => onChange({ [key]: on } as Partial<ParamValues>)} />;
  };
  const type = same((v) => String(v.data_type ?? 'string'));
  const width = same((v) => v.column_width ?? '');
  const mask = same((v) => v.data_mask ?? '');
  const widthNow = same((v) => (typeof v.json_config?.width === 'string' ? v.json_config.width : ''));
  const defaultNow = same((v) => v.default_value ?? '');
  const minNow = same((v) => v.min_value ?? '');
  const maxNow = same((v) => v.max_value ?? '');
  const limited = values.length > 0 && values.every((v) => ['integer', 'decimal', 'date', 'datetime', 'time'].includes(String(v.data_type ?? '')));
  const groupOf = (v: ParamValues) => (typeof v.json_config?.group === 'string' ? v.json_config.group : '');
  const group = same(groupOf);
  // The group goes into each param's own json_config; the rest of it stays.
  const setGroup = (name: string) =>
    onChange((v) => {
      const next: Record<string, unknown> = { ...(v.json_config ?? {}) };
      if (name.trim()) next.group = name;
      else delete next.group;
      return { json_config: (Object.keys(next).length ? next : null) as ParamValues['json_config'] };
    });
  return (
    <Section title={t('Picked')}>
      <p className="text-sm text-secondary">
        {t('{n} fields picked', { n: nodes.length })}
        {others > 0 && <span className="text-tertiary"> · {t('{n} other parts are left as they are', { n: others })}</span>}
      </p>
      {nodes.length > 0 && mode === 'form' && (
        <>
          <NativeSelect
            label={t('Data type')}
            value={type ?? ''}
            onChange={(e) => e.target.value && onChange({ data_type: e.target.value })}
            options={[...(type === undefined ? [{ value: '', label: t('Mixed') }] : []), ...DATA_TYPES.map((d) => ({ value: d, label: d }))]}
          />
          {toggle(t('Required'), (v) => !!v.is_required, 'is_required')}
          {toggle(t('Shown'), (v) => v.is_show !== false, 'is_show')}
          {toggle(t('Unique'), (v) => !!v.is_unique, 'is_unique')}
          <Input
            label={t('Group')}
            size="sm"
            isOptional
            value={group ?? ''}
            placeholder={group === undefined ? t('Mixed') : t('General')}
            onChange={setGroup}
            tooltip={t('The section, tab or wizard step they sit in, when the form has a layout (form settings). Same name, same group.')}
          />
          {groups.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {groups.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGroup(g)}
                  className={cx(
                    'rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset outline-focus-ring focus-visible:outline-2',
                    g === group ? 'bg-brand-primary text-brand-secondary ring-brand' : 'bg-primary text-secondary ring-secondary hover:bg-primary_hover',
                  )}
                >
                  {g}
                </button>
              ))}
            </div>
          )}
          <NativeSelect
            label={t('Width')}
            value={widthNow ?? '-'}
            onChange={(e) => e.target.value !== '-' && onChange((v) => ({ json_config: withWidth(v.json_config, e.target.value) }))}
            options={[...(widthNow === undefined ? [{ value: '-', label: t('Mixed') }] : []), ...FIELD_WIDTHS.map(([value, label]) => ({ value, label: t(label) }))]}
          />
          <Input
            label={t('Default value')}
            size="sm"
            value={defaultNow ?? ''}
            placeholder={defaultNow === undefined ? t('Mixed') : undefined}
            onChange={(d) => onChange({ default_value: d || null })}
            tooltip={t('{today}, {user_id} and session values work here.')}
          />
          {limited && (
            <div className="grid grid-cols-2 gap-3">
              <Input label={t('Min')} size="sm" value={minNow ?? ''} placeholder={minNow === undefined ? t('Mixed') : undefined} onChange={(m) => onChange({ min_value: m || null })} />
              <Input label={t('Max')} size="sm" value={maxNow ?? ''} placeholder={maxNow === undefined ? t('Mixed') : undefined} onChange={(m) => onChange({ max_value: m || null })} />
            </div>
          )}
        </>
      )}
      {nodes.length > 0 && isGridLike(mode) && (
        <>
          {toggle(t('Shown'), (v) => v.is_show !== false, 'is_show')}
          {toggle(t('Filter by it'), (v) => !!v.is_criteria, 'is_criteria')}
          <Input label={t('Width (px)')} size="sm" type="number" placeholder={width === undefined ? t('Mixed') : undefined} value={width === undefined ? '' : String(width)} onChange={(w) => onChange({ column_width: w || null } as Partial<ParamValues>)} />
          <Input label={t('Format')} size="sm" placeholder={mask === undefined ? t('Mixed') : undefined} value={mask ?? ''} onChange={(m) => onChange({ data_mask: m || null })} tooltip={t('e.g. #,##0.00')} />
        </>
      )}
      <p className="text-xs text-tertiary">{t('Ctrl or Shift + click a part to add it or take it away.')}</p>
    </Section>
  );
}

export function ActionInspector({
  node,
  targets,
  onChange,
  onForm,
  onOpen,
}: {
  node: ActionNode;
  targets: Target[];
  onChange: (patch: Partial<ActionValues>) => void;
  /** Sets the form it opens (a Target value). */
  onForm: (value: string) => void;
  onOpen?: () => void;
}) {
  const v = node.values;
  const form = targetValue(v.form_meta_id, node.formKey);
  const formName = targets.find((x) => x.value === form)?.label ?? null;
  const type = targetType(v.action);
  // json_config.when: the rows the button is there for (render/actionWhen); empty drops the key.
  const when = typeof v.json_config?.when === 'string' ? v.json_config.when : '';
  const setWhen = (next: string) => {
    const { when: _old, ...rest } = v.json_config ?? {};
    const json_config = next ? { ...rest, when: next } : rest;
    onChange({ json_config: Object.keys(json_config).length ? json_config : null });
  };
  // json_config.open_in: where its form opens, as a drilldown's; a modal (the default) drops the key.
  const openIn = typeof v.json_config?.open_in === 'string' ? v.json_config.open_in : 'modal';
  const setOpenIn = (next: string) => {
    const { open_in: _old, ...rest } = v.json_config ?? {};
    const json_config = next !== 'modal' ? { ...rest, open_in: next } : rest;
    onChange({ json_config: Object.keys(json_config).length ? json_config : null });
  };

  // json_config.class: its look; empty drops the key (the usual look for its kind).
  const setClass = (next: string) => {
    const { class: _old, ...rest } = v.json_config ?? {};
    const json_config = next ? { ...rest, class: next } : rest;
    onChange({ json_config: Object.keys(json_config).length ? json_config : null });
  };

  function setKind(action: ActionKind) {
    const usual = KINDS.find((k) => k.value === v.action)?.label;
    const label = !v.label || v.label === t(usual ?? '') ? t(KINDS.find((k) => k.value === action)!.label) : v.label;
    const { form_meta_id: _form, ...next } = buttonValues(action, label);
    onChange({ ...next, icon_cls: v.icon_cls, get_meta_id: action === 'import' ? null : v.get_meta_id });
    // A form, an import and a stage query are different kinds of meta.
    if (targetType(action) !== type) onForm('');
  }

  return (
    <>
      <Section title={t('Button')}>
        <NativeSelect label={t('Does')} value={v.action} onChange={(e) => setKind(e.target.value as ActionKind)} options={KINDS.map((k) => ({ label: t(k.label), value: k.value }))} />
        <Input label={t('Label')} size="sm" value={v.label} onChange={(label) => onChange({ label })} />
        <NativeSelect label={t('Class')} value={typeof v.json_config?.class === 'string' ? v.json_config.class : ''} onChange={(e) => setClass(e.target.value)} options={[{ label: t('Usual for this kind'), value: '' }, ...ACTION_CLASSES.map((c) => ({ label: t(c.label), value: c.value }))]} />
        <NativeSelect label={t('Icon')} value={v.icon_cls ?? ''} onChange={(e) => onChange({ icon_cls: e.target.value || null })} options={ICONS.map((i) => ({ label: i || t('Usual for this kind'), value: i }))} />
        {node.id ? <p className="text-xs text-quaternary">{t('Saved as button #{id}', { id: node.id })}</p> : <Badge type="color" size="sm" color="brand">{t('New: saved with the next Save')}</Badge>}
      </Section>

      <Section title={t('Connected to')}>
        <TargetPicker
          label={type === 'excel_import' ? t('Excel import') : type === 'stage_query' ? t('Stage query') : t('Form')}
          targets={targets}
          types={[type]}
          value={form}
          onChange={onForm}
          warning={!form ? t('Needed before Save.') : undefined}
          hint={v.action === 'delete' ? t('The row is removed from this form’s table.') : t('The form this button opens.')}
        />
        {type === 'form' && <OpenScreen onOpen={onOpen} name={formName} />}
        {v.action !== 'delete' && v.action !== 'import' && (
          <TargetPicker
            label={t('Get (opens with)')}
            targets={targets}
            types={['get']}
            value={v.get_meta_id ? String(v.get_meta_id) : ''}
            onChange={(g) => onChange({ get_meta_id: g && !g.startsWith('k:') ? Number(g) : null })}
            hint={t('Decides the values the form opens with.')}
          />
        )}
      </Section>

      <Section title={t('Placement')}>
        <Toggle end label={t('Needs a picked row')} isSelected={v.needs_row} onChange={(needs_row) => onChange({ needs_row })} />
        <Toggle end label={t('Show in the toolbar')} isSelected={v.show_in_toolbar} onChange={(show_in_toolbar) => onChange({ show_in_toolbar })} />
        <Toggle end label={t('Show on each row')} isSelected={v.show_in_row} onChange={(show_in_row) => onChange({ show_in_row })} />
        {(v.needs_row || v.action === 'consolidate') && (
          <Input
            label={t('Show when')}
            size="sm"
            isOptional
            labelTooltip={t(BUTTON_WHEN_TIP)}
            value={when}
            onChange={setWhen}
            inputClassName="font-mono"
            placeholder="type_id == 1"
            hint={t('Empty: every row.')}
          />
        )}
        {type === 'form' && v.action !== 'delete' && (
          <NativeSelect
            label={t('Opens in')}
            value={openIn}
            onChange={(e) => setOpenIn(e.target.value)}
            options={[
              { label: t('In a modal'), value: 'modal' },
              { label: t('In a drawer'), value: 'drawer' },
              { label: t('Full screen'), value: 'page' },
            ]}
          />
        )}
      </Section>

      {v.action !== 'import' && (
        <Section title={t('Advanced')}>
          <JsonField
            key={`${node.key}-${v.action}-${when}-${openIn}`}
            label={t('Settings (JSON)')}
            hint={t('params: which field of the picked row fills each :parameter. For edit and delete, "id" is the record.')}
            value={v.json_config}
            onChange={(json_config) => onChange({ json_config: json_config as ActionValues['json_config'] })}
          />
        </Section>
      )}
    </>
  );
}
