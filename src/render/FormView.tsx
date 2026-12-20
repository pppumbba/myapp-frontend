import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Brush01, Check, CheckCircle, ClockRewind, CreditCard02, Plus, Printer, ReceiptCheck } from '@untitledui/icons';
import { CanvaFillModal } from './CanvaFillModal';
import { filesOf } from './FileField';
import type { CanvaSettings } from '../lib/designApi';
import type { FileInfo } from '../lib/contentApi';
import { PayModal } from './PayModal';
import { EBarimtModal } from './EBarimtModal';
import type { PaySettings } from '../lib/paymentsApi';
import { Tab, TabList, TabPanel, Tabs } from '@/components/application/tabs/tabs';
import { cx } from '@/utils/cx';
import { Modal } from '../components/Modal';
import { ReportView } from './ReportView';
import { RecordHistory } from './RecordHistory';
import { ApiError } from '../lib/api';
import { dataApi, type DataRow } from '../lib/dataApi';
import type { ProcessRun } from '../lib/processFlowApi';
import type { MetaParam } from '../lib/metaApi';
import { Alert } from '../components/ui';
import { Button } from '@/components/base/buttons/button';
import { ComboField } from '../components/ComboField';
import { DatePicker } from '../components/DatePicker';
import { TimePicker } from '../components/TimePicker';
import { limitsOf } from './dateLimits';
import { Input } from '@/components/base/input/input';
import { DecimalInput } from '@/components/DecimalInput';
import { TextArea } from '@/components/base/textarea/textarea';
import { Toggle } from '@/components/base/toggle/toggle';
import { formatNumber } from './Cell';
import { blankLine, DetailSection, detailPayload, isViewOnly, lineAmount, newLines, startLines, type Line } from './DetailLines';
import { GlBalance, GlEntrySection } from './GlEntry';
import { applyFormulas, formulaOf } from './formula';
import { autonumberFields, autonumberOf, detailParams, filledFrom, isOneToOne, optionsOf, primaryKey, title, useDetailTree, useMetaDef, visibleParams } from './definitions';
import { startValues, toPayload, type Values } from './formValues';
import { withLookupRows, type LookupRowCache } from './lookupRows';
import { useDrilldown } from './drilldown';
import { LookupCriteriaProvider, type LookupCriteria } from './lookupCriteria';
import { lineChanges, runScript, scriptChanges, scriptsOf, usesClicks, type ScriptContext, type ScriptEvent, type ScriptKind, type ScriptState } from './formScript';
import { LookupField } from './LookupField';
import { FileField } from './FileField';
import { MapField } from './MapField';
import { DocumentCard, DocumentEditor } from './DocumentEditor';
import type { MetaDef } from './definitions';
import { isFileParam } from '../lib/contentApi';
import { useAuth } from '../auth/AuthContext';
import { useAppMetaId } from './appContext';
import { criteriaPasses, type CriteriaVars } from './criteria';
import { useUserVars } from './useUserVars';
import type { DetailNode } from './definitions';
import { BlurWords, wordCount } from '../components/motion';
import { CheckIcon } from '../components/animated-icons/CheckIcon';
import type { AnimatedIconHandle } from '../components/animated-icons/BellIcon';
import { t } from '@/i18n';
import { useFormShortcuts, type FormShortcut } from './formShortcuts';
import { FORM_GRID, FORM_ROW, formSpan } from './fieldWidth';

/** A field's place in the form grid: its width (json_config.width), else the whole row when its type needs it. */
const span = (f: MetaParam) =>
  formSpan(f, f.render_type === 'textarea' || f.data_type === 'text' || f.data_type === 'boolean' || f.data_type === 'document' || f.data_type === 'map' || isFileParam(f));

const pulse = 'animate-pulse motion-reduce:animate-none';

/**
 * Shown while a form loads: its own fields' shape once the definition is in (generic before
 * that), so the modal doesn't jump when the form arrives.
 */
function FormSkeleton({ fields, details }: { fields: MetaParam[]; details: number }) {
  const slots: (MetaParam | null)[] = fields.length ? fields.slice(0, 12) : Array<null>(8).fill(null);
  return (
    <div className="space-y-5" aria-busy="true" data-skeleton="" aria-label={t('Loading')}>
      <div className={`grid gap-x-4 gap-y-4 ${FORM_GRID}`}>
        {slots.map((f, i) => (
          <div key={f?.field_path ?? i} className={f ? span(f) : 'sm:col-span-2'}>
            <div className={`${pulse} mb-2 h-3 rounded bg-tertiary`} style={{ width: `${30 + ((i * 17) % 35)}%` }} />
            <div className={`${pulse} ${f && (f.render_type === 'textarea' || f.data_type === 'text') ? 'h-20' : 'h-10'} rounded-lg bg-secondary`} />
          </div>
        ))}
      </div>
      {Array.from({ length: details }, (_, i) => (
        <div key={i} className={`${pulse} h-32 rounded-xl bg-secondary`} />
      ))}
    </div>
  );
}
/** Never changed on a document's page: what the server or the lines work out, and parts that are not values. */
const NOT_ON_PAGE = ['document', 'detail', 'subgrid', 'signature', 'button'];
/** A typed-in number, not a lookup's id or a choice from a list. */
const isNumber = (f: MetaParam) => (f.data_type === 'integer' || f.data_type === 'decimal') && !f.is_select && !optionsOf(f);

/** A calculated field's value as it reads: numbers formatted, yes/no for a boolean. */
const calculatedText = (f: MetaParam, v: string | boolean | undefined) =>
  typeof v === 'boolean' ? (v ? t('Yes') : t('No')) : v === '' || v === undefined ? '' : isNumber(f) ? formatNumber(Number(v)) : String(v);

/** Rows picked in a grid for its consolidate button, and the grid's filters they were picked under. */
export type Consolidating = { gridId: number; actionId: number; ids: string[]; filter?: Record<string, string>; scope?: Record<string, string> };

/**
 * A form meta as a working form. With recordId it edits that record, otherwise it adds one.
 * embedded: inside a modal opened from a grid. Otherwise it's a page of its own (e.g. a
 * "New request" menu item) and stays open for the next entry after saving.
 * defaults: starting values for a new record, e.g. the day picked on a calendar.
 * fill: a get meta and its named parameters; its first row decides the values the form
 * opens with (over the record's own values when editing).
 * consolidate: rows picked in a grid; a new record opens with them merged by the form's
 * group_type fields (lines included), from the grid's consolidate button.
 * fixed: values the record always has, e.g. a workspace's tender_id; their fields are not
 * shown, and they are sent with every save.
 * Besides Save: Save and add saves and starts a new record (json_config.save_and_add false
 * hides it); Save and print saves and prints the record with the report in
 * json_config.print_meta_id. onSaved's next is "new" when the form stays open for another.
 * A document param (data_type "document", ref_meta_id a report) opens its report's page to
 * fill in (DocumentEditor): only the fields this form lets you change can be changed there,
 * and its Save and print prints that report.
 * Detail params (data_type "detail") add editable line items, saved with the record. A
 * detail's json_config.amount and total_field make the header total follow the lines,
 * unless the form has an event script, which then works out its fields itself (the server
 * still totals on save).
 * Scripts (see formScript.ts): the form's load, event, before_save and after_save scripts,
 * and each line form's event script for its own lines.
 */
export function FormView({
  metaId,
  recordId,
  defaults,
  fill,
  consolidate,
  fixed,
  embedded,
  onSaved,
  onCancel,
}: {
  metaId: number;
  recordId?: string | null;
  defaults?: DataRow;
  fixed?: Record<string, string>;
  fill?: { metaId: number; params: Record<string, string> };
  consolidate?: Consolidating;
  embedded?: boolean;
  onSaved?: (row: DataRow, next?: 'new') => void;
  onCancel?: () => void;
}) {
  const { def, error: defError } = useMetaDef(metaId);
  const config = def?.meta.json_config ?? {};
  const printId = typeof config.print_meta_id === 'number' ? config.print_meta_id : null;
  const { def: printDef } = useMetaDef(printId);
  // After Save and add on a record being edited, the form goes on with a new one.
  const [adding, setAdding] = useState(false);
  useEffect(() => setAdding(false), [recordId]);
  const currentId = adding ? null : (recordId ?? null);
  // Bumped to start a fresh new record.
  const [fresh, setFresh] = useState(0);
  // A record just saved with Save and print, shown with its report; closing goes on.
  const [printing, setPrinting] = useState<{ id: string; row: DataRow; def: MetaDef } | null>(null);
  // A document field open on its page, and its report (Save and print prints it).
  const [editing, setEditing] = useState<MetaParam | null>(null);
  const { def: editingDef } = useMetaDef(editing?.ref_meta_id ?? null);
  const [showHistory, setShowHistory] = useState(false);
  // A payment being taken for this record (json_config.pay).
  const [paying, setPaying] = useState(false);
  const [receipting, setReceipting] = useState(false);
  const [canvaOpen, setCanvaOpen] = useState(false);
  const pay = (config.pay ?? null) as PaySettings | null;
  // A Canva brand template filled from the saved record (json_config.canva).
  const canva = (config.canva ?? null) as CanvaSettings | null;
  const canvaField = canva ? def?.params.find((p) => p.field_path === canva.file_field) : undefined;
  const fields = useMemo(() => (def ? visibleParams(def.params, { buttons: true, primary: true }).filter((p) => !(fixed && p.field_path in fixed)) : []), [def, fixed]);
  // The details, each with its line form and the details of its lines.
  const { tree, error: lineDefError } = useDetailTree(def);
  const details = useMemo(() => (tree ?? []).map((n) => n.detail), [tree]);
  // What a detail's criteria can use besides the form's values, as the server gives it (Criteria::userVars).
  const { user } = useAuth();
  const appMetaId = useAppMetaId();
  const userVars = useUserVars();

  const [values, setValues] = useState<Values | null>(null);
  // Paid on the server: the form's own copy follows, so a later save can't undo it.
  const paidHere = useCallback(() => {
    if (pay) setValues((v) => (v && pay.set_field in v ? { ...v, [pay.set_field]: pay.set_value } : v));
  }, [pay]);
  // The file Canva made is on the record already: the form's copy of the field follows.
  const canvaMade = useCallback(
    (file: FileInfo) => {
      if (!canvaField) return;
      const key = canvaField.field_path;
      setValues((v) => (v ? { ...v, [key]: JSON.stringify(canvaField.data_type === 'multifile' ? [...filesOf(v[key]), file] : file) } : v));
    },
    [canvaField],
  );
  const [lines, setLines] = useState<Record<string, Line[]>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  /** The Save button's check: draws in on hover and after each save. */
  const saveCheck = useRef<AnimatedIconHandle>(null);
  // The forms its process flow saved along with it.
  const [alsoSaved, setAlsoSaved] = useState<ProcessRun[]>([]);
  const [nextNumbers, setNextNumbers] = useState<Record<string, string>>({});
  // The open tab or wizard step, and the furthest step reached (earlier ones can be gone back to).
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  useEffect(() => {
    setStep(0);
    setReached(0);
  }, [currentId, fresh]);

  // Scripts: the form's own, and each line form's (by detail field).
  const scripts = useMemo(() => scriptsOf(def?.meta), [def]);
  const lineScripts = useMemo(() => Object.fromEntries((tree ?? []).map((n) => [n.detail.field_path, scriptsOf(n.def.meta)])), [tree]);
  // Scripts' call() opens metas as drilldowns do.
  const drill = useDrilldown();
  // What scripts' fill() and getLookupValue() need: the fields, and how a detail's lines are made from rows.
  const scriptContext = useMemo<ScriptContext>(
    () => ({
      params: def?.params ?? [],
      details: Object.fromEntries((tree ?? []).map((n) => [n.detail.field_path, { params: n.def.params, build: (rows: DataRow[]) => newLines(n, rows) }])),
      record: { key: primaryKey(def?.params ?? []), id: currentId },
      open: drill ?? undefined,
    }),
    [def, tree, currentId, drill],
  );
  // Fields a script hid or made read-only, and what its message() calls said.
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [locked, setLocked] = useState<Set<string>>(() => new Set());
  const [notes, setNotes] = useState<string[]>([]);
  // The latest state, for scripts started by an event (state set during it isn't rendered yet).
  // Fields a script made required or not (required(f, on)), over their settings.
  const [requiredBy, setRequiredBy] = useState<Record<string, boolean>>({});
  // What a script keeps lookups to (setLookupCriteria), by path.
  const [criteria, setCriteria] = useState<LookupCriteria>({});
  const latest = useRef<ScriptState>({ values: {}, lines: {}, hidden, readonly: locked });
  /** The latest event-script run per field, so an older one finishing late is dropped (set). */
  const eventRuns = useRef<Record<string, number>>({});
  /** Fields typed in since their last event script (json_config.event_on 'blur'). */
  const typed = useRef(new Set<string>());
  latest.current = { values: values ?? {}, lines, hidden, readonly: locked, required: requiredBy, lookupCriteria: criteria };
  /** Whether the form asks for this field: as a script said (required()), else its settings. */
  const isRequired = (f: MetaParam) => requiredBy[f.field_path] ?? f.is_required;
  const mode: ScriptEvent['mode'] = currentId ? 'edit' : 'new';
  // Ctrl+S saves, Ctrl+Shift+S saves and adds (formShortcuts); what they do is set below, once the form is loaded.
  const formRef = useRef<HTMLFormElement>(null);
  const shortcut = useRef<((kind: FormShortcut) => void) | null>(null);
  useFormShortcuts(formRef, (kind) => shortcut.current?.(kind));

  // Looked-up records asked for so far (getLookupValue's records), each once.
  const lookupRows = useRef<LookupRowCache>(new Map());

  // Why a calculated field's formula failed, by field (shown under it).
  const [formulaErrors, setFormulaErrors] = useState<Record<string, string>>({});

  /**
   * Takes over what a script left: values, lines, hidden and read-only fields, with every
   * calculated field (formula.ts) worked out again from them.
   */
  function adopt(given: ScriptState) {
    let state = given;
    if (def && tree) {
      const errors: Record<string, string> = {};
      state = { ...given, ...applyFormulas(def.params, tree, given.values, given.lines, errors) };
      setFormulaErrors(errors);
    }
    latest.current = state;
    setValues(state.values);
    setLines(state.lines);
    setHidden(state.hidden);
    setLocked(state.readonly);
    setRequiredBy(state.required ?? {});
    setCriteria((c) => (JSON.stringify(c) === JSON.stringify(state.lookupCriteria ?? {}) ? c : (state.lookupCriteria ?? {})));
  }

  /**
   * Runs a script on the given state; a failing one shows its error and leaves the state as it
   * was. lineOf: a line form's script, on that line.
   */
  async function script(kind: ScriptKind, state: ScriptState, event: Omit<ScriptEvent, 'mode'>, lineOf?: { detail: string; index: number }) {
    try {
      const result = await runScript(lineOf ? (lineScripts[lineOf.detail] ?? {}) : scripts, kind, state, { ...event, mode }, lineOf, scriptContext);
      if (result.messages.length) setNotes(result.messages);
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return { state, messages: [] };
    }
  }

  // A new record shows the numbers it will get; they follow the fields that pick their format.
  const autos = useMemo(() => fields.filter((f) => autonumberOf(f)), [fields]);
  const autoDeps = useMemo(() => [...new Set(autos.flatMap((f) => autonumberFields(autonumberOf(f)!)))], [autos]);
  const autoKey = values && !currentId ? JSON.stringify(autoDeps.map((d) => values[d] ?? '')) : '';

  useEffect(() => {
    if (!def || currentId || autos.length === 0 || !values) return;
    let live = true;
    const params = Object.fromEntries(autoDeps.filter((d) => values[d] !== undefined && values[d] !== '').map((d) => [d, String(values[d])]));
    const timer = setTimeout(() => {
      dataApi.autonumber(def.meta.id, params).then(
        (numbers) => live && setNextNumbers(numbers),
        () => live && setNextNumbers({}),
      );
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [def, currentId, autos, autoKey, saved]);

  // An editable autonumber shows its next number in the field itself, following it while it's
  // left as shown; typing over it keeps what was typed. Left as shown, it's sent blank and the
  // server numbers it at save (someone else may have taken the shown one meanwhile).
  const autoShown = useRef<Record<string, string>>({});
  useEffect(() => {
    if (currentId || !values) return;
    let next: Values | null = null;
    for (const f of autos) {
      const number = nextNumbers[f.field_path];
      if (!autonumberOf(f)?.editable || !number) continue;
      const now = String(values[f.field_path] ?? '');
      if (now !== '' && now !== autoShown.current[f.field_path]) continue;
      autoShown.current[f.field_path] = number;
      if (now !== number) (next ??= { ...values })[f.field_path] = number;
    }
    if (next) {
      latest.current = { ...latest.current, values: next };
      setValues(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when new numbers come in
  }, [nextNumbers]);

  // A new record starts with one empty line per detail.
  const freshLines = () => Object.fromEntries((tree ?? []).map((n) => [n.detail.field_path, [blankLine(n)]]));

  // The get meta's values win over the record's own and over defaults.
  const fillKey = consolidate ? `c${consolidate.actionId}:${consolidate.ids.join(',')}` : fill ? `${fill.metaId}:${JSON.stringify(fill.params)}` : '';

  useEffect(() => {
    if (!def || !tree) return;
    let live = true;
    const filled: Promise<DataRow> = consolidate
      ? dataApi.consolidate(consolidate.gridId, consolidate.actionId, consolidate.ids, { filter: consolidate.filter, scope: consolidate.scope })
      : fill ? dataApi.fill(fill.metaId, fill.params) : Promise.resolve({});
    const fail = (err: unknown) => live && setLoadError(err instanceof ApiError ? err.message : t('This record could not be loaded.'));

    // The load script gets the starting values before they are shown; one that reads a lookup's
    // record (getLookupValue) waits for those records first, the rest come in after (below).
    const start = async (given: Values, givenLines: Record<string, Line[]>) => {
      setNotes([]);
      let values = given;
      let lines = givenLines;
      if (/\bgetLookupValue\b/.test(`${scripts.var_fnc ?? ''}\n${scripts.load ?? ''}`)) {
        ({ values, lines } = await withLookupRows(def.params, tree, values, lines, lookupRows.current));
      }
      const { state } = await script('load', { values, lines, hidden: new Set(), readonly: new Set() }, {});
      if (live) adopt(state);
    };

    if (!currentId) {
      filled.then((values) => {
        if (!live) return;
        // Lines it brings (a consolidate's merged lines) replace the empty first line.
        const brought = Object.fromEntries(tree.flatMap((n) => {
          const given = values[n.detail.field_path];
          const rows = Array.isArray(given) ? (given as DataRow[]) : given && typeof given === 'object' ? [given as DataRow] : [];
          return rows.length ? [[n.detail.field_path, newLines(n, rows)]] : [];
        }));
        return start(startValues(fields, null, { ...defaults, ...values }), { ...freshLines(), ...brought });
      }, fail);
    } else {
      Promise.all([dataApi.get(def.meta.id, currentId), filled]).then(([row, values]) => {
        if (!live) return;
        return start(startValues(fields, { ...row, ...values }), Object.fromEntries(tree.map((n) => [n.detail.field_path, startLines(n, row[n.detail.field_path])])));
      }, fail);
    }
    return () => {
      live = false;
    };
  }, [def, fields, tree, currentId, fillKey, fresh]);

  // Each lookup field's record, for getLookupValue: a picked one comes with the pick; one the form
  // was opened with, or a script set, is fetched here (once per record) and laid over the form as it is by then.
  useEffect(() => {
    if (!def || !tree || !values) return;
    let live = true;
    withLookupRows(def.params, tree, values, lines, lookupRows.current).then(async ({ changed }) => {
      if (!live || !changed) return;
      // The records are in the cache now: lay them over the latest state, not the one this started from.
      const now = latest.current;
      const next = await withLookupRows(def.params, tree, now.values, now.lines, lookupRows.current);
      if (live && next.changed) adopt({ ...now, values: next.values, lines: next.lines });
    });
    return () => {
      live = false;
    };
  }, [values, lines]); // eslint-disable-line react-hooks/exhaustive-deps

  if (defError || lineDefError || loadError) return <Alert>{defError ?? lineDefError ?? loadError}</Alert>;
  if (!def || !tree || !values) return <FormSkeleton fields={fields} details={def ? detailParams(def.params).length : 0} />;

  /** A field changed: take it (and what a lookup fills), then let the event script react. */
  const set = async (field: string, value: string | boolean, fill?: Record<string, string>, typing = false) => {
    setSaved(false);
    const state = { ...latest.current, values: { ...latest.current.values, ...fill, [field]: value } };
    adopt(state);
    if (typing) {
      typed.current.add(field); // json_config.event_on 'blur': the script waits for commit()
      return;
    }
    await runEvent(field, value, state);
  };

  /** A field with json_config.event_on 'blur' was left (or Enter pressed): its event script runs once, if it was typed in. */
  const commit = async (field: string) => {
    if (!typed.current.delete(field)) return;
    await runEvent(field, latest.current.values[field] ?? '', latest.current);
  };

  const runEvent = async (field: string, value: string | boolean, state: ScriptState, kind: ScriptEvent['kind'] = 'change') => {
    if (!scripts.event) return;
    // A script that waits on the server (run, fill) may finish after more typing: only its own
    // changes are laid over the form as it is by then, and a newer change of the same field wins.
    const runKey = kind === 'change' ? field : `${kind}:${field}`;
    const seq = (eventRuns.current[runKey] ?? 0) + 1;
    eventRuns.current[runKey] = seq;
    const result = (await script('event', state, { field, value, kind })).state;
    if (eventRuns.current[runKey] !== seq) return;
    adopt(scriptChanges(state, result, latest.current));
  };

  /**
   * A detail's lines changed: the line form's event script runs on each changed line, then
   * the form's own event script once per changed field (field is empty for an added or
   * removed line).
   */
  const setDetail = async (detail: string, next: Line[]) => {
    setSaved(false);
    const changes = lineChanges(latest.current.lines[detail] ?? [], next);
    let state: ScriptState = { ...latest.current, lines: { ...latest.current.lines, [detail]: next } };
    adopt(state);
    if (!lineScripts[detail]?.event && !scripts.event) return;
    for (const c of changes) {
      // A line of a line changed: its detail reads as a path ('lines.deliveries'), at its index at each level.
      const index = c.at[c.at.length - 1];
      if (!c.path.length && lineScripts[detail]?.event && c.field) {
        state = (await script('event', state, { field: c.field, value: c.value, detail, line: index }, { detail, index })).state;
      }
      if (scripts.event) state = (await script('event', state, { field: c.field, value: c.value, detail: [detail, ...c.path].join('.'), line: index, at: c.at })).state;
    }
    adopt(state);
  };
  const fe = (field: string) => fieldErrors[field]?.[0];

  /**
   * The details a save takes with these values: those whose json_config.criteria holds, as the
   * server decides (record values over userVars). One whose criteria can't be read is left
   * out, with the reason.
   */
  function applicable(state: ScriptState): { nodes: DetailNode[]; problems: string[] } {
    const vars: CriteriaVars = { ...userVars, ...fixed, ...state.values };
    const problems: string[] = [];
    const nodes = tree!.filter((n) => {
      try {
        const criteria = n.detail.json_config?.criteria;
        return criteriaPasses(typeof criteria === 'string' ? criteria : null, vars);
      } catch (err) {
        problems.push(t('The criteria of "{name}": {error}', { name: n.detail.label_name || n.detail.field_path, error: err instanceof Error ? err.message : String(err) }));
        return false;
      }
    });
    return { nodes, problems };
  }
  const shown = applicable({ values, lines, hidden, readonly: locked });

  // Header fields a detail sums into: field_path -> the current total. A form with an event
  // script works out its own.
  const totals = new Map(
    scripts.event
      ? []
      : details.flatMap((d) => {
          const field = d.json_config?.total_field;
          if (typeof field !== 'string' || isOneToOne(d)) return [];
          return [[field, (lines[d.field_path] ?? []).reduce((sum, l) => sum + (lineAmount(d, l) ?? 0), 0)] as const];
        }),
  );

  // The form's layout (json_config.layout): its fields and details in groups (their
  // json_config.group), as titled sections, tabs, a sidebar of sections (one shown at a time) or
  // wizard steps. Without groups it is one grid.
  const layout = LAYOUTS.find((l) => l === config.layout) ?? null;
  const groups = layout ? formGroups(fields.filter((f) => !hidden.has(f.field_path)), shown.nodes) : [];
  const grouped = groups.length > 1 || (groups.length === 1 && groups[0].name !== '');
  const active = Math.min(step, Math.max(0, groups.length - 1));
  // A wizard step before the last: Next instead of the save buttons.
  const midStep = grouped && layout === 'wizard' && active < groups.length - 1;
  const showPay = !!(currentId && pay?.amount_field && !midStep && String(values?.[pay.set_field] ?? '') !== pay.set_value);

  const goTo = (i: number) => {
    setStep(i);
    setReached((r) => Math.max(r, i));
  };

  /** Next in a wizard: on, unless a required field of this step is still empty. */
  function goNext() {
    const missing = groups[active].fields.filter((f) => {
      const v = values![f.field_path];
      return isRequired(f) && f.data_type !== 'boolean' && f.data_type !== 'button' && !isFileParam(f) && f.data_type !== 'document' && !autonumberOf(f) && !formulaOf(f) && !totals.has(f.field_path) && !locked.has(f.field_path) && (v === '' || v == null);
    });
    if (missing.length) {
      setFieldErrors(Object.fromEntries(missing.map((f) => [f.field_path, [t('Fill this in before going on.')]])));
      return;
    }
    setFieldErrors({});
    goTo(active + 1);
  }

  function payload(state: ScriptState): DataRow {
    const out = { ...toPayload(fields, state.values), ...fixed };
    if (!currentId) {
      for (const f of autos) {
        if (autonumberOf(f)?.editable && state.values[f.field_path] === autoShown.current[f.field_path]) out[f.field_path] = '';
      }
    }
    totals.forEach((sum, field) => (out[field] = Math.round(sum * 100) / 100));
    // A view-only detail only shows what a script put there; it is never sent.
    applicable(state).nodes.filter((n) => !isViewOnly(n.detail)).forEach((n) => (out[n.detail.field_path] = detailPayload(n, state.lines[n.detail.field_path] ?? [])));
    if (appMetaId) out._context = { app_meta_id: appMetaId };
    return out;
  }

  /** What follows a save: close or go on (save), start a new record (add), or print it first (print). */
  function afterSave(row: DataRow, next: 'save' | 'add') {
    const startNew = next === 'add' || (!embedded && !currentId);
    if (startNew) {
      setAdding(true);
      setFresh((n) => n + 1);
      setSaved(true);
      setAlsoSaved((row._processes as ProcessRun[] | undefined) ?? []);
    }
    onSaved?.(row, next === 'add' ? 'new' : undefined);
  }

  async function submit(next: 'save' | 'add' | 'print', printWith: MetaDef | null = printDef) {
    if (!def || !values) return;
    setSaving(true);
    setError(null);
    setFieldErrors({});
    setNotes([]);
    try {
      // The before_save script may change values, or stop the save with error('…').
      const before = await script('before_save', latest.current, {});
      if (before.stopped) {
        adopt(before.state);
        setError(before.stopped);
        return;
      }
      if (before.state !== latest.current) adopt(before.state);
      // Fields a script made required: the server doesn't know, so the form checks them.
      const missing = fields.filter((f) => {
        const v = before.state.values[f.field_path];
        return before.state.required?.[f.field_path] === true && !before.state.hidden.has(f.field_path) && (v === '' || v == null || v === false);
      });
      if (missing.length) {
        setFieldErrors(Object.fromEntries(missing.map((f) => [f.field_path, [t('Fill this in.')]])));
        const bad = grouped ? groups.findIndex((g) => g.fields.some((f) => missing.includes(f))) : -1;
        if (bad >= 0) goTo(bad);
        return;
      }
      const body = payload(before.state);
      const row = currentId ? await dataApi.update(def.meta.id, currentId, body) : await dataApi.create(def.meta.id, body);
      if (scripts.after_save) {
        const after = await script('after_save', before.state, { row });
        if (after.stopped) setError(after.stopped);
      }
      setEditing(null);
      saveCheck.current?.startAnimation();
      if (next === 'print' && printWith) setPrinting({ id: String(row[primaryKey(def.params)]), row, def: printWith });
      else afterSave(row, next === 'print' ? 'save' : next);
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.errors ?? {});
        // Open the first tab or step with an error, so it can be seen.
        const bad = grouped ? groups.findIndex((g) => groupHasError(g, err.errors ?? {})) : -1;
        if (bad >= 0) goTo(bad);
        if (!err.errors) setError(err.message);
      } else {
        setError(t('This could not be saved. Check that the API is running.'));
      }
    } finally {
      setSaving(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (midStep) goNext();
    else submit('save');
  }
  const canAdd = config.save_and_add !== false && (embedded || !!currentId);
  // Like the buttons: on a wizard step before the last both go Next; without Save and add, Ctrl+Shift+S just saves.
  shortcut.current = (kind) => {
    if (saving || printing || editing || showHistory) return;
    if (midStep) goNext();
    else submit(kind === 'add' && canAdd ? 'add' : 'save');
  };

  /** One field of the form, in the grid. */
  const renderField = (given: MetaParam) => {
    const f = requiredBy[given.field_path] === undefined ? given : { ...given, is_required: requiredBy[given.field_path] };
    const auto = autonumberOf(f);
    const next = recordId ? undefined : nextNumbers[f.field_path];
    const readOnly = locked.has(f.field_path);
    return (
      <div
        key={f.field_path}
        className={span(f)}
        // click(…) / dblclick(…) in On change: clicks on a field run it (a button field runs click itself, on press).
        onClick={f.data_type !== 'button' && usesClicks(scripts.event, 'click') ? () => runEvent(f.field_path, latest.current.values[f.field_path] ?? '', latest.current, 'click') : undefined}
        onDoubleClick={usesClicks(scripts.event, 'dblclick') ? () => runEvent(f.field_path, latest.current.values[f.field_path] ?? '', latest.current, 'dblclick') : undefined}
      >
        {f.data_type === 'button' ? (
          // A button field: no value, nothing saved; pressing it runs the event script with this field.
          <div className="flex h-full items-end">
            <Button size="sm" color="secondary" isDisabled={saving || readOnly} onPress={() => runEvent(f.field_path, '', latest.current, 'click')}>
              {f.label_name || f.param_name}
            </Button>
          </div>
        ) : f.data_type === 'document' ? (
          <DocumentCard param={f} value={values[f.field_path]} onOpen={() => setEditing(f)} />
        ) : auto && !auto.editable ? (
          <Input
            label={f.label_name || f.param_name}
            value={recordId ? String(values[f.field_path] ?? '') : (next ?? '…')}
            isReadOnly
            isInvalid={!!fe(f.field_path)}
            hint={fe(f.field_path)}
            wrapperClassName="bg-secondary shadow-none"
            inputClassName="tabular-nums"
          />
        ) : formulaOf(f) ? (
          // A calculated field: worked out as the form changes, and again by the server on save.
          <Input
            label={f.label_name || f.param_name}
            value={calculatedText(f, values[f.field_path])}
            isReadOnly
            isInvalid={!!(formulaErrors[f.field_path] || fe(f.field_path))}
            hint={formulaErrors[f.field_path] ?? fe(f.field_path) ?? t('Worked out: {formula}', { formula: formulaOf(f)! })}
            wrapperClassName="bg-secondary shadow-none"
            inputClassName={isNumber(f) ? 'font-semibold tabular-nums' : undefined}
          />
        ) : totals.has(f.field_path) ? (
          <Input
            label={f.label_name || f.param_name}
            value={formatNumber(totals.get(f.field_path))}
            isReadOnly
            hint={t('Worked out from the lines below.')}
            wrapperClassName="bg-secondary shadow-none"
            inputClassName="font-semibold tabular-nums"
          />
        ) : readOnly && isNumber(f) ? (
          // A number a script works out, shown like a total.
          <Input
            label={f.label_name || f.param_name}
            value={values[f.field_path] === '' ? '' : formatNumber(Number(values[f.field_path]))}
            isReadOnly
            isInvalid={!!fe(f.field_path)}
            hint={fe(f.field_path)}
            wrapperClassName="bg-secondary shadow-none"
            inputClassName="font-semibold tabular-nums"
          />
        ) : readOnly ? (
          <fieldset disabled className="contents">
            <Field param={f} value={values[f.field_path]} error={fe(f.field_path)} onChange={() => {}} isDisabled />
          </fieldset>
        ) : (
          <Field
            param={f}
            value={values[f.field_path]}
            limits={limitsOf(f, values ?? {})}
            error={fe(f.field_path)}
            optional={!!auto && !recordId}
            onChange={(v, fill, typing) => set(f.field_path, v, fill, typing)}
            onCommit={() => commit(f.field_path)}
          />
        )}
      </div>
    );
  };

  /**
   * A detail's lines. A gl field is the record's journal entry (GlEntrySection); journal lines
   * themselves (a detail on gl_book_dtl) show their balance under them.
   */
  const detailSection = (n: DetailNode) => {
    const field = n.detail.field_path;
    const own = lines[field] ?? [];
    const onChange = (next: Line[]) => setDetail(field, next);
    if (n.gl) {
      // The get meta also reads the other details' lines (e.g. the stock lines' costs).
      const others = Object.fromEntries(Object.entries(lines).filter(([k]) => k !== field));
      return <GlEntrySection key={field} node={{ ...n, gl: n.gl }} lines={own} errors={fieldErrors} values={{ ...values, ...others }} isNew={!currentId} onChange={onChange} />;
    }
    if (n.def.meta.table_name === 'gl_book_dtl') {
      return (
        <div key={field} className={FORM_ROW}>
          <DetailSection node={n} lines={own} errors={fieldErrors} onChange={onChange} />
          <GlBalance lines={own} />
        </div>
      );
    }
    return <DetailSection key={field} node={n} lines={own} errors={fieldErrors} onChange={onChange} />;
  };

  /** Fields and details as the form's grid (four columns: fields take a quarter, half or whole row). */
  const fieldGrid = (fs: MetaParam[], nodes: DetailNode[]) => (
    <div className={`grid gap-x-4 gap-y-4 ${FORM_GRID}`}>
      {fs.map(renderField)}
      {nodes.map(detailSection)}
    </div>
  );
  const groupName = (g: FormGroup) => g.name || t('General');

  const form = (
    <LookupCriteriaProvider value={criteria}>
    {/* In a modal only .modal-scroll scrolls, so the scrollbar stops above the buttons (index.css). */}
    <form ref={formRef} onSubmit={onSubmit} className="modal-split space-y-5 tabular-nums animate-in fade-in duration-200 motion-reduce:animate-none">
      <div className="modal-scroll space-y-5">
        {error && <Alert>{error}</Alert>}
        {notes.length > 0 && (
          <div role="status" className="space-y-1 rounded-xl bg-secondary p-4 text-sm text-secondary ring-1 ring-secondary ring-inset">
            {notes.map((n, i) => (
              <p key={i}>{n}</p>
            ))}
          </div>
        )}
        {saved && user?.preferences?.form_saved_notice && (
          <div role="status" className="flex gap-3 rounded-xl bg-success-primary p-4 ring-1 ring-success-secondary ring-inset">
            <CheckCircle className="size-5 shrink-0 text-fg-success-primary" aria-hidden="true" />
            <div className="text-sm text-success-primary">
              <p className="font-medium">{t('Saved. You can add another one.')}</p>
              {alsoSaved.length > 0 && <p>{t('Also saved: {records}.', { records: alsoSaved.map((r) => (r.id ? `${r.process} #${r.id}` : r.process)).join(', ') })}</p>}
            </div>
          </div>
        )}

        {shown.problems.map((p) => (
          <Alert key={p}>{p}</Alert>
        ))}

        {!grouped ? (
          fieldGrid(
            fields.filter((f) => !hidden.has(f.field_path)),
            shown.nodes,
          )
        ) : layout === 'sections' ? (
          <div className="space-y-8">
            {groups.map((g) => (
              <section key={g.name} aria-label={groupName(g)}>
                <h3 className="mb-4 border-b border-secondary pb-2 text-md font-semibold text-primary">{groupName(g)}</h3>
                {fieldGrid(g.fields, g.nodes)}
              </section>
            ))}
          </div>
        ) : layout === 'tabs' ? (
          <Tabs selectedKey={String(active)} onSelectionChange={(k) => goTo(Number(k))}>
            <TabList type="underline" size="sm" aria-label={title(def.meta)} className="mb-5">
              {groups.map((g, i) => (
                <Tab key={g.name} id={String(i)}>
                  {groupName(g)}
                  {groupHasError(g, fieldErrors) && <span className="size-1.5 rounded-full bg-error-solid" role="img" aria-label={t('Has errors')} />}
                </Tab>
              ))}
            </TabList>
            {groups.map((g, i) => (
              <TabPanel key={g.name} id={String(i)}>
                {fieldGrid(g.fields, g.nodes)}
              </TabPanel>
            ))}
          </Tabs>
        ) : layout === 'sidebar' ? (
          // The sections listed down the side; only the picked one's fields are shown.
          <Tabs orientation="vertical" selectedKey={String(active)} onSelectionChange={(k) => goTo(Number(k))} className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-8">
            <TabList type="button-gray" size="sm" aria-label={title(def.meta)} className="w-full shrink-0 sm:sticky sm:top-0 sm:w-44">
              {groups.map((g, i) => (
                <Tab key={g.name} id={String(i)} className="w-full justify-between">
                  {groupName(g)}
                  {groupHasError(g, fieldErrors) && <span className="size-1.5 rounded-full bg-error-solid" role="img" aria-label={t('Has errors')} />}
                </Tab>
              ))}
            </TabList>
            {groups.map((g, i) => (
              <TabPanel key={g.name} id={String(i)} className="min-w-0 flex-1">
                <h3 className="mb-4 border-b border-secondary pb-2 text-md font-semibold text-primary">{groupName(g)}</h3>
                {fieldGrid(g.fields, g.nodes)}
              </TabPanel>
            ))}
          </Tabs>
        ) : (
          <div className="space-y-6">
            <WizardSteps groups={groups.map(groupName)} active={active} reached={reached} errors={groups.map((g) => groupHasError(g, fieldErrors))} onPick={setStep} />
            <section aria-label={groupName(groups[active])}>{fieldGrid(groups[active].fields, groups[active].nodes)}</section>
          </div>
        )}
      </div>

      <div className="modal-footer flex justify-end gap-2 border-t border-secondary pt-4">
        {currentId && def?.meta.is_log && (
          <Button size="xs" color="tertiary" iconLeading={ClockRewind} className="mr-auto" onPress={() => setShowHistory(true)}>
            {t('History')}
          </Button>
        )}
        {showPay && (
          <Button size="xs" color="secondary" iconLeading={CreditCard02} className={def?.meta.is_log ? undefined : 'mr-auto'} onPress={() => setPaying(true)}>
            {t('Take payment')}
          </Button>
        )}
        {!!currentId && !!config.ebarimt && !midStep && (
          <Button size="xs" color="secondary" iconLeading={ReceiptCheck} className={def?.meta.is_log || showPay ? undefined : 'mr-auto'} onPress={() => setReceipting(true)}>
            {t('E-barimt')}
          </Button>
        )}
        {!!currentId && !!canva && !!canvaField && !midStep && (
          <Button size="xs" color="secondary" iconLeading={Brush01} className={def?.meta.is_log || showPay || config.ebarimt ? undefined : 'mr-auto'} onPress={() => setCanvaOpen(true)}>
            {t('Make in Canva')}
          </Button>
        )}
        {onCancel && (
          <Button size="xs" color="secondary" onPress={onCancel}>
            {t('Cancel')}
          </Button>
        )}
        {grouped && layout === 'wizard' && active > 0 && (
          <Button size="xs" color="secondary" iconLeading={ArrowLeft} onPress={() => setStep(active - 1)}>
            {t('Back')}
          </Button>
        )}
        {canAdd && !midStep && (
          <Button size="xs" color="secondary" iconLeading={Plus} isDisabled={saving} onPress={() => submit('add')}>
            {t('Save and add')}
          </Button>
        )}
        {printDef && !midStep && (
          <Button size="xs" color="secondary" iconLeading={Printer} isDisabled={saving} onPress={() => submit('print')}>
            {t('Save and print')}
          </Button>
        )}
        {midStep ? (
          <Button size="xs" type="submit" iconTrailing={ArrowRight}>
            {t('Next')}
          </Button>
        ) : (
          <Button
            size="xs"
            type="submit"
            isLoading={saving}
            showTextWhileLoading
            // Hidden, not removed, while the spinner shows, so it can still play when the save lands.
            iconLeading={<CheckIcon ref={saveCheck} className={saving ? 'hidden' : undefined} />}
            onHoverStart={() => saveCheck.current?.startAnimation()}
          >
            {saving ? t('Saving…') : currentId ? t('Save changes') : t('Save')}
          </Button>
        )}
      </div>
      {canvaOpen && currentId && def && canvaField && (
        <CanvaFillModal metaId={def.meta.id} recordId={currentId} fieldLabel={canvaField.label_name || canvaField.field_path} onMade={canvaMade} onClose={() => setCanvaOpen(false)} />
      )}
      {receipting && currentId && def && <EBarimtModal metaId={def.meta.id} recordId={currentId} onClose={() => setReceipting(false)} />}
      {paying && currentId && def && <PayModal metaId={def.meta.id} recordId={currentId} onClose={() => setPaying(false)} onPaid={paidHere} />}
      {showHistory && currentId && def && <RecordHistory metaId={def.meta.id} recordId={currentId} params={def.params} tree={tree ?? []} onClose={() => setShowHistory(false)} />}
      {editing && (
        <DocumentEditor
          formMetaId={def.meta.id}
          param={editing}
          recordId={currentId}
          payload={payload({ values, lines, hidden, readonly: locked })}
          fields={fields}
          values={values}
          errors={fieldErrors}
          error={error}
          editable={(f) => {
            const auto = autonumberOf(f);
            return !NOT_ON_PAGE.includes(f.data_type) && !hidden.has(f.field_path) && !locked.has(f.field_path) && !totals.has(f.field_path) && !(auto && !auto.editable);
          }}
          onValue={(field, v) => set(field, v)}
          renderField={(f) => <Field param={f} value={values[f.field_path]} limits={limitsOf(f, values ?? {})} error={fe(f.field_path)} onChange={(v, fill, typing) => set(f.field_path, v, fill, typing)} onCommit={() => commit(f.field_path)} />}
          renderLines={(detail) => {
            const n = shown.nodes.find((x) => x.detail.field_path === detail);
            return n ? detailSection(n) : null;
          }}
          saving={saving}
          onSaveAndPrint={() => submit('print', editingDef)}
          onClose={() => setEditing(null)}
        />
      )}
      {printing && (
        <Modal
          title={t('Saved. Printing {name}', { name: title(printing.def.meta).toLowerCase() })}
          onClose={() => {
            const { row } = printing;
            setPrinting(null);
            afterSave(row, 'save');
          }}
          size="xl"
        >
          <ReportView def={printing.def} recordId={printing.id} autoPrint />
        </Modal>
      )}
    </form>
    </LookupCriteriaProvider>
  );

  if (embedded) return form;

  return (
    // Opened from an app's menu, the form sits in the middle of the page.
    <div className={`${details.some((d) => !isOneToOne(d)) ? 'max-w-6xl' : 'max-w-3xl'} ${appMetaId ? 'mx-auto' : ''} rounded-xl bg-primary shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]`}>
      <div className="border-b border-secondary px-4 py-4 sm:px-5">
        <h2 className="text-lg font-semibold text-primary">
          <BlurWords text={title(def.meta)} />
        </h2>
        {def.meta.description && (
          <p className="mt-1 text-sm text-tertiary">
            <BlurWords text={def.meta.description} delay={wordCount(title(def.meta))} />
          </p>
        )}
      </div>
      <div className="px-4 py-5 sm:px-5">{form}</div>
    </div>
  );
}

const LAYOUTS = ['sections', 'tabs', 'sidebar', 'wizard'] as const;

/** A group of a form's fields and details (their json_config.group; '' for those without one). */
interface FormGroup {
  name: string;
  fields: MetaParam[];
  nodes: DetailNode[];
}

const groupOf = (p: MetaParam) => (typeof p.json_config?.group === 'string' ? p.json_config.group.trim() : '');

/** Fields and details in groups, in the order of their params; those without a group come first. */
function formGroups(fields: MetaParam[], nodes: DetailNode[]): FormGroup[] {
  const items = [...fields.map((f) => ({ param: f, node: null })), ...nodes.map((n) => ({ param: n.detail, node: n }))].sort((a, b) => a.param.order_number - b.param.order_number);
  const byName = new Map<string, FormGroup>();
  if (items.some((i) => groupOf(i.param) === '')) byName.set('', { name: '', fields: [], nodes: [] });
  for (const { param, node } of items) {
    const name = groupOf(param);
    if (!byName.has(name)) byName.set(name, { name, fields: [], nodes: [] });
    if (node) byName.get(name)!.nodes.push(node);
    else byName.get(name)!.fields.push(param);
  }
  // Those without a group show as General: a group named so takes them in, first, rather than
  // making two groups of the same name.
  const ungrouped = byName.get('');
  const general = [...byName.values()].find((g) => g.name !== '' && [t('General'), 'General'].some((n) => n.toLowerCase() === g.name.toLowerCase()));
  if (ungrouped && general) {
    const byOrder = (a: MetaParam, b: MetaParam) => a.order_number - b.order_number;
    byName.delete(general.name);
    byName.set('', {
      name: general.name,
      fields: [...ungrouped.fields, ...general.fields].sort(byOrder),
      nodes: [...ungrouped.nodes, ...general.nodes].sort((a, b) => byOrder(a.detail, b.detail)),
    });
  }
  return [...byName.values()];
}

/** Whether an error belongs to a field of the group, or to a detail of it or one of its lines. */
function groupHasError(g: FormGroup, errors: Record<string, string[]>): boolean {
  return Object.keys(errors).some((k) => g.fields.some((f) => k === f.field_path) || g.nodes.some((n) => k === n.detail.field_path || k.startsWith(`${n.detail.field_path}.`)));
}

/** A wizard's steps: done ones checked, the open one highlighted; reached steps can be gone back to. */
function WizardSteps({ groups, active, reached, errors, onPick }: { groups: string[]; active: number; reached: number; errors: boolean[]; onPick: (i: number) => void }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-3 gap-y-2" aria-label={t('Steps')}>
      {groups.map((name, i) => (
        <li key={name || i} className="flex items-center gap-3">
          {i > 0 && <span aria-hidden="true" className={cx('h-px w-6 sm:w-10', i <= reached ? 'bg-brand-solid' : 'bg-quaternary')} />}
          <button
            type="button"
            disabled={i > reached}
            aria-current={i === active ? 'step' : undefined}
            onClick={() => onPick(i)}
            className="flex items-center gap-2 rounded-md text-sm font-medium outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-default"
          >
            <span
              className={cx(
                'flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums ring-1 ring-inset',
                errors[i] ? 'bg-error-primary text-error-primary ring-error_subtle' : i === active ? 'bg-brand-solid text-white ring-transparent' : i < reached || i < active ? 'bg-brand-primary text-brand-secondary ring-brand' : 'bg-primary text-quaternary ring-secondary',
              )}
            >
              {i < active && !errors[i] ? <Check className="size-4" aria-hidden="true" /> : i + 1}
            </span>
            <span className={i === active ? 'text-primary' : i <= reached ? 'text-secondary' : 'text-quaternary'}>{name}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** Picks the Untitled UI control for one param. Picking a lookup record also returns the values json_config.fill copies from it. */
function Field({
  param: f,
  value,
  error,
  hint,
  optional,
  limits,
  onChange,
  onCommit,
  isDisabled,
}: {
  param: MetaParam;
  /** Read-only (a form script locked it): lookups and choice lists can't open. */
  isDisabled?: boolean;
  /** A date or time field's earliest and latest (render/dateLimits). */
  limits?: { min?: string; max?: string };
  value: string | boolean;
  error?: string;
  /** Shown under the field when there is no error. */
  hint?: string;
  /** May be left blank even if the param is required, e.g. an autonumber. */
  optional?: boolean;
  /** typing: a text field with json_config.event_on 'blur' changed; its event script waits for onCommit. */
  onChange: (value: string | boolean, fill?: Record<string, string>, typing?: boolean) => void;
  /** That field was left or Enter was pressed. */
  onCommit?: () => void;
}) {
  const label = f.label_name || f.param_name;
  const options = optionsOf(f);
  const common = { label, isRequired: f.is_required && !optional, isInvalid: !!error, hint: error ?? hint };
  const locked = isDisabled ? { isDisabled: true } : {};

  if (f.data_type === 'boolean') {
    return <Toggle label={label} hint={error} isSelected={value === true} onChange={onChange} />;
  }

  if (isFileParam(f)) {
    return <FileField param={f} value={String(value)} error={error} required={common.isRequired} onChange={onChange} />;
  }

  if (f.is_select && f.ref_meta_id) {
    return <LookupField {...common} {...locked} param={f} value={String(value)} onChange={(v, row) => onChange(v, filledFrom(f, row))} />;
  }

  if (options) {
    return <ComboField {...common} {...locked} items={options} value={String(value)} onChange={onChange} />;
  }

  if (f.data_type === 'date' || f.data_type === 'datetime') {
    return <DatePicker {...common} withTime={f.data_type === 'datetime'} value={String(value)} {...limits} onChange={onChange} />;
  }

  // json_config.event_on 'blur': typing doesn't run the event script; leaving the field does.
  const onBlurOnly = f.json_config?.event_on === 'blur' && !!onCommit;
  const typing = onBlurOnly ? { onChange: (v: string) => onChange(v, undefined, true), onBlur: onCommit } : { onChange };

  if (f.data_type === 'time') {
    return <TimePicker {...common} value={String(value)} {...limits} onChange={onChange} />;
  }

  if (f.data_type === 'map') {
    return <MapField label={label} value={String(value)} error={error} isRequired={common.isRequired} isDisabled={isDisabled} popup={f.json_config?.map_popup === true} onChange={onChange} />;
  }

  if (f.render_type === 'textarea' || f.data_type === 'text') {
    return <TextArea {...common} rows={3} value={String(value)} {...typing} />;
  }

  // A decimal is written 213,265,215.00 (components/DecimalInput); the value stays a plain number.
  if (f.data_type === 'decimal') {
    return <DecimalInput {...common} value={String(value ?? '')} {...typing} onKeyDown={onBlurOnly ? (e) => e.key === 'Enter' && onCommit?.() : undefined} />;
  }

  const type = f.data_type === 'integer' || f.data_type === 'decimal' ? 'number' : f.render_type === 'email' ? 'email' : 'text';

  return <Input {...common} type={type} value={String(value)} {...typing} onKeyDown={onBlurOnly ? (e) => e.key === 'Enter' && onCommit?.() : undefined} />;
}
