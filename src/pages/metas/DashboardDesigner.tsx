import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Edit01, Plus, Trash01 } from '@untitledui/icons';
import type { Key } from 'react-aria-components';
import { ApiError } from '../../lib/api';
import { metaApi, type Meta, type MetaOption, type MetaParam, type MetaType } from '../../lib/metaApi';
import { ComboField } from '../../components/ComboField';
import { Alert } from '../../components/ui';
import { ButtonUtility } from '@/components/base/buttons/button-utility';
import { NativeSelect } from '@/components/base/select/select-native';
import { NarrowSettings } from './SettingRow';
import { Button } from '@/components/base/buttons/button';
import { Dropdown } from '@/components/base/dropdown/dropdown';
import { ChartCard, DashboardGrid, HEIGHTS, WIDTHS, cardHeight, chartParams, placement, spanClass } from '../../render/DashboardView';
import { clearRenderCache } from '../../render/definitions';
import { MetaFormModal } from './MetaFormModal';
import { t } from '@/i18n';
import { useDashboardDraft, type Card } from '../projects/dashboardDraft';
import { EmptyArt } from '../../components/EmptyArt';

const widthNames: Record<number, string> = { 3: 'Quarter', 4: 'Third', 6: 'Half', 8: 'Two thirds', 9: 'Three quarters', 12: 'Full width' };
const heightNames: Record<number, string> = { 1: 'Short', 2: 'Medium', 3: 'Tall' };

/**
 * Lays out a dashboard meta. Each placed chart is a param of the dashboard: ref_meta_id is
 * the chart meta, order_number its place, json_config.w / .h its size on the 12-column
 * grid. Every change is saved straight away.
 */
/** reloadKey: changed when charts were placed elsewhere (dropped on the project canvas), to load them again. */
export function DashboardDesigner({ meta, options, onSaved, reloadKey }: { meta: Meta; options: MetaOption[]; onSaved?: () => void; reloadKey?: number }) {
  const navigate = useNavigate();
  // In a narrow side panel: the charts as a list to size and order, without their previews.
  const narrow = useContext(NarrowSettings);
  const [params, setParams] = useState<MetaParam[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState<MetaType[] | null>(null);
  const [chartOptions, setChartOptions] = useState(options);

  const load = useCallback(async () => {
    try {
      setParams(await metaApi.params(meta.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("The layout could not be loaded."));
    }
  }, [meta.id]);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const placed = useMemo(() => chartParams(params ?? []), [params]);
  const charts = useMemo(() => chartOptions.filter((o) => o.type === 'chart').map((o) => ({ id: String(o.id), label: o.name })), [chartOptions]);

  async function run(task: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await task();
      // The running dashboard reads the cached definition; let it see the change.
      clearRenderCache();
      await load();
      onSaved?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("That change could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  /** Places a chart at the end; figures start small, other charts take half a row. */
  const add = (chartId: number) =>
    run(async () => {
      const chart = await metaApi.get(chartId);
      const kpi = chart.json_config?.type === 'kpi';
      const taken = new Set(params?.map((p) => p.field_path));
      let field = chart.code;
      for (let n = 2; taken.has(field); n++) field = `${chart.code}_${n}`;
      await metaApi.createParam(meta.id, {
        field_path: field,
        param_name: field,
        data_type: 'chart',
        ref_meta_id: chart.id,
        is_show: true,
        order_number: Math.max(0, ...(params ?? []).map((p) => p.order_number)) + 1,
        json_config: kpi ? { w: 3, h: 1 } : { w: 6, h: 2 },
      });
      setPicked('');
    });

  const resize = (p: MetaParam, patch: { w?: number; h?: number }) =>
    run(() => metaApi.updateParam(p.id, { json_config: { ...p.json_config, ...placement(p), ...patch } }));

  /** Swaps a chart with its neighbour; order numbers are rewritten so they stay distinct. */
  const move = (i: number, by: -1 | 1) =>
    run(async () => {
      const next = [...placed];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      await Promise.all(next.map((p, k) => (p.order_number === k + 1 ? null : metaApi.updateParam(p.id, { order_number: k + 1 }))));
    });

  function onAction(p: MetaParam, i: number, key: Key) {
    const [what, value] = String(key).split(':');
    if (what === 'w' || what === 'h') resize(p, { [what]: Number(value) });
    else if (what === 'earlier') move(i, -1);
    else if (what === 'later') move(i, 1);
    else if (what === 'edit') navigate(`/metas/${p.ref_meta_id}`);
    else if (what === 'remove') run(() => metaApi.removeParam(p.id));
  }

  const nameOf = (p: MetaParam) => p.label_name || chartOptions.find((o) => o.id === p.ref_meta_id)?.name || t('this chart');
  const createModal = creating && (
    <MetaFormModal
      meta={null}
      types={creating}
      options={chartOptions}
      presetTypeId={creating.find((item) => item.code === 'chart')?.id}
      onClose={() => setCreating(null)}
      onSaved={async (chart) => {
        setCreating(null);
        setChartOptions((o) => [...o, { id: chart.id, code: chart.code, name: chart.name, type: 'chart' }]);
        await add(chart.id);
      }}
    />
  );

  if (narrow) return <NarrowLayout metaId={meta.id} reloadKey={reloadKey} nameOf={(chart, label) => label || chartOptions.find((o) => o.id === chart)?.name || t('this chart')} />;

  return (
    <section className="rounded-xl bg-primary shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]" aria-labelledby="dashboard-designer-title">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-secondary px-4 py-4 sm:px-5">
        <div className="min-w-0">
          <h2 id="dashboard-designer-title" className="text-lg font-semibold text-primary">
            {t("Layout")}
          </h2>
          <p className="mt-0.5 text-sm text-tertiary">{t("Charts sit on a 12-column grid, in order. Use each chart's menu to size or move it.")}</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="min-w-56 flex-1">
            <ComboField aria-label={t("Chart to add")} size="sm" placeholder={t("Pick a chart to add…")} items={charts} value={picked} onChange={setPicked} />
          </div>
          <Button size="sm" iconLeading={Plus} isDisabled={!picked || busy} onPress={() => add(Number(picked))}>
            {t("Add")}
          </Button>
          <Button size="sm" color="secondary" isDisabled={busy} onPress={async () => setCreating(await metaApi.types())}>
            {t("New chart")}
          </Button>
        </div>
      </div>

      <div className="bg-secondary_alt px-4 py-5 sm:px-5">
        {error && (
          <div className="mb-4">
            <Alert>{error}</Alert>
          </div>
        )}
        {!params ? (
          <div className="h-60 animate-pulse rounded-xl bg-secondary motion-reduce:animate-none" />
        ) : placed.length ? (
          <DashboardGrid>
            {placed.map((p, i) => {
              const { w, h } = placement(p);
              return (
                <ChartCard
                  key={p.id}
                  metaId={p.ref_meta_id}
                  title={p.label_name}
                  className={spanClass(w)}
                  height={cardHeight(h)}
                  actions={
                    <Dropdown.Root>
                      <Dropdown.DotsButton
                        aria-label={t('Size and place {name}', { name: nameOf(p) })}
                        className="mt-0.5"
                      />
                      <Dropdown.Popover className="w-56">
                        <Dropdown.Menu onAction={(key) => onAction(p, i, key)}>
                          <Dropdown.Section aria-label={t("Width")}>
                            <Dropdown.SectionHeader className="px-3 pt-1.5 pb-1 text-xs font-semibold text-tertiary">{t("Width")}</Dropdown.SectionHeader>
                            {WIDTHS.map((x) => (
                              <Dropdown.Item key={x} id={`w:${x}`} label={t(widthNames[x])} addon={x === w ? t("Now") : `${x}/12`} isDisabled={x === w} />
                            ))}
                          </Dropdown.Section>
                          <Dropdown.Separator />
                          <Dropdown.Section aria-label={t("Height")}>
                            <Dropdown.SectionHeader className="px-3 pt-1.5 pb-1 text-xs font-semibold text-tertiary">{t("Height")}</Dropdown.SectionHeader>
                            {HEIGHTS.map((x) => (
                              <Dropdown.Item key={x} id={`h:${x}`} label={t(heightNames[x])} addon={x === h ? t("Now") : undefined} isDisabled={x === h} />
                            ))}
                          </Dropdown.Section>
                          <Dropdown.Separator />
                          <Dropdown.Section aria-label={t("Arrange")}>
                            <Dropdown.Item id="earlier" icon={ArrowLeft} label={t("Move earlier")} isDisabled={i === 0} />
                            <Dropdown.Item id="later" icon={ArrowRight} label={t("Move later")} isDisabled={i === placed.length - 1} />
                            <Dropdown.Item id="edit" icon={Edit01} label={t("Edit chart")} />
                            <Dropdown.Item id="remove" icon={Trash01} label={t("Remove from dashboard")} />
                          </Dropdown.Section>
                        </Dropdown.Menu>
                      </Dropdown.Popover>
                    </Dropdown.Root>
                  }
                />
              );
            })}
          </DashboardGrid>
        ) : (
          <div className="rounded-xl bg-primary px-6 py-12 text-center shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]">
            <EmptyArt kind="pie" className="mb-4" />
            <p className="text-md font-semibold text-primary">{t("No charts on this dashboard yet")}</p>
            <p className="mt-1 text-sm text-tertiary">{t("Pick a chart above, or make a new one.")}</p>
          </div>
        )}
      </div>

      {createModal}
    </section>
  );
}

/**
 * The layout in a narrow side panel: the charts as a list to size, order and take off. Shares
 * the canvas's draft (see dashboardDraft), so changes show on both and wait for Save.
 */
function NarrowLayout({ metaId, reloadKey, nameOf }: { metaId: number; reloadKey?: number; nameOf: (chart: number | null, label: string | null) => string }) {
  const { cards, change } = useDashboardDraft(metaId, reloadKey);
  const set = (key: string, patch: Partial<Card>) => change((list) => list.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  const move = (i: number, by: -1 | 1) =>
    change((list) => {
      const next = [...list];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return next;
    });
  return (
    <div aria-label={t('Layout')} className="space-y-5">
      {!cards ? (
        <div className="h-40 animate-pulse rounded-lg bg-secondary motion-reduce:animate-none" />
      ) : cards.length ? (
        <ul className="space-y-4" aria-label={t('Charts on this dashboard')}>
          {cards.map((c, i) => {
            const name = nameOf(c.chart, c.label);
            return (
              <li key={c.key} className="space-y-2">
                <div className="flex items-center gap-1">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-secondary">{name}</span>
                  <ButtonUtility size="xs" color="tertiary" icon={ArrowUp} tooltip={t('Move earlier')} aria-label={t('Move earlier')} isDisabled={i === 0} onPress={() => move(i, -1)} />
                  <ButtonUtility size="xs" color="tertiary" icon={ArrowDown} tooltip={t('Move later')} aria-label={t('Move later')} isDisabled={i === cards.length - 1} onPress={() => move(i, 1)} />
                  <ButtonUtility size="xs" color="tertiary" icon={Trash01} tooltip={t('Remove from dashboard')} aria-label={t('Remove from dashboard')} onPress={() => change((list) => list.filter((x) => x.key !== c.key))} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <NativeSelect
                    aria-label={t('Width of {name}', { name })}
                    size="sm"
                    value={String(c.w)}
                    onChange={(e) => set(c.key, { w: Number(e.target.value) })}
                    options={WIDTHS.map((x) => ({ value: String(x), label: t(widthNames[x]) }))}
                  />
                  <NativeSelect
                    aria-label={t('Height of {name}', { name })}
                    size="sm"
                    value={String(c.h)}
                    onChange={(e) => set(c.key, { h: Number(e.target.value) })}
                    options={HEIGHTS.map((x) => ({ value: String(x), label: t(heightNames[x]) }))}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="py-6 text-center text-sm text-tertiary">{t('No charts yet. Drag charts onto the dashboard from the left.')}</p>
      )}
    </div>
  );
}
