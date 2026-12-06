import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Dataflow03 } from '@untitledui/icons';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Badge } from '@/components/base/badges/badges';
import { Button } from '@/components/base/buttons/button';
import { ButtonGroup, ButtonGroupItem } from '@/components/base/button-group/button-group';
import { ApiError } from '../lib/api';
import { accessApi, type WorkflowWorkspace } from '../lib/accessApi';
import { metaApi, type Meta } from '../lib/metaApi';
import { PageHeader } from '../components/AppShell';
import { Alert } from '../components/ui';
import { StatusPermissionsPanel } from './metas/PermissionsPanel';
import { StatusDot } from './AccessListPages';
import { FitCard } from '../components/AccessLooks';
import { t } from '@/i18n';
import { EmptyArt } from '../components/EmptyArt';

type Tab = 'statuses' | 'permissions' | 'moves' | 'grids';

/**
 * A workflow's workspace (/admin/workflows/:id): its statuses and who may move records into each
 * one or see them (changed on Permissions, the same panel as in the builder), its moves, and the
 * grids whose records move through it. The statuses and moves themselves are drawn in the builder.
 */
export default function WorkflowWorkspacePage() {
  const workflowId = Number(useParams().id);
  const navigate = useNavigate();
  const [ws, setWs] = useState<WorkflowWorkspace | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('statuses');

  const load = useCallback(async () => {
    try {
      setWs(await accessApi.workflowWorkspace(workflowId));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('This workflow could not be loaded.'));
    }
  }, [workflowId]);

  useEffect(() => {
    void load();
    metaApi.get(workflowId).then(setMeta, () => undefined);
  }, [load, workflowId]);

  // Rights changed on Permissions show on Statuses when going back to it.
  const pick = (next: Tab) => {
    if (tab === 'permissions' && next !== 'permissions') void load();
    setTab(next);
  };

  return (
    <>
      <Link to="/admin/workflows" className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-tertiary hover:text-tertiary_hover">
        <ArrowLeft className="size-4 text-fg-quaternary" aria-hidden="true" />
        {t('Workflows')}
      </Link>
      <PageHeader
        title={ws?.workflow.name ?? (error ? t('Not available') : t('Loading…'))}
        subtitle={ws ? ws.workflow.description || ws.workflow.code : undefined}
        actions={
          ws && (
            <Button size="sm" color="secondary" iconLeading={Dataflow03} onPress={() => navigate(`/metas/${ws.workflow.id}`)}>
              {t('Open in builder')}
            </Button>
          )
        }
      />
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}

      {!ws && !error && (
        <div aria-busy="true" aria-label={t('Loading')} className="space-y-2 motion-safe:[&_.bone]:animate-pulse">
          <div className="bone h-9 w-96 rounded-lg bg-secondary" />
          <div className="bone h-48 rounded-xl bg-secondary" />
        </div>
      )}

      {ws && (
        <>
          <ButtonGroup size="sm" aria-label={t('Workflow workspace')} selectionMode="single" disallowEmptySelection selectedKeys={[tab]} onSelectionChange={(keys) => pick(([...keys][0] as Tab) ?? 'statuses')} className="mb-4">
            <ButtonGroupItem id="statuses">{t('Statuses ({n})', { n: ws.statuses.length })}</ButtonGroupItem>
            <ButtonGroupItem id="permissions">{t('Permissions')}</ButtonGroupItem>
            <ButtonGroupItem id="moves">{t('Moves ({n})', { n: ws.transitions.length })}</ButtonGroupItem>
            <ButtonGroupItem id="grids">{t('Grids ({n})', { n: ws.grids.length })}</ButtonGroupItem>
          </ButtonGroup>

          {/* Down to the bottom of the window; each tab's list scrolls inside its card's border. */}
          {tab === 'permissions' ? (
            meta ? <StatusPermissionsPanel meta={meta} fit /> : <div className="h-48 animate-pulse rounded-xl bg-secondary motion-reduce:animate-none" aria-busy="true" />
          ) : (
            <FitCard>
              {tab === 'statuses' &&
                (ws.statuses.length ? (
                  <ul className="divide-y divide-secondary">
                    {ws.statuses.map((s) => (
                      <li key={s.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:px-5">
                        <div className="w-56 shrink-0 text-sm font-semibold text-primary">
                          <StatusDot color={s.color} name={s.name} />
                          <span className="mt-0.5 block text-xs font-normal text-tertiary">{s.code}</span>
                        </div>
                        <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                          {s.enter_open && (
                            <Badge type="pill-color" size="sm" color="gray">
                              {t('Anyone may move records here')}
                            </Badge>
                          )}
                          {s.see_open && (
                            <Badge type="pill-color" size="sm" color="gray">
                              {t('Anyone may see it')}
                            </Badge>
                          )}
                          {s.roles.map((r) => (
                            <Link key={r.id} to={`/admin/roles/${r.id}`} className="rounded-full outline-focus-ring focus-visible:outline-2">
                              <Badge type="pill-color" size="sm" color="brand">
                                {r.name}: {[r.can_enter && t('move into'), r.can_see && t('see')].filter(Boolean).join(', ') || t('no rights')}
                              </Badge>
                            </Link>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Empty text={t('No statuses yet. Draw them in the builder.')} />
                ))}

              {tab === 'moves' &&
                (ws.transitions.length ? (
                  <ul className="divide-y divide-secondary">
                    {ws.transitions.map((m) => (
                      <li key={m.id} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm sm:px-5">
                        <span className={m.from ? 'font-medium text-primary' : 'text-tertiary'}>{m.from ?? t('New record')}</span>
                        <ArrowRight className="size-4 text-fg-quaternary" aria-hidden="true" />
                        <span className="font-medium text-primary">{m.to ?? '—'}</span>
                        {m.criteria && <code className="ml-auto rounded bg-secondary px-1.5 py-0.5 text-xs text-tertiary">{m.criteria}</code>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Empty text={t('No moves yet. Draw them in the builder.')} />
                ))}

              {tab === 'grids' &&
                (ws.grids.length ? (
                  <ul className="divide-y divide-secondary">
                    {ws.grids.map((g) => (
                      <li key={g.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                        <Link to={`/metas/${g.id}`} className="min-w-0 flex-1 truncate text-sm font-semibold text-primary hover:underline">
                          {g.name}
                        </Link>
                        <span className="text-xs text-tertiary">{g.code}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Empty text={t('No grid runs on this workflow yet.')} />
                ))}
            </FitCard>
          )}
        </>
      )}
    </>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="px-4 py-10 text-center text-sm text-tertiary sm:px-5">
      <EmptyArt kind="flow" size="sm" className="mb-2" />
      {text}
    </div>
  );
}
