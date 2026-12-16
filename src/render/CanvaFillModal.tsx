import { useEffect, useRef, useState } from 'react';
import { LinkExternal01 } from '@untitledui/icons';
import { ApiError } from '../lib/api';
import { designApi } from '../lib/designApi';
import { fileSize, type FileInfo } from '../lib/contentApi';
import { Alert } from '../components/ui';
import { Modal } from '../components/Modal';
import { Button } from '@/components/base/buttons/button';
import { viewFiles } from './FileViewer';
import { t } from '@/i18n';

/**
 * Fills the form's Canva brand template with this saved record (json_config.canva; backend:
 * DesignImports::fill) as soon as it opens, then shows the file it kept and a link to the new
 * design in Canva. onMade gets the file, so the form's file field shows it without a reload.
 */
export function CanvaFillModal({ metaId, recordId, fieldLabel, onMade, onClose }: { metaId: number; recordId: string; fieldLabel: string; onMade: (file: FileInfo) => void; onClose: () => void }) {
  const [result, setResult] = useState<{ content: FileInfo; design_url: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Once per attempt, also under StrictMode's double effects.
  const started = useRef(-1);
  useEffect(() => {
    if (started.current === attempt) return;
    started.current = attempt;
    setError(null);
    designApi.fill(metaId, recordId).then(
      (answer) => {
        setResult(answer);
        onMade(answer.content);
      },
      (err) => setError(err instanceof ApiError ? err.message : t('That did not work.')),
    );
  }, [attempt, metaId, recordId, onMade]);

  return (
    <Modal title={t('Make in Canva')} description={t('Fills the template with this record, then keeps the file in {field}.', { field: fieldLabel })} onClose={onClose} size="sm">
      <div className="modal-split space-y-4">
        <div className="modal-scroll space-y-4">
          {!result && !error && (
            <div role="status" className="flex items-center gap-3 rounded-xl bg-secondary p-4 text-sm text-secondary">
              <span className="size-4 animate-spin rounded-full border-2 border-brand border-t-transparent motion-reduce:animate-none" aria-hidden />
              {t('Canva is making the design… this can take half a minute.')}
            </div>
          )}
          {error && <Alert>{error}</Alert>}
          {result && (
            <div role="status" className="space-y-2 rounded-xl bg-success-primary p-4 text-sm text-success-primary">
              <p className="font-medium">{t('Made and kept in {field}.', { field: fieldLabel })}</p>
              <button type="button" className="block max-w-full truncate text-left font-medium underline" onClick={() => viewFiles([result.content], 0)}>
                {result.content.file_name} ({fileSize(result.content.file_size)})
              </button>
            </div>
          )}
        </div>
        <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
          {result?.design_url && (
            <Button size="xs" color="secondary" iconLeading={LinkExternal01} href={result.design_url} target="_blank" rel="noreferrer" className="mr-auto">
              {t('Open in Canva')}
            </Button>
          )}
          {error && (
            <Button size="xs" color="secondary" onPress={() => setAttempt((n) => n + 1)}>
              {t('Try again')}
            </Button>
          )}
          <Button size="xs" onPress={onClose}>
            {t('Close')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
