import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { metaApi, type Meta, type MetaOption, type MetaType } from '../lib/metaApi';
import { AppChip, AppChipSkeleton, AppTile, AppTileSkeleton } from '../components/AppTile';
import { libraryApi, type FrequentApp } from '../lib/libraryApi';
import { useRowReveal } from '../components/RowReveal';
import { HomeLayout } from '../components/HomeHeader';
import { Plus } from '@untitledui/icons';
import { Button } from '@/components/base/buttons/button';
import { MetaFormModal } from './metas/MetaFormModal';
import { t } from '@/i18n';

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return t('Good morning');
  if (h < 18) return t('Good afternoon');
  return t('Good evening');
}

export default function Dashboard() {
  const { user, isAdmin } = useAuth();
  const [metas, setMetas] = useState<Meta[]>([]);
  const [types, setTypes] = useState<MetaType[]>([]);
  const [options, setOptions] = useState<MetaOption[]>([]);
  const [loaded, setLoaded] = useState(false);
  // The apps the user opens most (ids, most opened first); null while loading.
  const [frequent, setFrequent] = useState<FrequentApp[] | null>(null);
  // The type to start a new meta with, or undefined when the dialog is closed.
  const [creatingType, setCreatingType] = useState<number | null | undefined>(undefined);
  const navigate = useNavigate();

  async function load() {
    try {
      const [m, item, o] = await Promise.all([metaApi.list(), metaApi.types(), metaApi.options()]);
      setMetas(m);
      setTypes(item);
      setOptions(o);
    } catch {
      // The home page still works without data; the Metas page shows the error in full.
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => {
    load();
    // Apart from the rest: if it fails, the row is just left out.
    libraryApi.frequent().then(setFrequent, () => setFrequent([]));
  }, []);

  const firstName = (user?.name ?? '').split(' ')[0];
  const apps = metas.filter((m) => m.type?.code === 'app');
  // Frequently used: the opened apps that are still among the apps, most opened first.
  const byId = new Map(apps.map((a) => [a.id, a]));
  const often = (frequent ?? []).map((f) => byId.get(f.meta_id)).filter((a): a is Meta => !!a);
  // Bones until both lists are in, one per app the server named.
  const oftenBones = loaded ? 0 : (frequent?.length ?? 0);
  // Loaded: Your apps arrive a row at a time (components/RowReveal).
  const { ref: revealRef, drawn, waiting, className: revealClass } = useRowReveal(apps.slice(0, 8), { ready: loaded });

  // Home has no sidebar: its own bar across the top, then the page.
  return (
    <HomeLayout>
      <section className="relative mb-6 overflow-hidden rounded-xl bg-brand-section px-5 py-6 text-white sm:px-7 sm:py-7">
        <div className="relative max-w-xl">
          <h1 className="text-display-xs font-semibold">
            {greeting()}
            {firstName ? `, ${firstName}` : ''}
          </h1>
        </div>
      </section>

      {(oftenBones > 0 || often.length > 0) && (
        <section className="mb-7" aria-labelledby="often-heading">
          <h2 id="often-heading" className="mb-3 text-md font-semibold text-primary">
            {t('Frequently used')}
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {oftenBones > 0
              ? Array.from({ length: oftenBones }, (_, i) => <AppChipSkeleton key={`bone-${i}`} />)
              : often.map((a) => <AppChip key={a.id} app={a} />)}
          </div>
        </section>
      )}

      {apps.length > 0 && (
        <section className="mb-7" aria-labelledby="apps-heading">
          <div className="mb-3 flex items-end justify-between gap-3">
            <h2 id="apps-heading" className="text-md font-semibold text-primary">
              {t('Your apps')}
            </h2>
            <Link to="/apps" className="shrink-0 text-sm font-semibold text-brand-secondary hover:text-brand-secondary_hover">
              {t('See all apps')}
            </Link>
          </div>
          <div ref={revealRef} className={`grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${revealClass}`}>
            {drawn.map((a) => (
              <AppTile key={a.id} app={a} />
            ))}
            {Array.from({ length: waiting }, (_, i) => (
              <AppTileSkeleton key={`bone-${i}`} />
            ))}
          </div>
        </section>
      )}

      {isAdmin && loaded && apps.length === 0 && types.length > 0 && (
        <div className="text-center">
          <Button size="lg" iconLeading={Plus} onPress={() => setCreatingType(types.find((item) => item.code === 'app')?.id ?? null)}>
            {t('Create your first app')}
          </Button>
        </div>
      )}

      {creatingType !== undefined && (
        <MetaFormModal
          meta={null}
          types={types}
          options={options}
          presetTypeId={creatingType ?? undefined}
          onClose={() => setCreatingType(undefined)}
          // A new app opens on its own page, to be built there.
          onSaved={(saved) => navigate(`/metas/${saved.id}`)}
        />
      )}
    </HomeLayout>
  );
}
