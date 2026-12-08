import { useEffect, useState } from 'react';
import { ArrowRight } from '@untitledui/icons';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/base/buttons/button';
import { ApiError } from '../lib/api';
import { metaApi, type Meta, type MetaOption } from '../lib/metaApi';
import { Modal } from '../components/Modal';
import { Alert } from '../components/ui';
import { WorkflowDesigner } from './metas/WorkflowDesigner';
import { t } from '@/i18n';

/**
 * A workflow's canvas in a modal, opened from the Workflows list: the builder's designer, so its
 * statuses and moves are drawn and changed right here. Open workspace leads on to who may move
 * records into each status, and its grids.
 */
export function WorkflowCanvasModal({ id, name, onClose }: { id: number; name: string; onClose: () => void }) {
  const navigate = useNavigate();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [options, setOptions] = useState<MetaOption[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([metaApi.get(id), metaApi.options()]).then(
      ([m, o]) => {
        if (!live) return;
        setMeta(m);
        setOptions(o);
      },
      (err) => live && setError(err instanceof ApiError ? err.message : t('This workflow could not be loaded.')),
    );
    return () => {
      live = false;
    };
  }, [id]);

  return (
    <Modal title={name} onClose={onClose} size="full">
      <div className="modal-split space-y-4">
        <div className="modal-scroll">
          {error && <Alert>{error}</Alert>}
          {meta ? (
            <WorkflowDesigner meta={meta} options={options} fill />
          ) : (
            !error && <div className="h-[30rem] animate-pulse rounded-xl bg-secondary motion-reduce:animate-none" aria-busy="true" aria-label={t('Loading')} />
          )}
        </div>
        <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
          <Button size="xs" color="secondary" iconTrailing={ArrowRight} onPress={() => navigate(`/admin/workflows/${id}`)}>
            {t('Open workspace')}
          </Button>
          <Button size="xs" onPress={onClose}>
            {t('Done')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
