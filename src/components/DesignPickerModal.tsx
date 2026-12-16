import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw01, SearchLg, Trash01 } from '@untitledui/icons';
import { ApiError } from '../lib/api';
import { useAuth } from '../auth/AuthContext';
import { designApi, type CanvaDesign, type DesignConnection, type DesignImport, type FigmaFrame } from '../lib/designApi';
import { formatLocale } from '../lib/dateFormat';
import { Alert, IconAction } from './ui';
import { ConfirmDialog, Modal } from './Modal';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { NativeSelect } from '@/components/base/select/select-native';
import { SlidingButtonGroup } from '@/components/base/button-group/sliding-button-group';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';

type Format = 'png' | 'jpg' | 'pdf';
type Source = 'figma' | 'canva' | 'kept';

const message = (err: unknown) => (err instanceof ApiError ? err.message : t('That did not work.'));
const FORMAT_LABELS: Record<Format, string> = { png: 'PNG', jpg: 'JPG', pdf: 'PDF' };

/**
 * Picks a picture from Figma (a frame of a file, by its link) or Canva (a design and page), or
 * one kept before, and keeps it here (backend: DesignImports): onPick gets the kept picture,
 * whose url stays the same when it is refreshed later. formats: what the place can show.
 */
export function DesignPickerModal({ formats = ['png', 'jpg'], onPick, onClose }: { formats?: Format[]; onPick: (picture: DesignImport) => void; onClose: () => void }) {
  const [connections, setConnections] = useState<DesignConnection[] | null>(null);
  const [source, setSource] = useState<Source>('figma');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    designApi.connections().then(
      (list) => {
        setConnections(list);
        if (!list.some((c) => c.provider === 'figma')) setSource(list.some((c) => c.provider === 'canva') ? 'canva' : 'kept');
      },
      (err) => {
        setConnections([]);
        setError(message(err));
      },
    );
  }, []);

  const options = useMemo(
    () => [
      ...(connections?.some((c) => c.provider === 'figma') ? [{ id: 'figma' as Source, label: 'Figma' }] : []),
      ...(connections?.some((c) => c.provider === 'canva') ? [{ id: 'canva' as Source, label: 'Canva' }] : []),
      { id: 'kept' as Source, label: t('Kept pictures') },
    ],
    [connections],
  );
  const ofSource = (connections ?? []).filter((c) => c.provider === source);

  return (
    <Modal title={t('Picture from Figma or Canva')} description={t('A copy is kept here; Refresh brings the latest from the design later.')} onClose={onClose} size="lg">
      <div className="modal-split space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SlidingButtonGroup aria-label={t('Where from')} value={source} options={options} onChange={setSource} />
          {connections?.length === 0 && (
            <p className="text-sm text-tertiary">
              {t('Figma and Canva are not connected.')}{' '}
              <Link to="/admin/integrations" className="font-semibold text-brand-secondary underline">
                {t('Connect them under Integrations')}
              </Link>
            </p>
          )}
        </div>
        {error && <Alert>{error}</Alert>}
        {source === 'figma' && ofSource.length > 0 && <FigmaPane key="figma" connections={ofSource} formats={formats} onPick={onPick} onClose={onClose} />}
        {source === 'canva' && ofSource.length > 0 && <CanvaPane key="canva" connections={ofSource} formats={formats} onPick={onPick} onClose={onClose} />}
        {source === 'kept' && <KeptPane formats={formats} onPick={onPick} onClose={onClose} />}
      </div>
    </Modal>
  );
}

/** The connection to use when there are several of one tool. */
function ConnectionSelect({ connections, value, onChange }: { connections: DesignConnection[]; value: number; onChange: (id: number) => void }) {
  if (connections.length < 2) return null;
  return <NativeSelect label={t('Connection')} value={String(value)} onChange={(e) => onChange(Number(e.target.value))} options={connections.map((c) => ({ value: String(c.id), label: c.name }))} />;
}

function FormatSelect({ formats, value, onChange }: { formats: Format[]; value: Format; onChange: (f: Format) => void }) {
  return <NativeSelect label={t('Format')} value={value} onChange={(e) => onChange(e.target.value as Format)} options={formats.map((f) => ({ value: f, label: FORMAT_LABELS[f] }))} />;
}

/** A card to pick in a grid of previews. */
function PickCard({ picked, image, title, detail, onPick }: { picked: boolean; image: string | null; title: string; detail: string; onPick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={picked}
      onClick={onPick}
      className={cx(
        'flex min-w-0 flex-col overflow-hidden rounded-lg text-left ring-1 outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2',
        picked ? 'ring-2 ring-brand' : 'ring-secondary hover:bg-primary_hover',
      )}
    >
      <span className="flex aspect-[4/3] items-center justify-center overflow-hidden bg-secondary">
        {image ? <img src={image} alt="" loading="lazy" className="size-full object-contain" /> : <span className="text-xs text-quaternary">{t('No preview')}</span>}
      </span>
      <span className="block truncate px-2.5 pt-2 text-sm font-medium text-primary">{title || t('Untitled')}</span>
      <span className="block truncate px-2.5 pb-2 text-xs text-tertiary">{detail}</span>
    </button>
  );
}

/** Footer: Cancel and the button that keeps the pick. */
function PickFooter({ busy, disabled, label, onClose, onKeep }: { busy: boolean; disabled: boolean; label: string; onClose: () => void; onKeep: () => void }) {
  return (
    <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
      <Button size="xs" color="secondary" onPress={onClose}>
        {t('Cancel')}
      </Button>
      <Button size="xs" isDisabled={disabled} isLoading={busy} showTextWhileLoading onPress={onKeep}>
        {label}
      </Button>
    </div>
  );
}

function FigmaPane({ connections, formats, onPick, onClose }: { connections: DesignConnection[]; formats: Format[]; onPick: (p: DesignImport) => void; onClose: () => void }) {
  const [integration, setIntegration] = useState(connections[0].id);
  const [link, setLink] = useState('');
  const [file, setFile] = useState<{ file_key: string; name: string; frames: FigmaFrame[] } | null>(null);
  const [picked, setPicked] = useState<FigmaFrame | null>(null);
  const [format, setFormat] = useState<Format>(formats[0]);
  const [scale, setScale] = useState('2');
  const [busy, setBusy] = useState<'open' | 'keep' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function open(e: FormEvent) {
    e.preventDefault();
    setBusy('open');
    setError(null);
    try {
      const answer = await designApi.frames(integration, link.trim());
      setFile(answer);
      setPicked(answer.frames.find((f) => f.id === answer.node_id) ?? null);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(null);
    }
  }

  async function keep() {
    if (!file || !picked) return;
    setBusy('keep');
    setError(null);
    try {
      onPick(await designApi.keep({ integration_id: integration, source_key: file.file_key, source_node: picked.id, source_url: link.trim(), name: picked.name, format, scale: format === 'pdf' ? null : Number(scale) }));
    } catch (err) {
      setError(message(err));
      setBusy(null);
    }
  }

  return (
    <>
      <div className="modal-scroll space-y-4">
        <form onSubmit={open} className="flex flex-wrap items-end gap-3">
          <ConnectionSelect connections={connections} value={integration} onChange={setIntegration} />
          <div className="min-w-64 flex-1">
            <Input label={t('Figma file link')} autoFocus value={link} onChange={setLink} placeholder="https://www.figma.com/design/…" hint={t('In Figma: Share → Copy link, or right-click a frame → Copy link to selection.')} />
          </div>
          <Button size="sm" color="secondary" type="submit" iconLeading={SearchLg} isLoading={busy === 'open'} showTextWhileLoading isDisabled={!link.trim()}>
            {t('Open')}
          </Button>
        </form>
        {error && <Alert>{error}</Alert>}
        {file && (
          <>
            <p className="text-sm text-tertiary">{t('{file}: {count} frames', { file: file.name, count: file.frames.length })}</p>
            {file.frames.length === 0 ? (
              <p className="text-sm text-tertiary">{t('This file has no frames at the top of its pages.')}</p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {file.frames.map((f) => (
                  <PickCard key={f.id} picked={picked?.id === f.id} image={f.thumbnail} title={f.name} detail={`${f.page} · ${f.width}×${f.height}`} onPick={() => setPicked(f)} />
                ))}
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <FormatSelect formats={formats} value={format} onChange={setFormat} />
              {format !== 'pdf' && (
                <NativeSelect
                  label={t('Size')}
                  value={scale}
                  onChange={(e) => setScale(e.target.value)}
                  options={[
                    { value: '1', label: '1×' },
                    { value: '2', label: t('2× (sharp on most screens)') },
                    { value: '3', label: '3×' },
                  ]}
                />
              )}
            </div>
          </>
        )}
      </div>
      <PickFooter busy={busy === 'keep'} disabled={!picked || busy !== null} label={t('Use this frame')} onClose={onClose} onKeep={() => void keep()} />
    </>
  );
}

function CanvaPane({ connections, formats, onPick, onClose }: { connections: DesignConnection[]; formats: Format[]; onPick: (p: DesignImport) => void; onClose: () => void }) {
  const [integration, setIntegration] = useState(connections[0].id);
  const connection = connections.find((c) => c.id === integration) ?? connections[0];
  const [query, setQuery] = useState('');
  const [designs, setDesigns] = useState<CanvaDesign[] | null>(null);
  const [more, setMore] = useState<string | null>(null);
  const [picked, setPicked] = useState<CanvaDesign | null>(null);
  const [page, setPage] = useState('1');
  const [format, setFormat] = useState<Format>(formats[0]);
  const [busy, setBusy] = useState<'search' | 'keep' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function search(append = false) {
    setBusy('search');
    setError(null);
    try {
      const answer = await designApi.designs(integration, query.trim(), append ? more : null);
      setDesigns((d) => (append ? [...(d ?? []), ...answer.items] : answer.items));
      setMore(answer.continuation);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(null);
    }
  }

  // The newest designs straight away.
  useEffect(() => {
    if (connection.connected) void search();
  }, [integration]);

  async function keep() {
    if (!picked) return;
    setBusy('keep');
    setError(null);
    try {
      onPick(await designApi.keep({ integration_id: integration, source_key: picked.id, source_node: format === 'pdf' ? null : page, source_url: picked.edit_url, name: picked.title, format }));
    } catch (err) {
      setError(message(err));
      setBusy(null);
    }
  }

  if (!connection.connected) {
    return (
      <Alert>
        {t('Canva is not connected yet: an admin presses Connect to Canva on the Integrations page.')}{' '}
        <Link to="/admin/integrations" className="font-semibold underline">
          {t('Open Integrations')}
        </Link>
      </Alert>
    );
  }

  return (
    <>
      <div className="modal-scroll space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
          className="flex flex-wrap items-end gap-3"
        >
          <ConnectionSelect connections={connections} value={integration} onChange={setIntegration} />
          <div className="min-w-64 flex-1">
            <Input label={t('Search your designs')} autoFocus value={query} onChange={setQuery} placeholder={t('Title')} />
          </div>
          <Button size="sm" color="secondary" type="submit" iconLeading={SearchLg} isLoading={busy === 'search'} showTextWhileLoading>
            {t('Search')}
          </Button>
        </form>
        {error && <Alert>{error}</Alert>}
        {designs?.length === 0 && <p className="text-sm text-tertiary">{t('No designs found.')}</p>}
        {!!designs?.length && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {designs.map((d) => (
              <PickCard
                key={d.id}
                picked={picked?.id === d.id}
                image={d.thumbnail}
                title={d.title}
                detail={d.pages ? t('{count} pages', { count: d.pages }) : ''}
                onPick={() => {
                  setPicked(d);
                  setPage('1');
                }}
              />
            ))}
          </div>
        )}
        {more && (
          <Button size="sm" color="link-gray" isDisabled={busy !== null} onPress={() => void search(true)}>
            {t('Show more')}
          </Button>
        )}
        {picked && (
          <div className="grid gap-3 sm:grid-cols-2">
            <FormatSelect formats={formats} value={format} onChange={setFormat} />
            {format !== 'pdf' && (picked.pages ?? 1) > 1 && (
              <NativeSelect
                label={t('Page')}
                value={page}
                onChange={(e) => setPage(e.target.value)}
                options={Array.from({ length: picked.pages ?? 1 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))}
              />
            )}
          </div>
        )}
      </div>
      <PickFooter busy={busy === 'keep'} disabled={!picked || busy !== null} label={t('Use this design')} onClose={onClose} onKeep={() => void keep()} />
    </>
  );
}

/** Pictures kept before: pick one again, refresh it from its design, or remove it. */
function KeptPane({ formats, onPick, onClose }: { formats: Format[]; onPick: (p: DesignImport) => void; onClose: () => void }) {
  const [list, setList] = useState<DesignImport[] | null>(null);
  const [picked, setPicked] = useState<DesignImport | null>(null);
  const [removing, setRemoving] = useState<DesignImport | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    designApi.imports().then(setList, (err) => {
      setList([]);
      setError(message(err));
    });
  }, []);
  const usable = (list ?? []).filter((p) => (formats as string[]).includes(p.format === 'gif' || p.format === 'webp' ? 'png' : p.format));

  async function refresh(p: DesignImport) {
    setBusy(p.id);
    setError(null);
    try {
      const fresh = await designApi.refresh(p.id);
      setList((l) => (l ?? []).map((x) => (x.id === fresh.id ? fresh : x)));
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="modal-scroll space-y-3">
        {error && <Alert>{error}</Alert>}
        {list && usable.length === 0 && <p className="text-sm text-tertiary">{t('Nothing kept yet.')}</p>}
        <ul className="divide-y divide-secondary">
          {usable.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2">
              <button
                type="button"
                aria-pressed={picked?.id === p.id}
                onClick={() => setPicked(p)}
                className={cx('flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1.5 text-left outline-focus-ring focus-visible:outline-2', picked?.id === p.id ? 'bg-brand-primary' : 'hover:bg-primary_hover')}
              >
                <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-secondary ring-1 ring-secondary">
                  {p.format === 'pdf' ? <span className="text-xs font-semibold text-tertiary">PDF</span> : <img src={p.url} alt="" loading="lazy" className="size-full object-contain" />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-primary">{p.name}</span>
                  <span className={cx('block truncate text-xs', p.last_error ? 'text-error-primary' : 'text-tertiary')}>
                    {p.last_error ?? `${p.provider === 'figma' ? 'Figma' : 'Canva'} · ${p.synced_at ? new Date(p.synced_at).toLocaleString(formatLocale()) : ''}`}
                  </span>
                </span>
              </button>
              <IconAction icon={RefreshCw01} label={t('Refresh {name}', { name: p.name })} onPress={() => busy === null && void refresh(p)} />
              <IconAction icon={Trash01} danger label={t('Remove {name}', { name: p.name })} onPress={() => setRemoving(p)} />
            </li>
          ))}
        </ul>
      </div>
      <PickFooter busy={false} disabled={!picked} label={t('Use this picture')} onClose={onClose} onKeep={() => picked && onPick(picked)} />
      {removing && (
        <ConfirmDialog
          title={t('Remove {name}?', { name: removing.name })}
          message={t('The kept copy is deleted. Pages, drawings and documents showing it show nothing there.')}
          confirmLabel={t('Remove picture')}
          onConfirm={() =>
            designApi.remove(removing.id).then(() => {
              setList((l) => (l ?? []).filter((x) => x.id !== removing.id));
              if (picked?.id === removing.id) setPicked(null);
              setRemoving(null);
            })
          }
          onCancel={() => setRemoving(null)}
        />
      )}
    </>
  );
}

let connectionsOnce: Promise<DesignConnection[]> | null = null;

/** Whether Figma or Canva is connected (asked once per page load; not for people who can't build). */
export function useDesignConnected(): boolean {
  const { isBuilder } = useAuth();
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!isBuilder) return;
    connectionsOnce ??= designApi.connections().catch(() => []);
    let live = true;
    void connectionsOnce.then((list) => live && setConnected(list.length > 0));
    return () => {
      live = false;
    };
  }, [isBuilder]);
  return isBuilder && connected;
}

/** A small button that opens the picker, for next to a picture's address; hidden while neither tool is connected. */
export function DesignPickButton({ formats, onPick, label, className }: { formats?: Format[]; onPick: (picture: DesignImport) => void; label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  if (!useDesignConnected()) return null;
  return (
    <>
      <Button size="xs" color="link-gray" className={className} onPress={() => setOpen(true)}>
        {label ?? t('From Figma or Canva')}
      </Button>
      {open && (
        <DesignPickerModal
          formats={formats}
          onClose={() => setOpen(false)}
          onPick={(picture) => {
            setOpen(false);
            onPick(picture);
          }}
        />
      )}
    </>
  );
}
