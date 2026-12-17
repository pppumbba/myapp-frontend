import { useMemo } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { isRunPathOf } from '../lib/appLink';
import type { MetaParam } from '../lib/metaApi';
import { Alert } from '../components/ui';
import { Tab, TabList, TabPanel, Tabs } from '@/components/application/tabs/tabs';
import { CalendarView } from './CalendarView';
import { MapView } from './MapView';
import { ChartCard, DashboardView } from './DashboardView';
import { FormView } from './FormView';
import { GanttView } from './GanttView';
import { GridView } from './GridView';
import { ImportView } from './ImportView';
import { PageView, WidgetMetaView } from './PageView';
import { ReportView } from './ReportView';
import { MatrixView } from './MatrixView';
import { QueryView } from './QueryView';
import { StageQueryView } from './StageQueryView';
import { StatementView } from './StatementView';
import { WorkspaceView } from './WorkspaceView';
import { presetOf, useMetaDef, type MetaDef, type Preset } from './definitions';
import { ThemeView } from './ThemeView';
import { MenuStylePreview, menuSettingsOf } from '../pages/metas/MenuStyleDesigner';
import { appImageUrl } from '../lib/appImageApi';
import { useAuth } from '../auth/AuthContext';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import { tabStyleOf } from './tabStyle';
import { t } from '@/i18n';

// Tabs can hold tabs; stop before a meta that (by mistake) contains itself loops forever.
const MAX_DEPTH = 4;

/**
 * Renders any non-app meta by its type. Apps are handled by AppView, which hosts these.
 * preset: values from the tab or menu item showing it (see presetOf): a grid's starting
 * and fixed filters, a form's starting and fixed values. fill: it is the page's main screen, so a
 * grid reaches down to the bottom of the window.
 */
export function MetaView({ metaId, depth = 0, preset: given, fill }: { metaId: number; depth?: number; preset?: Preset; fill?: boolean }) {
  const { def, error } = useMetaDef(metaId);
  // Kept by value: a new object each render would reload the form it gives fixed values to.
  const presetKey = JSON.stringify(given ?? null);
  const preset = useMemo(() => given, [presetKey]);
  // A link like /app/{form or report}?record=12 (e.g. from a notification) opens that record.
  const { pathname } = useLocation();
  const [search] = useSearchParams();
  const linked = isRunPathOf(pathname, def?.meta ?? { id: metaId }) ? search.get('record') : null;

  if (error) return <Alert>{error}</Alert>;
  if (!def) return <div className="h-64" aria-busy="true" />;
  if (depth > MAX_DEPTH) return <Alert>{t('These screens are nested too deeply to show.')}</Alert>;

  switch (def.meta.type?.code) {
    case 'datagrid':
      return <GridView def={def} scope={preset?.fixed} initialFilters={preset?.filters} fill={fill} />;
    case 'form':
      return <FormView metaId={def.meta.id} recordId={linked} defaults={preset?.defaults} fixed={preset?.fixed} />;
    case 'calendar':
      return <CalendarView def={def} scope={preset?.fixed} initialFilters={preset?.filters} />;
    case 'map':
      return <MapView def={def} scope={preset?.fixed} initialFilters={preset?.filters} />;
    case 'gantt':
      return <GanttView def={def} scope={preset?.fixed} initialFilters={preset?.filters} />;
    case 'statement':
      return <StatementView def={def} scope={preset?.fixed} initialFilters={preset?.filters} />;
    case 'report':
      return <ReportView def={def} recordId={linked} />;
    case 'dashboard':
      return <DashboardView def={def} />;
    case 'chart':
      return <ChartCard metaId={def.meta.id} height={420} />;
    case 'page':
    case 'widget_template':
      return <PageView def={def} />;
    case 'widget':
      return <WidgetMetaView def={def} />;
    case 'notification':
      return <Alert>{t('"{name}" is a notification: it is sent by itself when its moment comes. Change it in the builder.', { name: def.meta.name })}</Alert>;
    case 'excel_import':
      return <ImportView def={def} />;
    case 'tabs':
      return <TabsView def={def} depth={depth} fill={fill} />;
    case 'workspace':
      return <WorkspaceView def={def} recordId={linked} single />;
    case 'matrix':
      return <MatrixView def={def} />;
    case 'query':
      return <QueryView def={def} defaults={preset?.defaults} />;
    case 'stage_query':
      return <StageQueryView def={def} defaults={preset?.defaults} />;
    case 'theme':
      return <ThemeView def={def} />;
    case 'menu_style':
      return (
        <div className="max-w-xl">
          <MenuStylePreview menu={menuSettingsOf(def.meta)} picture={appImageUrl(def.meta, 'background')} />
        </div>
      );
    case 'app':
      return <Alert>{t("An app can't be opened inside another screen. Open it on its own instead.")}</Alert>;
    case 'screen': {
      // A built-in page has its own address; put it in an app's menu to show it there.
      const path = typeof def.meta.json_config?.path === 'string' ? def.meta.json_config.path : null;
      return (
        <div className="rounded-xl bg-primary px-6 py-10 text-center shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]">
          <p className="text-sm text-tertiary">{t('A built-in screen of the system.')}</p>
          {path && (
            <Link to={path} className="mt-1 inline-block text-sm font-semibold text-brand-secondary hover:underline">
              {t('Open {path}', { path })}
            </Link>
          )}
        </div>
      );
    }
    default:
      return <Alert>{t('"{name}" has no type, so there is nothing to show.', { name: def.meta.name })}</Alert>;
  }
}

/**
 * A tabs meta: each param is a tab showing the meta it refers to, with the values its
 * json_config gives (filters, fixed, defaults: see presetOf).
 */
function TabsView({ def, depth, fill }: { def: MetaDef; depth: number; fill?: boolean }) {
  const { user, can } = useAuth();
  const tabs = def.params.filter((p): p is MetaParam & { ref_meta_id: number } => p.is_show && !!p.ref_meta_id && can(p.ref_meta_id, 'view'));

  // json_config.tab_style: underline (default), pill, or sidebar (underline on phones, where a side list leaves no room).
  const style = tabStyleOf(def.meta.json_config?.tab_style);
  const wide = useBreakpoint('md');
  const sidebar = style === 'sidebar' && wide;

  if (!tabs.length) return <Alert>{t('This tab set has no tabs that open a screen yet.')}</Alert>;

  const list = tabs.map((item) => <Tab key={item.id} id={String(item.id)} label={item.label_name || item.param_name} />);
  const panels = tabs.map((item) => (
    <TabPanel key={item.id} id={String(item.id)}>
      <MetaView metaId={item.ref_meta_id} depth={depth + 1} preset={presetOf(item, user)} fill={fill} />
    </TabPanel>
  ));

  if (sidebar) {
    return (
      <Tabs orientation="vertical" className="flex-row items-start gap-6">
        <TabList type="button-gray" orientation="vertical" size="sm" aria-label={def.meta.name} className="sticky top-4 w-48 shrink-0">
          {list}
        </TabList>
        <div className="min-w-0 flex-1">{panels}</div>
      </Tabs>
    );
  }

  return (
    <Tabs>
      <TabList type={style === 'pill' ? 'pill' : 'underline'} size="sm" aria-label={def.meta.name} className="mb-6">
        {list}
      </TabList>
      {panels}
    </Tabs>
  );
}
