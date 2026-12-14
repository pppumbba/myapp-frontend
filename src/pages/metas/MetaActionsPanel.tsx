import { useEffect, useState, type FormEvent } from 'react';
import { Edit01, Plus, Trash01 } from '@untitledui/icons';
import { CodeEditor } from '@/components/CodeEditor';
import { ApiError } from '../../lib/api';
import { metaApi, type ActionKind, type Meta, type MetaAction, type MetaActionInput, type MetaOption } from '../../lib/metaApi';
import { Alert, IconAction } from '../../components/ui';
import { ConfirmDialog, Modal } from '../../components/Modal';
import { Section } from '../../components/form';
import { Badge } from '@/components/base/badges/badges';
import { ButtonGroup, ButtonGroupItem } from '@/components/base/button-group/button-group';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { NativeSelect } from '@/components/base/select/select-native';
import { MetaLookupField, metaChoices } from './MetaLookupField';
import { TextArea } from '@/components/base/textarea/textarea';
import { Toggle } from '@/components/base/toggle/toggle';
import { t } from '@/i18n';
import { SaveButton } from '@/components/SaveButton';
import { IconPicker } from '../../components/IconPicker';
import { actionIcons } from '../../render/GridView';
import { BUTTON_WHEN_TIP } from '../../render/actionWhen';
import { ACTION_CLASSES, actionLook } from '../../render/actionClass';
import { cx } from '@/utils/cx';

const KINDS: { value: ActionKind; label: string; hint: string }[] = [
  { value: 'add', label: 'Add', hint: 'Opens the form empty (or filled by the get) to add a record.' },
  { value: 'edit', label: 'Edit', hint: 'Opens the form with the picked row; saving updates it.' },
  { value: 'delete', label: 'Delete', hint: "Removes the picked row from the form's table, after a confirm." },
  { value: 'custom', label: 'Custom', hint: 'Opens the form to add a record, filled from the picked row by the get.' },
  { value: 'import', label: 'Import', hint: 'Loads an Excel file into a table through an Excel import meta.' },
  { value: 'stage_query', label: 'Stage query', hint: 'Runs a stage query; the get (or the picked row) fills its parameters first.' },
  { value: 'consolidate', label: 'Consolidate', hint: "Merges the picked rows into one new record of the form, lines included: each field by its Group (sum, avg, concat…). With a get, its rows for each picked record are merged." },
];

/** The kind of meta a button points at: a form, an Excel import or a stage query. */
const targetOf = (kind: ActionKind) => (kind === 'import' || kind === 'stage_query' ? kind : 'form');

interface ActionForm {
  action: ActionKind;
  label: string;
  icon_cls: string;
  form_meta_id: string;
  get_meta_id: string;
  needs_row: boolean;
  show_in_toolbar: boolean;
  show_in_row: boolean;
  order_number: string;
  /** json_config.params as text: { "get parameter": "row field" }. */
  params: string;
  /** json_config.when: criteria on the row's fields; the button is there only for rows that meet it. */
  when: string;
  /** json_config.open_in: where the form opens, as a drilldown's. */
  open_in: 'modal' | 'drawer' | 'page';
  /** json_config.class: its look (success, info, warning…); empty: the usual for its kind. */
  class: string;
}

/** Buttons that open their form (not delete, an import or a stage query) can say where it opens. */
const opensForm = (kind: ActionKind) => kind !== 'delete' && targetOf(kind) === 'form';

function toForm(a: MetaAction | null, next: number): ActionForm {
  return {
    action: a?.action ?? 'add',
    label: a?.label ?? t('Add'),
    icon_cls: a?.icon_cls ?? '',
    form_meta_id: a?.form_meta_id ? String(a.form_meta_id) : '',
    get_meta_id: a?.get_meta_id ? String(a.get_meta_id) : '',
    needs_row: a?.needs_row ?? false,
    show_in_toolbar: a?.show_in_toolbar ?? true,
    show_in_row: a?.show_in_row ?? false,
    order_number: String(a?.order_number ?? next),
    params: a?.json_config?.params ? JSON.stringify(a.json_config.params, null, 2) : '',
    when: a?.json_config?.when ?? '',
    open_in: a?.json_config?.open_in ?? 'modal',
    class: a?.json_config?.class ?? '',
  };
}

/**
 * The toolbar of a datagrid: which buttons it has, the form each opens, and the get meta
 * that decides what the form opens with (backend: meta_actions).
 */
export function MetaActionsPanel({ meta, options }: { meta: Meta; options: MetaOption[] }) {
  const [actions, setActions] = useState<MetaAction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // undefined: closed, null: adding, otherwise the action being edited.
  const [editing, setEditing] = useState<MetaAction | null | undefined>(undefined);
  const [form, setForm] = useState<ActionForm>(() => toForm(null, 1));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<MetaAction | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const forms = options.filter((o) => o.type === 'form');
  const gets = options.filter((o) => o.type === 'get');
  const imports = options.filter((o) => o.type === 'excel_import');
  const stageQueries = options.filter((o) => o.type === 'stage_query');

  async function load() {
    try {
      setActions(await metaApi.actions(meta.id));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('The toolbar could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // Loads once per grid.
  }, [meta.id]);

  function open(a: MetaAction | null) {
    setForm(toForm(a, actions.length + 1));
    setFieldErrors({});
    setEditing(a);
  }

  const set = <K extends keyof ActionForm>(k: K, v: ActionForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const fe = (k: string) => fieldErrors[k]?.[0];

  // Picking a kind fills in the usual label and row settings, unless they've been changed.
  function setKind(kind: ActionKind) {
    setForm((f) => {
      const usual = KINDS.find((k) => k.value === f.action)?.label;
      const needsRow = kind !== 'add' && kind !== 'import';
      return {
        ...f,
        action: kind,
        label: !f.label || f.label === usual ? KINDS.find((k) => k.value === kind)!.label : f.label,
        needs_row: needsRow,
        // Edit and Delete sit on each row, so they stay out of the toolbar (its ⋯ menu still has them).
        show_in_row: kind === 'edit' || kind === 'delete',
        show_in_toolbar: kind !== 'edit' && kind !== 'delete',
        params: needsRow && !f.params ? '{\n  "id": "id"\n}' : kind === 'import' ? '' : f.params,
        // A form, an import and a stage query are different kinds of meta.
        form_meta_id: targetOf(kind) === targetOf(f.action) ? f.form_meta_id : '',
        get_meta_id: kind === 'import' ? '' : f.get_meta_id,
      };
    });
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    let params: Record<string, string> | undefined;
    try {
      params = form.params.trim() ? JSON.parse(form.params) : undefined;
    } catch {
      setFieldErrors({ params: [t('This is not valid JSON.')] });
      return;
    }
    // Only a button on a row has a row to check.
    const when = form.action === 'consolidate' || form.needs_row ? form.when.trim() : '';
    const input: MetaActionInput = {
      action: form.action,
      label: form.label.trim(),
      icon_cls: form.icon_cls || null,
      form_meta_id: form.form_meta_id ? Number(form.form_meta_id) : null,
      get_meta_id: form.get_meta_id ? Number(form.get_meta_id) : null,
      needs_row: form.action === 'consolidate' || form.needs_row,
      show_in_toolbar: form.show_in_toolbar,
      show_in_row: form.show_in_row,
      order_number: Number(form.order_number) || 1,
      json_config: (() => {
        // A modal is the default, so it's left out.
        const openIn = opensForm(form.action) && form.open_in !== 'modal' ? form.open_in : null;
        const cls = form.class || null;
        return params || when || openIn || cls ? { ...(params && { params }), ...(when && { when }), ...(openIn && { open_in: openIn }), ...(cls && { class: cls }) } : null;
      })(),
    };
    setSaving(true);
    setFieldErrors({});
    try {
      if (editing) await metaApi.updateAction(editing.id, input);
      else await metaApi.createAction(meta.id, input);
      setEditing(undefined);
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.errors) setFieldErrors(err.errors);
      else setError(err instanceof ApiError ? err.message : t('The button could not be saved.'));
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await metaApi.removeAction(deleting.id);
      setDeleting(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('The button could not be removed.'));
      setDeleting(null);
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <section aria-labelledby="toolbar-heading">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="toolbar-heading" className="text-lg font-semibold text-primary">
            {t('Toolbar')}
          </h2>
          <p className="text-sm text-tertiary">{meta.type?.code === 'datagrid' || !meta.type ? t('Buttons on this grid. Each opens a form; a get decides the values the form opens with.') : t('Buttons in its toolbar (those needing no record) and in a record’s right-click menu. Each opens a form; a get decides the values the form opens with.')}</p>
        </div>
        <Button size="sm" iconLeading={Plus} onPress={() => open(null)}>
          {t('Add button')}
        </Button>
      </div>

      {error && !editing && (
        <div className="mb-3">
          <Alert>{error}</Alert>
        </div>
      )}

      {loading ? (
        <div className="h-24 animate-pulse rounded-xl bg-primary shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)] motion-reduce:animate-none" />
      ) : actions.length ? (
        <ul className="divide-y divide-secondary overflow-hidden rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
          {actions.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className="w-6 text-sm text-quaternary tabular-nums">{a.order_number}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-primary">{a.label}</p>
                <p className="truncate text-xs text-tertiary">
                  {a.form ? `${a.action === 'import' ? 'Import' : a.action === 'stage_query' ? t('Stage query') : 'Form'}: ${a.form.name}` : t('No form')}
                  {a.get ? ` · ${t('Get: {name}', { name: a.get.name })}` : ''}
                </p>
              </div>
              <div className="hidden flex-wrap gap-1 sm:flex">
                <Badge type="color" size="sm" color={a.action === 'delete' ? 'error' : a.action === 'add' ? 'brand' : 'gray'}>
                  {a.action}
                </Badge>
                {a.needs_row && (
                  <Badge type="color" size="sm" color="gray">
                    {t('Needs a row')}
                  </Badge>
                )}
                {a.show_in_row && (
                  <Badge type="color" size="sm" color="gray">
                    {a.show_in_toolbar ? t('On each row') : t('Only on each row')}
                  </Badge>
                )}
                {!a.show_in_toolbar && !a.show_in_row && (
                  <Badge type="color" size="sm" color="gray">
                    {t('Right-click only')}
                  </Badge>
                )}
              </div>
              <IconAction icon={Edit01} label={t('Edit {name}', { name: a.label })} onPress={() => open(a)} />
              <IconAction icon={Trash01} danger label={t('Remove {name}', { name: a.label })} onPress={() => setDeleting(a)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl bg-primary px-4 py-5 text-sm text-tertiary ring-1 ring-secondary ring-inset">
          {meta.type?.code === 'datagrid' || !meta.type ? t('No buttons yet, so this grid is read-only. Add one to open a form from it.') : t('No buttons yet.')}
        </p>
      )}

      {editing !== undefined && (
        <Modal title={editing ? t('Edit {name}', { name: editing.label }) : t('Add a toolbar button')} onClose={() => setEditing(undefined)} size="lg">
          <form onSubmit={onSave} className="modal-split space-y-5">
            <div className="modal-scroll space-y-5">
            {error && <Alert>{error}</Alert>}
            <Section title={t('Button')}>
              <div className="grid gap-4 sm:grid-cols-2">
                <NativeSelect
                  label={t('Does')}
                  value={form.action}
                  onChange={(e) => setKind(e.target.value as ActionKind)}
                  hint={fe('action') ?? t(KINDS.find((k) => k.value === form.action)?.hint ?? '')}
                  options={KINDS.map((k) => ({ label: t(k.label), value: k.value }))}
                />
                <Input label={t('Label')} isRequired value={form.label} onChange={(v) => set('label', v)} isInvalid={!!fe('label')} hint={fe('label')} />
                <IconPicker
                  label={t('Icon')}
                  icons={actionIcons}
                  value={form.icon_cls}
                  onChange={(v) => set('icon_cls', v ?? '')}
                  noneLabel={t('Usual for this kind')}
                />
                <ClassPicker value={form.class} onChange={(v) => set('class', v)} />
                <Input label={t('Order')} type="number" value={form.order_number} onChange={(v) => set('order_number', v)} isInvalid={!!fe('order_number')} hint={fe('order_number')} />
              </div>
            </Section>

            <Section title={t('Connected to')}>
              <div className="grid gap-4 sm:grid-cols-2">
                {form.action === 'import' ? (
                  <MetaLookupField
                    label={t('Excel import')}
                    isRequired
                    placeholder={t('Choose an import…')}
                    value={form.form_meta_id}
                    onChange={(v) => set('form_meta_id', v)}
                    hint={fe('form_meta_id') ?? (imports.length ? t('Says which columns the file has and where they go.') : t('No Excel import metas yet. Create one on the Metas page.'))}
                    items={metaChoices(imports)}
                  />
                ) : form.action === 'stage_query' ? (
                  <MetaLookupField
                    label={t('Stage query')}
                    isRequired
                    placeholder={t('Choose a stage query…')}
                    value={form.form_meta_id}
                    onChange={(v) => set('form_meta_id', v)}
                    hint={fe('form_meta_id') ?? (stageQueries.length ? t('The query this button runs, after a dry-run check.') : t('No stage queries yet. Create one on the Metas page.'))}
                    items={metaChoices(stageQueries)}
                  />
                ) : (
                  <MetaLookupField
                    label={t('Form')}
                    isRequired
                    placeholder={t('Choose a form…')}
                    value={form.form_meta_id}
                    onChange={(v) => set('form_meta_id', v)}
                    hint={fe('form_meta_id') ?? (form.action === 'delete' ? t('The row is removed from this form’s table.') : t('The form this button opens.'))}
                    items={metaChoices(forms)}
                  />
                )}
                {form.action !== 'delete' && form.action !== 'import' && (
                  <MetaLookupField
                    label={t('Get (opens with)')}
                    value={form.get_meta_id}
                    onChange={(v) => set('get_meta_id', v)}
                    hint={
                      fe('get_meta_id') ??
                      (!gets.length
                        ? t('No get metas yet. Create one on the Metas page.')
                        : form.action === 'stage_query'
                          ? t('Its first row fills the parameters with the same names.')
                          : form.action === 'consolidate'
                            ? t('Run once for each picked record; all its rows are merged (a get joining the lines gives a row per line).')
                            : t('Decides the values the form opens with.'))
                    }
                    placeholder={form.action === 'edit' ? t('The row from the form’s table') : form.action === 'stage_query' ? t('The picked row (by Parameters)') : form.action === 'consolidate' ? t('The picked rows themselves') : t('Nothing (empty form)')}
                    items={metaChoices(gets)}
                  />
                )}
              </div>
              {form.action !== 'import' && (
              <CodeEditor
                language="json"
                label={t('Parameters')}
                rows={3}
                value={form.params}
                onChange={(v) => set('params', v)}
                placeholder={"{ \"id\": \"id\" }"}
                isInvalid={!!fe('params') || !!fe('json_config.params')}
                hint={
                  fe('params') ??
                  fe('json_config.params') ??
                  (form.action === 'stage_query' && !form.get_meta_id
                    ? t('Which field of the picked row fills each :parameter of the stage query.')
                    : t("Which field of the picked row fills each :parameter of the get. For edit and delete, \"id\" is the record opened or removed."))
                }
              />
              )}
            </Section>

            <Section title={t('Placement')}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Toggle label={t('Needs a picked row')} hint={form.action === 'consolidate' ? t('Always: it merges the picked rows. Its grid gets checkboxes to pick them.') : t('Disabled until a row is picked.')} isSelected={form.action === 'consolidate' || form.needs_row} isDisabled={form.action === 'consolidate'} onChange={(v) => set('needs_row', v)} />
                <Toggle label={t('Show in the toolbar')} hint={t('A button above the grid.')} isSelected={form.show_in_toolbar} onChange={(v) => set('show_in_toolbar', v)} />
                <Toggle label={t('Show on each row')} hint={t('An icon at the end of every row.')} isSelected={form.show_in_row} onChange={(v) => set('show_in_row', v)} />
              </div>
              {(form.action === 'consolidate' || form.needs_row) && (
                <div className="mt-4">
                  <Input
                    label={t('Show when')}
                    isOptional
                    labelTooltip={t(BUTTON_WHEN_TIP)}
                    value={form.when}
                    onChange={(v) => set('when', v)}
                    inputClassName="font-mono"
                    placeholder="type_id == 1"
                    isInvalid={!!fe('json_config.when')}
                    hint={fe('json_config.when') ?? t('Empty: every row.')}
                  />
                </div>
              )}
              {opensForm(form.action) && (
                <div className="mt-4 space-y-1.5">
                  <p className="text-sm font-medium text-secondary">{t('Opens in')}</p>
                  <ButtonGroup
                    size="sm"
                    aria-label={t('Opens in')}
                    selectionMode="single"
                    disallowEmptySelection
                    selectedKeys={[form.open_in]}
                    onSelectionChange={(keys) => set('open_in', [...keys][0] as ActionForm['open_in'])}
                  >
                    <ButtonGroupItem id="modal">{t('In a modal')}</ButtonGroupItem>
                    <ButtonGroupItem id="drawer">{t('In a drawer')}</ButtonGroupItem>
                    <ButtonGroupItem id="page">{t('Full screen')}</ButtonGroupItem>
                  </ButtonGroup>
                </div>
              )}
            </Section>

            </div>
            <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-5">
              <Button size="xs" color="secondary" onPress={() => setEditing(undefined)}>
                {t('Cancel')}
              </Button>
              <SaveButton size="xs" type="submit" isLoading={saving} showTextWhileLoading>
                {editing ? t('Save changes') : t('Add button')}
              </SaveButton>
            </div>
          </form>
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog
          title={t('Remove {name}?', { name: deleting.label })}
          message={t('The button disappears from the grid. The form and get it used are kept.')}
          confirmLabel={t('Remove button')}
          busy={deleteBusy}
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  );
}

/** The button's class: a row of sample buttons, each in its own look (hover and pressed included). */
function ClassPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5 sm:col-span-2">
      <p className="text-sm font-medium text-secondary">{t('Class')}</p>
      <div role="group" aria-label={t('Class')} className="flex flex-wrap gap-2">
        {[{ value: '', label: 'Usual for this kind' }, ...ACTION_CLASSES].map((c) => {
          const look = c.value ? actionLook({ action: 'edit', json_config: { class: c.value } } as MetaAction) : { color: 'secondary' as const };
          const on = value === c.value;
          return (
            <Button
              key={c.value || 'usual'}
              size="xs"
              {...look}
              className={cx(look.className, on && 'outline-2 outline-offset-2 outline-brand')}
              onPress={() => onChange(c.value)}
            >
              {t(c.label)}
              {on && <span className="sr-only"> ({t('chosen')})</span>}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
