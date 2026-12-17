import { useEffect, useMemo, useState, type DragEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Copy01, Eye, Plus, Trash01 } from '@untitledui/icons';
import { ApiError } from '../../lib/api';
import { metaApi, type Meta, type MetaOption } from '../../lib/metaApi';
import { pageApi, propValues, type PageItem, type PageItemInput, type Widget, type WidgetProp } from '../../lib/pageApi';
import { ComboField } from '../../components/ComboField';
import { MetaLookupField, metaChoices } from './MetaLookupField';
import { Alert, IconAction } from '../../components/ui';
import { Badge } from '@/components/base/badges/badges';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { NativeSelect } from '@/components/base/select/select-native';
import { TextArea } from '@/components/base/textarea/textarea';
import { Toggle } from '@/components/base/toggle/toggle';
import { cx } from '@/utils/cx';
import { clearRenderCache } from '../../render/definitions';
import { DrilldownHost } from '../../render/DrilldownHost';
import { PAGE_WIDTHS, PageGrid, PageItems, WidgetBlock, clearTemplate, fillSettings, widgetIcon, widthClass } from '../../render/WidgetView';
import { t } from '@/i18n';
import { EmptyArt } from '../../components/EmptyArt';
import { SaveButton } from '@/components/SaveButton';
import { DesignPickButton } from '../../components/DesignPickerModal';

import { SkeletonCanvas } from '@/components/Skeletons';
/** A composite's own setting, offered to its parts as {{key}}. */
type Binding = { key: string; label: string; type: string };

const widthNames: Record<number, string> = {
  3: 'Quarter',
  4: 'Third',
  6: 'Half',
  8: 'Two thirds',
  9: 'Three quarters',
  12: 'Full width',
};

/** A placed widget while it is being edited; key is local, param_id/meta_id once saved. */
export interface PageDraft {
  key: string;
  param_id?: number;
  meta_id?: number;
  /** The widget meta belongs to another page or stands alone: editing it changes it everywhere. */
  shared: boolean;
  name: string;
  widget: Widget;
  config: Record<string, unknown>;
  w: number;
  children: PageDraft[];
}

let nextKey = 1;
const newKey = () => `n${nextKey++}`;

export function fromItems(items: PageItem[], pageId: number): PageDraft[] {
  return items.map((i) => ({
    key: `p${i.param_id}`,
    param_id: i.param_id,
    meta_id: i.meta.id,
    shared: i.meta.ref_meta_id !== pageId,
    name: i.meta.name,
    widget: i.widget,
    config: i.meta.json_config ?? {},
    w: i.w,
    children: fromItems(i.children, pageId),
  }));
}

export function toInput(drafts: PageDraft[]): PageItemInput[] {
  return drafts.map((d) => ({
    param_id: d.param_id,
    meta_id: d.meta_id,
    widget_id: d.widget.id,
    config: d.config,
    w: d.w,
    name: d.name || undefined,
    children: d.children.length ? toInput(d.children) : undefined,
  }));
}

/** The drafts as a page would show them, for the preview. */
function toItems(drafts: PageDraft[]): PageItem[] {
  return drafts.map((d, i) => ({
    param_id: i + 1,
    label: null,
    w: d.w,
    meta: {
      id: d.meta_id ?? 0,
      code: '',
      name: d.name,
      ref_meta_id: null,
      json_config: d.config,
      widget_id: d.widget.id,
    },
    widget: d.widget,
    children: toItems(d.children),
  }));
}

const isSection = (d: PageDraft) => d.widget.renderer === 'section';

/** A preview item with a composite's sample settings filled into it. */
const fillItem = (i: PageItem, values: Record<string, unknown>): PageItem => ({
  ...i,
  meta: {
    ...i.meta,
    json_config: fillSettings(i.meta.json_config, values) as Record<string, unknown>,
  },
  children: i.children.map((c) => fillItem(c, values)),
});

function find(drafts: PageDraft[], key: string): PageDraft | null {
  for (const d of drafts) {
    if (d.key === key) return d;
    const below = find(d.children, key);
    if (below) return below;
  }
  return null;
}

/** Where a draft sits: its parent's key (null at the top) and its index there. */
function locate(drafts: PageDraft[], key: string, parent: string | null = null): { parent: string | null; index: number } | null {
  for (const [i, d] of drafts.entries()) {
    if (d.key === key) return { parent, index: i };
    const below = locate(d.children, key, d.key);
    if (below) return below;
  }
  return null;
}

function update(drafts: PageDraft[], key: string, fn: (d: PageDraft) => PageDraft): PageDraft[] {
  return drafts.map((d) => (d.key === key ? fn(d) : { ...d, children: update(d.children, key, fn) }));
}

function remove(drafts: PageDraft[], key: string): PageDraft[] {
  return drafts.filter((d) => d.key !== key).map((d) => ({ ...d, children: remove(d.children, key) }));
}

function insert(drafts: PageDraft[], parent: string | null, index: number, item: PageDraft): PageDraft[] {
  if (parent === null) return [...drafts.slice(0, index), item, ...drafts.slice(index)];
  return drafts.map((d) => (d.key === parent ? { ...d, children: insert(d.children, null, index, item) } : { ...d, children: insert(d.children, parent, index, item) }));
}

const siblings = (drafts: PageDraft[], parent: string | null) => (parent === null ? drafts : (find(drafts, parent)?.children ?? []));

/** A copy that saves as new widget metas (a shared widget stays the same one). */
function duplicate(d: PageDraft): PageDraft {
  return {
    ...d,
    key: newKey(),
    param_id: undefined,
    meta_id: d.shared ? d.meta_id : undefined,
    name: d.shared ? d.name : '',
    children: d.children.map(duplicate),
  };
}

/**
 * Builds a page meta from widgets. The palette is the widget library; each placed widget
 * becomes a widget meta (its settings in json_config) and a param of the page (its place,
 * section and width). Changes stay here until Save, which writes the whole layout.
 *
 * A composite widget's template is built the same way: its parts are widgets, and {{key}} in
 * their settings takes the composite's setting with that key. The preview fills them with
 * the composite's defaults.
 */
export function PageDesigner({ meta, options, full = false }: { meta: Meta; options: MetaOption[]; full?: boolean }) {
  const [library, setLibrary] = useState<Widget[] | null>(null);
  const [drafts, setDrafts] = useState<PageDraft[] | null>(null);
  const [saved, setSaved] = useState('');
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([pageApi.widgets(), pageApi.get(meta.id)]).then(
      ([widgets, page]) => {
        setLibrary(widgets.filter((w) => w.is_active));
        const d = fromItems(page.items, meta.id);
        setDrafts(d);
        setSaved(JSON.stringify(toInput(d)));
      },
      (err) => setError(err instanceof ApiError ? err.message : t('The page could not be loaded.')),
    );
  }, [meta.id]);

  const dirty = drafts !== null && JSON.stringify(toInput(drafts)) !== saved;

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function save() {
    if (!drafts) return;
    setBusy(true);
    setError(null);
    try {
      const page = await pageApi.save(meta.id, toInput(drafts));
      const d = fromItems(page.items, meta.id);
      setDrafts(d);
      setSaved(JSON.stringify(toInput(d)));
      clearRenderCache();
      clearTemplate(meta.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('The page could not be saved.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    // Full: full screen under the page builder's title bar, its buttons a toolbar as in the studio.
    <section className={full ? 'bg-primary' : 'rounded-xl bg-primary shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]'} aria-label={t('Page builder')}>
      <div
        className={cx(
          'flex flex-wrap items-center justify-between gap-3 border-b border-secondary',
          full ? 'sticky top-0 z-10 min-h-11 bg-secondary_alt px-3 py-1.5' : 'px-4 py-4 sm:px-5',
        )}
      >
        <div className="min-w-0">
          {!full && <h2 className="text-lg font-semibold text-primary">{t('Page builder')}</h2>}
          <p className={full ? 'truncate text-sm text-tertiary' : 'mt-0.5 text-sm text-tertiary'}>{t('Add widgets from the library, pick one to change its settings, drag to reorder. Sections hold other widgets.')}</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" color="secondary" iconLeading={Eye} onPress={() => setPreview((p) => !p)} aria-pressed={preview}>
            {preview ? t('Back to editing') : t('Preview')}
          </Button>
          <SaveButton size="sm" isDisabled={!dirty} isLoading={busy} showTextWhileLoading onPress={save}>
            {dirty ? t('Save page') : t('Saved')}
          </SaveButton>
        </div>
      </div>

      {error && (
        <div className="px-4 pt-4 sm:px-5">
          <Alert>{error}</Alert>
        </div>
      )}

      {!drafts || !library ? (
        <SkeletonCanvas className="m-5 h-80" />
      ) : (
        <PageCanvas pageId={meta.id} library={library} options={options} drafts={drafts} onChange={setDrafts} preview={preview} />
      )}
    </section>
  );
}

/**
 * The page builder's library, canvas and widget settings over a layout its owner keeps: the
 * page builder above, or the studio (where changes join its undo and Save). pageId is the
 * saved page, or 0 for one not made yet; idle shows in the settings column when nothing is picked.
 */
export function PageCanvas({
  pageId,
  library,
  options,
  drafts,
  onChange,
  preview = false,
  idle,
  className,
}: {
  pageId: number;
  library: Widget[];
  options: MetaOption[];
  drafts: PageDraft[];
  /** coalesce: a key shared by changes that may count as one undo step (typing in a setting). */
  onChange: (next: PageDraft[], coalesce?: string) => void;
  preview?: boolean;
  idle?: ReactNode;
  className?: string;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [existing, setExisting] = useState('');

  const current = selected ? find(drafts, selected) : null;
  const categories = useMemo(() => {
    const groups = new Map<string, Widget[]>();
    for (const w of library) groups.set(w.category, [...(groups.get(w.category) ?? []), w]);
    return [...groups.entries()];
  }, [library]);
  const widgetMetas = metaChoices(options.filter((o) => o.type === 'widget'));
  // When this is a composite's template: that composite, whose settings the parts may use.
  const composite = (pageId && library.find((w) => w.template_meta_id === pageId)) || null;
  const bindings: Binding[] = (composite?.props ?? []).map((p) => ({
    key: p.key,
    label: p.label,
    type: p.type,
  }));
  const sample = composite ? propValues(composite, null) : null;
  // The palette leaves out the composite itself: it can't be one of its own parts.
  const palette = categories.map(([c, list]) => [c, list.filter((w) => w.id !== composite?.id)] as const).filter(([, list]) => list.length);

  /** Adds after the picked widget, or into it when it is a section; else at the end. */
  function place(item: PageDraft) {
    const at = selected ? locate(drafts, selected) : null;
    const target = selected ? find(drafts, selected) : null;
    if (target && isSection(target)) onChange(insert(drafts, target.key, target.children.length, item));
    else if (at) onChange(insert(drafts, at.parent, at.index + 1, item));
    else onChange([...drafts, item]);
    setSelected(item.key);
  }

  const add = (widget: Widget) =>
    place({
      key: newKey(),
      shared: false,
      name: '',
      widget,
      config: propValues(widget, null),
      w: ['stat', 'chart'].includes(widget.renderer) ? 6 : 12,
      children: [],
    });

  async function addExisting(id: string) {
    if (!id) return;
    try {
      const m = await metaApi.get(Number(id));
      const widget = library.find((w) => w.id === m.widget_id);
      if (!widget) throw new Error();
      setError(null);
      place({
        key: newKey(),
        meta_id: m.id,
        shared: true,
        name: m.name,
        widget,
        config: m.json_config ?? {},
        w: 12,
        children: [],
      });
      setExisting('');
    } catch {
      setError(t('That widget has no active library entry, so it cannot be placed.'));
    }
  }

  function move(key: string, by: -1 | 1) {
    const at = locate(drafts, key);
    const item = find(drafts, key);
    if (!at || !item) return;
    const index = at.index + by;
    if (index < 0 || index >= siblings(drafts, at.parent).length) return;
    onChange(insert(remove(drafts, key), at.parent, index, item));
  }

  /** Drops the dragged widget before the target, or (into) at the end of a section. */
  function drop(e: DragEvent, targetKey: string, into = false) {
    e.preventDefault();
    e.stopPropagation();
    const key = dragging;
    setDragging(null);
    if (!key || key === targetKey) return;
    const item = find(drafts, key);
    // A section can't go inside itself.
    if (!item || find(item.children, targetKey)) return;
    const rest = remove(drafts, key);
    if (into) {
      const section = find(rest, targetKey);
      if (section) onChange(insert(rest, targetKey, section.children.length, item));
      return;
    }
    const at = locate(rest, targetKey);
    if (at) onChange(insert(rest, at.parent, at.index, item));
  }

  const set = (fn: (d: PageDraft) => PageDraft) => current && onChange(update(drafts, current.key, fn), `widget-${current.key}`);

  function frames(list: PageDraft[], depth = 0): ReactNode {
    return (
      <PageGrid>
        {list.map((d) => (
          <div
            key={d.key}
            className={cx(widthClass(d.w), 'group relative')}
            draggable
            onDragStart={(e) => {
              e.stopPropagation();
              e.dataTransfer.effectAllowed = 'move';
              setDragging(d.key);
            }}
            onDragEnd={() => setDragging(null)}
            onDragOver={(e) => dragging && dragging !== d.key && e.preventDefault()}
            onDrop={(e) => drop(e, d.key)}
          >
            <div
              role="button"
              tabIndex={0}
              aria-label={`${d.widget.name}${d.name ? `: ${d.name}` : ''}`}
              aria-pressed={selected === d.key}
              onClick={(e) => {
                e.stopPropagation();
                setSelected(d.key);
              }}
              onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  setSelected(d.key);
                }
              }}
              className={cx(
                'relative rounded-xl p-2 outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2',
                selected === d.key ? 'ring-2 ring-brand' : 'ring-1 ring-transparent hover:ring-secondary',
                dragging === d.key && 'opacity-40',
              )}
            >
              <span
                className={cx(
                  'absolute -top-2.5 left-3 z-10 rounded-md bg-primary px-1.5 text-xs font-medium ring-1 ring-secondary',
                  selected === d.key ? 'text-brand-secondary' : 'text-tertiary opacity-0 group-hover:opacity-100',
                )}
              >
                {d.widget.name}
                {d.shared ? t(' · shared') : ''}
              </span>
              {selected === d.key && (
                <div className="absolute -top-3.5 right-3 z-10 flex rounded-lg bg-primary shadow-sm ring-1 ring-secondary">
                  <IconAction icon={ArrowUp} label={t('Move earlier')} onPress={() => move(d.key, -1)} />
                  <IconAction icon={ArrowDown} label={t('Move later')} onPress={() => move(d.key, 1)} />
                  <IconAction icon={Copy01} label={t('Duplicate')} onPress={() => onChange(insert(drafts, locate(drafts, d.key)!.parent, locate(drafts, d.key)!.index + 1, duplicate(d)))} />
                  <IconAction
                    icon={Trash01}
                    danger
                    label={t('Remove')}
                    onPress={() => {
                      onChange(remove(drafts, d.key));
                      setSelected(null);
                    }}
                  />
                </div>
              )}
              {isSection(d) ? (
                <WidgetBlock widget={d.widget} config={sample ? (fillSettings(d.config, sample) as Record<string, unknown>) : d.config} depth={depth}>
                  {d.children.length ? (
                    frames(d.children, depth + 1)
                  ) : (
                    <div
                      onDragOver={(e) => dragging && e.preventDefault()}
                      onDrop={(e) => drop(e, d.key, true)}
                      className="rounded-lg border border-dashed border-primary px-4 py-6 text-center text-sm text-tertiary"
                    >
                      {t('Pick this section, then add widgets — or drag them here.')}
                    </div>
                  )}
                </WidgetBlock>
              ) : (
                // The widget is drawn as it will look, but doesn't react while it's being placed.
                <div className="pointer-events-none select-none" inert>
                  <WidgetBlock widget={d.widget} config={sample ? (fillSettings(d.config, sample) as Record<string, unknown>) : d.config} depth={depth} />
                </div>
              )}
            </div>
          </div>
        ))}
      </PageGrid>
    );
  }

  if (preview) {
    return (
      <div className={cx('bg-secondary_alt px-4 py-6 sm:px-6', className)}>
        <DrilldownHost>
          {drafts.length ? (
            <PageItems items={sample ? toItems(drafts).map((i) => fillItem(i, sample)) : toItems(drafts)} />
          ) : (
            <div className="py-10 text-center text-sm text-tertiary"><EmptyArt kind="page" size="sm" className="mb-2" />{t('Nothing on this page yet.')}</div>
          )}
        </DrilldownHost>
      </div>
    );
  }

  return (
    <div className={cx('grid lg:grid-cols-[15rem_minmax(0,1fr)_20rem]', className)}>
      <aside className="border-b border-secondary p-4 lg:overflow-y-auto lg:border-r lg:border-b-0" aria-label={t('Widget library')}>
        {palette.map(([category, widgets]) => (
          <div key={category} className="mb-5">
            <p className="mb-2 text-xs font-semibold text-quaternary">{category}</p>
            <ul className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
              {widgets.map((w) => {
                const Icon = widgetIcon(w.icon);
                return (
                  <li key={w.id}>
                    <button
                      type="button"
                      onClick={() => add(w)}
                      title={w.description ?? undefined}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-secondary outline-focus-ring ring-1 ring-secondary ring-inset hover:bg-primary_hover focus-visible:outline-2"
                    >
                      <Icon className="size-4 shrink-0 text-fg-quaternary" />
                      <span className="min-w-0 flex-1 truncate">{w.name}</span>
                      <Plus className="size-4 shrink-0 text-fg-quaternary" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {widgetMetas.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-semibold text-quaternary">{t('Saved widgets')}</p>
            <MetaLookupField aria-label={t('Place a saved widget')} size="sm" placeholder={t('Place an existing one…')} items={widgetMetas} value={existing} onChange={addExisting} />
          </div>
        )}
      </aside>

      <div className="min-w-0 bg-secondary_alt px-4 py-6 sm:px-6 lg:overflow-y-auto" onClick={() => setSelected(null)}>
        {error && (
          <div className="mb-4">
            <Alert>{error}</Alert>
          </div>
        )}
        {composite && (
          <div className="mb-5 rounded-xl bg-brand-primary_alt px-4 py-3 text-sm ring-1 ring-secondary ring-inset" onClick={(e) => e.stopPropagation()}>
            <p className="font-semibold text-primary">{t('The parts of the {name} widget', { name: composite.name })}</p>
            <p className="mt-0.5 text-secondary">
              {bindings.length ? (
                <>
                  {t('Write these in a part’s settings to use the widget’s own:')}{' '}
                  {bindings.map((b, i) => (
                    <span key={b.key}>
                      {i > 0 && ', '}
                      <code className="rounded bg-primary px-1 font-mono text-xs">{`{{${b.key}}}`}</code> ({b.label})
                    </span>
                  ))}
                  . {t('The preview shows its defaults.')}
                </>
              ) : (
                t('Give the widget settings in the widget library, then use them here as {{key}}.')
              )}
            </p>
          </div>
        )}
        {drafts.length ? (
          <DrilldownHost>{frames(drafts)}</DrilldownHost>
        ) : (
          <div className="rounded-xl border border-dashed border-primary bg-primary px-6 py-16 text-center">
            <EmptyArt kind="page" className="mb-4" />
            <p className="text-md font-semibold text-primary">{t('An empty page')}</p>
            <p className="mt-1 text-sm text-tertiary">{t('Pick a widget from the library to start. A Banner or Heading is a good first one.')}</p>
          </div>
        )}
      </div>

      <aside className="border-t border-secondary p-4 lg:overflow-y-auto lg:border-t-0 lg:border-l" aria-label={t('Widget settings')}>
        {current ? (
          <Inspector key={current.key} draft={current} options={options} pageId={pageId} bindings={bindings} onChange={set} />
        ) : (
          (idle ?? <p className="text-sm text-tertiary">{t('Pick a widget on the page to change its settings.')}</p>)
        )}
      </aside>
    </div>
  );
}

/** The picked widget's settings, drawn from its library entry's props. */
function Inspector({
  draft,
  options,
  pageId,
  bindings,
  onChange,
}: {
  draft: PageDraft;
  options: MetaOption[];
  pageId: number;
  bindings: Binding[];
  onChange: (fn: (d: PageDraft) => PageDraft) => void;
}) {
  const Icon = widgetIcon(draft.widget.icon);
  const values = propValues(draft.widget, draft.config);
  const setValue = (key: string, value: unknown) => onChange((d) => ({ ...d, config: { ...d.config, [key]: value } }));

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary">
          <Icon className="size-5 text-fg-secondary" />
        </span>
        <div className="min-w-0">
          <p className="text-md font-semibold text-primary">{draft.widget.name}</p>
          {draft.widget.description && <p className="text-xs text-tertiary">{draft.widget.description}</p>}
        </div>
      </div>
      {draft.shared && (
        <Badge type="color" size="sm" color="warning">
          {t('Shared: changes show everywhere it’s placed')}
        </Badge>
      )}

      <NativeSelect
        label={t('Width')}
        value={String(draft.w)}
        onChange={(e) => onChange((d) => ({ ...d, w: Number(e.target.value) }))}
        options={PAGE_WIDTHS.map((w) => ({
          value: String(w),
          label: `${t(widthNames[w])} (${w}/12)`,
        }))}
      />

      {(draft.widget.props ?? []).map((prop) => (
        <PropField key={prop.key} prop={prop} value={values[prop.key]} options={options} pageId={pageId} bindings={bindings} onChange={(v) => setValue(prop.key, v)} />
      ))}

      <Input
        label={t('Widget name')}
        size="sm"
        placeholder={draft.meta_id ? undefined : t('{name} on this page', { name: draft.widget.name })}
        value={draft.name}
        onChange={(name) => onChange((d) => ({ ...d, name }))}
        hint={t('How it’s listed among the metas.')}
      />
    </div>
  );
}

/** One setting, by its type. */
export function PropField({
  prop,
  value,
  options,
  pageId,
  bindings = [],
  onChange,
}: {
  prop: WidgetProp;
  value: unknown;
  options: MetaOption[];
  pageId: number;
  /** In a composite's parts: its settings, which a picker may take instead of a fixed value. */
  bindings?: Binding[];
  onChange: (v: unknown) => void;
}) {
  const text = value == null ? '' : String(value);
  const hint = prop.hint ?? undefined;
  const bound = (type: string) =>
    bindings
      .filter((b) => b.type === type)
      .map((b) => ({
        id: `{{${b.key}}}`,
        label: `↳ ${t('The widget’s “{name}”', { name: b.label })}`,
      }));

  switch (prop.type) {
    case 'textarea':
      return <TextArea label={prop.label} rows={4} value={text} onChange={onChange} hint={hint} />;
    case 'number':
      return <Input label={prop.label} size="sm" type="number" value={text} onChange={(v) => onChange(v === '' ? null : Number(v))} hint={hint} />;
    case 'select':
      return (
        <NativeSelect
          label={prop.label}
          value={text}
          onChange={(e) => onChange(e.target.value)}
          hint={hint}
          options={[
            ...(prop.options ?? []).map((o) => ({
              value: o,
              label: o.charAt(0).toUpperCase() + o.slice(1),
            })),
            ...bound('select').map((b) => ({ value: b.id, label: b.label })),
          ]}
        />
      );
    case 'boolean':
      return <Toggle label={prop.label} hint={hint} isSelected={value === true} onChange={onChange} />;
    case 'meta': {
      const items = options
        .filter((o) => o.id !== pageId && o.type !== 'widget' && (!prop.meta_types?.length || prop.meta_types.includes(o.type ?? '')))
        .map((o) => ({
          id: String(o.id),
          label: prop.meta_types?.length === 1 ? o.name : `${o.name} (${o.type ?? 'no type'})`,
        }));
      return (
        <ComboField
          label={prop.label}
          size="sm"
          placeholder={t('Nothing')}
          items={[...bound('meta'), ...items]}
          value={text}
          onChange={(v) => onChange(!v ? null : v.startsWith('{{') ? v : Number(v))}
          hint={hint}
        />
      );
    }
    case 'list':
      return <ListField prop={prop} value={value} options={options} pageId={pageId} bindings={bindings} onChange={onChange} />;
    case 'image':
      return (
        <div>
          <Input label={prop.label} size="sm" type="url" placeholder="https://…/picture.jpg" value={text} onChange={onChange} hint={hint} />
          <DesignPickButton className="mt-1" onPick={(picture) => onChange(picture.url)} />
        </div>
      );
    default:
      return (
        <Input
          label={prop.label}
          size="sm"
          type={prop.type === 'url' ? 'url' : 'text'}
          placeholder={prop.type === 'url' ? 'https://…' : undefined}
          value={text}
          onChange={onChange}
          hint={hint}
        />
      );
  }
}

/** Rows of a list prop (links, points…), each with the prop's fields. */
function ListField({
  prop,
  value,
  options,
  pageId,
  bindings,
  onChange,
}: {
  prop: WidgetProp;
  value: unknown;
  options: MetaOption[];
  pageId: number;
  bindings: Binding[];
  onChange: (v: unknown) => void;
}) {
  const rows = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
  const fields = prop.fields ?? [];
  const setRow = (i: number, patch: Record<string, unknown>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const moveRow = (i: number, by: -1 | 1) => {
    const next = [...rows];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-secondary">{prop.label}</legend>
      {rows.map((row, i) => (
        <div key={i} className="space-y-3 rounded-lg p-3 ring-1 ring-secondary">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-tertiary">{`${i + 1}. ${String(row[fields[0]?.key] ?? '') || t('New row')}`}</span>
            <div className="flex">
              <IconAction icon={ArrowUp} label={t('Move row {n} up', { n: i + 1 })} onPress={() => i > 0 && moveRow(i, -1)} />
              <IconAction icon={ArrowDown} label={t('Move row {n} down', { n: i + 1 })} onPress={() => i < rows.length - 1 && moveRow(i, 1)} />
              <IconAction icon={Trash01} danger label={t('Remove row {n}', { n: i + 1 })} onPress={() => onChange(rows.filter((_, j) => j !== i))} />
            </div>
          </div>
          {fields.map((f) => (
            <PropField key={f.key} prop={f} value={row[f.key]} options={options} pageId={pageId} bindings={bindings} onChange={(v) => setRow(i, { [f.key]: v })} />
          ))}
        </div>
      ))}
      <Button size="sm" color="link-color" iconLeading={Plus} onPress={() => onChange([...rows, Object.fromEntries(fields.filter((f) => f.default !== undefined).map((f) => [f.key, f.default]))])}>
        {t('Add a row')}
      </Button>
    </fieldset>
  );
}
