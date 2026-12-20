import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft } from '@untitledui/icons';
import { useAuth } from '../auth/AuthContext';
import { AppShell } from '../components/AppShell';
import { ApiError } from '../lib/api';
import { runPath } from '../lib/appLink';
import { dataApi } from '../lib/dataApi';
import { libraryApi } from '../lib/libraryApi';
import { RunMeta } from '../render/AppView';
import { DrilldownHost } from '../render/DrilldownHost';
import { MetaView } from '../render/MetaView';
import { PageToolsRow } from '../render/pageTools';
import { InScreenApp } from '../render/ScreenApp';
import { clearRenderCache, loadDef, type MetaDef } from '../render/definitions';
import NotFoundPage from './NotFoundPage';
import { t } from '@/i18n';

/** /run/... — the old address of these pages, which the backend still links to (the phone app uses it): the same under /app. */
export function OldRunPath() {
  const { pathname, search, hash } = useLocation();
  return <Navigate to={`/app${pathname.slice('/run'.length)}${search}${hash}`} replace />;
}

/**
 * /app/:code — the meta as its users would see it. An app opens as itself; anything else fills the
 * page inside the Meta studio app (the app holding /metas), with a way back to the meta. People who
 * can't build get the main shell instead, with no way to a builder page they can't open.
 * /app/:id (old links, notifications, chat cards) opens the same and moves the address to the code.
 */
export default function RunPage() {
  const { id: key = '', screen } = useParams();
  const { search, hash } = useLocation();
  const byId = /^\d+$/.test(key);
  // Start each run from fresh definitions, so changes made in the builder show up.
  useState(clearRenderCache);
  // Which meta this is. A code is looked up; an id is loaded, and moves to its code. Either one
  // that doesn't exist, or that this person may not open, is a 404 (id null). Any other failure
  // (server down, …) leaves the id to RunMeta, which says what went wrong.
  const [found, setFound] = useState<{ key: string; id: number | null; code?: string }>();
  useEffect(() => {
    let live = true;
    const missing = (err: unknown) => !byId || (err instanceof ApiError && (err.status === 404 || err.status === 403));
    const lookup = byId ? loadDef(Number(key)).then((def) => def.meta) : dataApi.metaByCode(key).then((meta) => ({ id: meta.id, code: key }));
    lookup.then(
      (meta) => live && setFound({ key, id: meta.id, code: meta.code }),
      (err) => live && setFound({ key, id: missing(err) ? null : Number(key) }),
    );
    return () => {
      live = false;
    };
  }, [key, byId]);
  // Just moved from its id to its code: already known.
  const metaId = found && (found.key === key || found.code === key) ? found.id : undefined;
  const { isBuilder } = useAuth();
  // Counted once per opening (moving between its screens keeps the same page), for Frequently used apps.
  const counted = useRef<number | null>(null);
  useEffect(() => {
    if (typeof metaId !== 'number' || counted.current === metaId) return;
    counted.current = metaId;
    libraryApi.opened(metaId).catch(() => undefined);
  }, [metaId]);

  if (metaId === null) return <NotFoundPage />;
  if (byId && found?.code) return <Navigate to={runPath({ id: metaId!, code: found.code }) + (screen ? `/${encodeURIComponent(screen)}` : '') + search + hash} replace />;
  // Until it's known which meta this is, show nothing, like RunMeta does.
  if (metaId === undefined) return <div className="min-h-screen" aria-busy="true" />;
  const content = (def: MetaDef) => (
    <PageToolsRow
      className={isBuilder ? "mb-6 min-h-9" : "mb-6"}
      start={
        isBuilder ? (
        <nav aria-label={t('Breadcrumb')} className="flex min-w-0 items-center gap-2 text-sm">
          <Link to={`/metas/${metaId}`} className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-tertiary hover:text-tertiary_hover">
            <ArrowLeft className="size-5 shrink-0 text-fg-quaternary" />
            <span className="truncate">{def.meta.name}</span>
          </Link>
          <span aria-hidden="true" className="text-quaternary">
            /
          </span>
          <span aria-current="page" className="shrink-0 font-semibold text-primary">
            {t('View')}
          </span>
        </nav>
        ) : undefined
      }
    >
      <DrilldownHost>
        <MetaView metaId={metaId} fill />
      </DrilldownHost>
    </PageToolsRow>
  );
  return <RunMeta key={metaId} metaId={metaId} frame={(def) => (isBuilder ? <InScreenApp path="/metas">{content(def)}</InScreenApp> : <AppShell>{content(def)}</AppShell>)} />;
}
