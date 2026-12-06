import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft } from '@untitledui/icons';
import { Link } from 'react-router-dom';
import { ApiError } from '../lib/api';
import { metaApi, type Meta } from '../lib/metaApi';
import { PageHeader } from '../components/AppShell';
import { AppTile } from '../components/AppTile';
import { Bone, useRowReveal } from '../components/RowReveal';
import { HomeLayout } from '../components/HomeHeader';
import { Alert } from '../components/ui';
import { t } from '@/i18n';
import { EmptyArt } from '../components/EmptyArt';

/** Only the app metas: open one to use it. */
export default function AppsPage() {
  const [metas, setMetas] = useState<Meta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    metaApi
      .list()
      .then(setMetas)
      .catch((err) => setError(err instanceof ApiError ? err.message : t('Apps could not be loaded. Check that the API is running.')))
      .finally(() => setLoading(false));
  }, []);

  const apps = useMemo(() => metas.filter((m) => m.type?.code === 'app'), [metas]);
  // Loaded: the apps take the skeletons' places a row at a time (components/RowReveal).
  const { ref: revealRef, drawn, waiting, className: revealClass } = useRowReveal(apps, { ready: !loading });

  // Like home: no sidebar, the top bar over the page.
  return (
    <HomeLayout>
      <Link to="/" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-tertiary hover:text-tertiary_hover">
        <ArrowLeft className="size-5 text-fg-quaternary" />
        {t('Home')}
      </Link>
      <PageHeader title={t('Apps')} subtitle={t('Each app has a menu that opens its screens. Open one to use it the way its users will.')} />

      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label={t('Loading apps')}>
          {Array.from({ length: 6 }, (_, i) => (
            <Bone key={i} className="h-44" />
          ))}
        </div>
      ) : apps.length ? (
        <div ref={revealRef} className={`grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 ${revealClass}`}>
          {drawn.map((a) => (
            <AppTile key={a.id} app={a} />
          ))}
          {Array.from({ length: waiting }, (_, i) => (
            <Bone key={`bone-${i}`} className="h-44" />
          ))}
        </div>
      ) : (
        <div className="rounded-xl bg-primary px-6 py-10 text-center shadow-xs ring-1 ring-secondary ring-inset">
          <EmptyArt kind="apps" className="mb-4" />
          <p className="text-sm font-semibold text-primary">{t('No apps yet')}</p>
        </div>
      )}
    </HomeLayout>
  );
}
