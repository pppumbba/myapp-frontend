import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Home02, LogIn01 } from '@untitledui/icons';
import { Button } from '@/components/base/buttons/button';
import { AppShell } from '../components/AppShell';
import { FullPageLoader } from '../components/LogoLoader';
import { useAuth } from '../auth/AuthContext';
import { t } from '@/i18n';

/**
 * An address the app has no page for. Signed in (with a customer) it shows inside the main
 * sidebar, so the person can carry on from there; a guest gets it on its own, with Sign in.
 */
export default function NotFoundPage() {
  const { user, customer, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (user && customer) {
    return (
      <AppShell>
        <NotFound signedIn />
      </AppShell>
    );
  }
  return (
    <div className="flex min-h-screen bg-primary">
      <NotFound signedIn={!!user} />
    </div>
  );
}

function NotFound({ signedIn }: { signedIn: boolean }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  // Back only when there is a page of ours to go back to (not a link opened in a new tab).
  const canGoBack = (window.history.state?.idx ?? 0) > 0;

  useEffect(() => {
    const before = document.title;
    document.title = `${t('Page not found')} · Wand Studio`;
    return () => {
      document.title = before;
    };
  }, []);

  return (
    <main className="m-auto flex w-full max-w-md flex-col items-center px-6 py-16 text-center">
      <MissingMark />
      <p className="mt-8 text-sm font-semibold text-brand-secondary">404</p>
      <h1 className="mt-2 text-display-xs font-semibold text-primary">{t("This page doesn't exist")}</h1>
      <p className="mt-3 text-md text-tertiary">{t('The link may be old, or the page was moved or removed.')}</p>
      <p className="mt-4 max-w-full truncate rounded-md bg-primary px-2.5 py-1 font-mono ring-1 ring-secondary text-xs text-tertiary" title={pathname + search}>
        {pathname + search}
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        {canGoBack && (
          <Button size="md" color="secondary" iconLeading={ArrowLeft} onPress={() => navigate(-1)}>
            {t('Back')}
          </Button>
        )}
        {signedIn ? (
          <Button size="md" iconLeading={Home02} onPress={() => navigate('/', { replace: true })}>
            {t('Go home')}
          </Button>
        ) : (
          <Button size="md" iconLeading={LogIn01} onPress={() => navigate('/login', { replace: true })}>
            {t('Sign in')}
          </Button>
        )}
      </div>
    </main>
  );
}

/** The logo with its smallest square gone: only a dashed outline where it should be. */
function MissingMark() {
  return (
    <svg width="72" height="72" viewBox="0 0 32 32" aria-hidden="true" className="overflow-visible" style={{ fill: 'var(--color-bg-brand-solid, #4f39f6)' }}>
      <rect width="14" height="14" rx="2" />
      <rect x="15.5" y="15.5" width="9.5" height="9.5" rx="1.5" fillOpacity="0.55" />
      <rect x="26.75" y="26.75" width="5" height="5" rx="1" fill="none" stroke="var(--color-bg-brand-solid, #4f39f6)" strokeOpacity="0.45" strokeWidth="0.5" strokeDasharray="1 0.8" />
    </svg>
  );
}
