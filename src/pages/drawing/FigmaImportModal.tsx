import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { SearchLg } from '@untitledui/icons';
import { ApiError } from '../../lib/api';
import { designApi, type DesignConnection, type FigmaFrame } from '../../lib/designApi';
import { asDrawing, newId, type Drawing, type Shape } from '../../lib/drawing';
import { Alert } from '../../components/ui';
import { Modal } from '../../components/Modal';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { NativeSelect } from '@/components/base/select/select-native';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';

/** Fresh ids all the way down, so a frame brought in twice doesn't clash. */
const reId = (shapes: Shape[]): Shape[] => shapes.map((s) => ({ ...s, id: newId(), ...(s.children ? { children: reId(s.children) } : {}) }));

/**
 * Brings a Figma frame into the drawing as shapes the editor edits (backend:
 * DesignImports::drawing): frames, groups, boxes, ellipses, lines and text, with vectors and
 * image fills as pictures. onImport gets the frame as a drawing.
 */
export function FigmaImportModal({ onImport, onClose }: { onImport: (drawing: Drawing) => void; onClose: () => void }) {
  const [connections, setConnections] = useState<DesignConnection[] | null>(null);
  const [integration, setIntegration] = useState<number | null>(null);
  const [link, setLink] = useState('');
  const [file, setFile] = useState<{ name: string; frames: FigmaFrame[] } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState<'open' | 'import' | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    designApi.connections().then(
      (list) => {
        const figma = list.filter((c) => c.provider === 'figma');
        setConnections(figma);
        setIntegration(figma[0]?.id ?? null);
      },
      () => setConnections([]),
    );
  }, []);
  const fail = (err: unknown) => setError(err instanceof ApiError ? err.message : t('That did not work.'));

  async function open(e: FormEvent) {
    e.preventDefault();
    if (!integration) return;
    setBusy('open');
    setError(null);
    try {
      const answer = await designApi.frames(integration, link.trim());
      setFile(answer);
      setPicked(answer.node_id ?? null);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  }

  async function bring() {
    if (!integration || !picked) return;
    setBusy('import');
    setError(null);
    try {
      const drawing = asDrawing((await designApi.drawing(integration, link.trim(), picked)).drawing);
      onImport({ ...drawing, shapes: reId(drawing.shapes) });
    } catch (err) {
      fail(err);
      setBusy(null);
    }
  }

  return (
    <Modal title={t('Import from Figma')} description={t('Frames, boxes and text become shapes you can edit; icons and photos come in as pictures.')} onClose={onClose} size="lg">
      <div className="modal-split space-y-4">
        <div className="modal-scroll space-y-4">
          {connections?.length === 0 && (
            <Alert>
              {t('Figma is not connected.')}{' '}
              <Link to="/admin/integrations" className="font-semibold underline">
                {t('Connect it under Integrations')}
              </Link>
            </Alert>
          )}
          {!!connections?.length && (
            <form onSubmit={open} className="flex flex-wrap items-end gap-3">
              {connections.length > 1 && (
                <NativeSelect label={t('Connection')} value={String(integration ?? '')} onChange={(e) => setIntegration(Number(e.target.value))} options={connections.map((c) => ({ value: String(c.id), label: c.name }))} />
              )}
              <div className="min-w-64 flex-1">
                <Input label={t('Figma file link')} autoFocus value={link} onChange={setLink} placeholder="https://www.figma.com/design/…" hint={t('In Figma: Share → Copy link, or right-click a frame → Copy link to selection.')} />
              </div>
              <Button size="sm" color="secondary" type="submit" iconLeading={SearchLg} isLoading={busy === 'open'} showTextWhileLoading isDisabled={!link.trim()}>
                {t('Open')}
              </Button>
            </form>
          )}
          {error && <Alert>{error}</Alert>}
          {file && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {file.frames.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={picked === f.id}
                  onClick={() => setPicked(f.id)}
                  className={cx(
                    'flex min-w-0 flex-col overflow-hidden rounded-lg text-left ring-1 outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2',
                    picked === f.id ? 'ring-2 ring-brand' : 'ring-secondary hover:bg-primary_hover',
                  )}
                >
                  <span className="flex aspect-[4/3] items-center justify-center overflow-hidden bg-secondary">
                    {f.thumbnail ? <img src={f.thumbnail} alt="" loading="lazy" className="size-full object-contain" /> : <span className="text-xs text-quaternary">{t('No preview')}</span>}
                  </span>
                  <span className="block truncate px-2.5 pt-2 text-sm font-medium text-primary">{f.name}</span>
                  <span className="block truncate px-2.5 pb-2 text-xs text-tertiary">
                    {f.width}×{f.height}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
          <Button size="xs" color="secondary" onPress={onClose}>
            {t('Cancel')}
          </Button>
          <Button size="xs" isDisabled={!picked || busy !== null} isLoading={busy === 'import'} showTextWhileLoading onPress={() => void bring()}>
            {t('Import frame')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
