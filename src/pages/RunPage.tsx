import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from '@untitledui/icons';
import { useAuth } from '../auth/AuthContext';
import { AppShell } from '../components/AppShell';
import { RunMeta } from '../render/AppView';
import { DrilldownHost } from '../render/DrilldownHost';
import { MetaView } from '../render/MetaView';
import { PageToolsRow } from '../render/pageTools';
import { InScreenApp } from '../render/ScreenApp';
import { clearRenderCache, type MetaDef } from '../render/definitions';
import { t } from '@/i18n';

/**
 * /run/:id — the meta as its users would see it. An app opens as itself; anything else fills the
 * page inside the Meta studio app (the app holding /metas), with a way back to the meta. People who
 * can't build get the main shell instead, with no way to a builder page they can't open.
 */
export default function RunPage() {
  const { id } = useParams();
  const metaId = Number(id);
  const { isBuilder } = useAuth();
  // Start each run from fresh definitions, so changes made in the builder show up.
  useState(clearRenderCache);
  // Like the meta page's breadcrumb: back to the meta (named), then where you are.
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
  return <RunMeta key={id} metaId={metaId} frame={(def) => (isBuilder ? <InScreenApp path="/metas">{content(def)}</InScreenApp> : <AppShell>{content(def)}</AppShell>)} />;
}
