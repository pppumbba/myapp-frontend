import { useState, type ReactNode } from 'react';
import { ArrowUpRight } from '@untitledui/icons';
import { ApiError } from '../lib/api';
import { dataApi, type DataRow } from '../lib/dataApi';
import type { Meta, MetaAction, MetaParam } from '../lib/metaApi';
import { useAuth } from '../auth/AuthContext';
import { ContextMenu, pointOf, type MenuEntry, type MenuPoint } from '../components/ContextMenu';
import { ConfirmDialog } from '../components/Modal';
import { actionFits } from './actionWhen';
import { useUserVars } from './useUserVars';
import { primaryKey, title, useActions } from './definitions';
import { drilldownOf, drillParams, useDrilldown } from './drilldown';
import type { Filters } from './GridFilters';
import { abilityOf, actionParams, ActionDialog, iconOf, ImportDialog, StageQueryDialog, type Running } from './GridView';
import { t } from '@/i18n';

/**
 * A screen of records other than a grid (a gantt, a calendar) with the grid's buttons (meta_actions)
 * and drilldown: buttons needing no record go in its toolbar; a record's right-click menu has its
 * drilldown, then the buttons for it (Delete last). Opening a record takes its drilldown, else its
 * Edit button; adding is its Add button, its form starting with addDefaults (e.g. the picked day).
 * Consolidate, which picks several rows, is left out.
 */
export function useRecordActions({
  meta,
  params,
  scope,
  nameOf,
  onChanged,
  onError,
  addDefaults,
}: {
  meta: Meta;
  params: MetaParam[];
  scope?: Filters;
  /** How a record is named in menus and dialogs. */
  nameOf: (row: DataRow) => string;
  /** A button changed records: they are to be loaded again. */
  onChanged: () => void;
  onError: (message: string) => void;
  /** What an Add button's form starts with when nothing else is given. */
  addDefaults?: () => DataRow;
}) {
  const actions = useActions(meta.id);
  const { can } = useAuth();
  const userVars = useUserVars();
  const drill = useDrilldown();
  const rowDrill = drill ? drilldownOf(meta.json_config) : null;
  const key = primaryKey(params);
  const [running, setRunning] = useState<Running | null>(null);
  const [deleting, setDeleting] = useState<Running | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [menu, setMenu] = useState<{ at: MenuPoint; row: DataRow } | null>(null);

  const usable = (actions ?? []).filter((a) => a.action !== 'consolidate' && can(a.form_meta_id, abilityOf[a.action]));
  const fits = (a: MetaAction, row?: DataRow | null) => actionFits(a, row, userVars);
  /** The toolbar's buttons: those shown there that need no record, Add first. */
  const listed = usable.filter((a) => a.show_in_toolbar && !a.needs_row && fits(a, null));
  const toolbar = [...listed.filter((a) => a.action === 'add'), ...listed.filter((a) => a.action !== 'add')];
  /** The button that adds a record: the toolbar's, else any this person may use. */
  const add = toolbar.find((a) => a.action === 'add') ?? usable.find((a) => a.action === 'add' && fits(a, null));
  const editFor = (row: DataRow) => usable.find((a) => a.action === 'edit' && fits(a, row));
  /** The form records are changed through (dragging a bar saves through it): the first Edit button's. */
  const editForm = usable.find((a) => a.action === 'edit')?.form_meta_id ?? null;

  const run = (action: MetaAction, row?: DataRow, defaults?: DataRow) => {
    if ((row && !fits(action, row)) || (action.needs_row && !row) || !action.form_meta_id) return;
    if (action.action === 'delete') setDeleting({ action, row });
    else setRunning({ action, row, defaults: defaults ?? (action.action === 'add' ? addDefaults?.() : undefined) });
  };

  /** Opens the record's drilldown; false when the screen has none. */
  const openDrill = (row: DataRow): boolean => {
    if (!rowDrill || !drill) return false;
    drill({ metaId: rowDrill.meta_id, params: drillParams(rowDrill, row), open: rowDrill.open_in, label: nameOf(row) || title(meta) });
    return true;
  };

  /** Opens a record: its drilldown, else its Edit button's form; false when it has neither. */
  const openRecord = (row: DataRow): boolean => {
    if (openDrill(row)) return true;
    const edit = editFor(row);
    if (edit) run(edit, row);
    return !!edit;
  };

  const entries = (row: DataRow): MenuEntry[] => {
    const forRow = usable.filter((a) => fits(a, row));
    const entry = (a: MetaAction): MenuEntry => ({ key: `a${a.id}`, label: a.label, icon: iconOf(a), danger: a.action === 'delete', onSelect: () => run(a, row) });
    return [
      ...(rowDrill ? [{ key: 'drill', label: rowDrill.label || t('Open'), icon: ArrowUpRight, onSelect: () => openDrill(row) }] : []),
      ...forRow.filter((a) => a.action !== 'delete').map(entry),
      { key: 's1', separator: true as const },
      ...forRow.filter((a) => a.action === 'delete').map(entry),
    ];
  };
  const hasMenu = !!rowDrill || usable.length > 0;

  /** For a record's onContextMenu: its menu, when it has anything in it. */
  const openMenu = (e: React.MouseEvent, row: DataRow) => {
    if (!hasMenu) return;
    e.preventDefault();
    e.stopPropagation();
    setMenu({ at: pointOf(e), row });
  };

  async function confirmDelete() {
    if (!deleting?.row || !deleting.action.form_meta_id) return;
    setDeleteBusy(true);
    try {
      await dataApi.remove(deleting.action.form_meta_id, actionParams(deleting.action, deleting.row, key).id || String(deleting.row[key]));
      onChanged();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : t('The record could not be deleted.'));
    } finally {
      setDeleting(null);
      setDeleteBusy(false);
    }
  }

  const rowName = (row?: DataRow) => (row ? nameOf(row) : '');
  const done = () => {
    setRunning(null);
    onChanged();
  };
  const formId = running?.action.form_meta_id;

  const element: ReactNode = (
    <>
      {menu && <ContextMenu at={menu.at} title={nameOf(menu.row) || title(meta)} entries={entries(menu.row)} onClose={() => setMenu(null)} />}

      {running && formId && running.action.action === 'import' && (
        <ImportDialog label={running.action.label} importId={formId} onClose={() => setRunning(null)} onDone={done} />
      )}
      {running && formId && running.action.action === 'stage_query' && (
        <StageQueryDialog
          running={running}
          queryId={formId}
          params={actionParams(running.action, running.row, key)}
          rowName={rowName(running.row)}
          onClose={(ran) => (ran ? done() : setRunning(null))}
        />
      )}
      {running && formId && running.action.action !== 'import' && running.action.action !== 'stage_query' && (
        <ActionDialog
          running={running}
          formId={formId}
          recordId={running.action.action === 'edit' && running.row ? actionParams(running.action, running.row, key).id || String(running.row[key]) : null}
          fillParams={actionParams(running.action, running.row, key)}
          rowName={rowName(running.row)}
          scope={scope}
          onClose={() => setRunning(null)}
          onSaved={(next) => {
            if (next !== 'new') setRunning(null);
            onChanged();
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={t('{action} this record?', { action: deleting.action.label })}
          message={rowName(deleting.row) ? t('"{name}" will be removed. This can\'t be undone.', { name: rowName(deleting.row) }) : t("It will be removed. This can't be undone.")}
          confirmLabel={deleting.action.label}
          busy={deleteBusy}
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      )}
    </>
  );

  return { toolbar, add, editForm, run, openRecord, canOpen: !!rowDrill || usable.some((a) => a.action === 'edit'), openMenu, hasMenu, element };
}
