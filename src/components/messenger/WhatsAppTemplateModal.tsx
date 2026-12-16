import { useEffect, useMemo, useState } from 'react';
import { Send01 } from '@untitledui/icons';
import { ApiError } from '../../lib/api';
import { integrationsApi, renderTemplate, type WhatsAppTemplate } from '../../lib/integrationsApi';
import { chatApi } from '../../lib/chatApi';
import { Alert } from '../ui';
import { Modal } from '../Modal';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { NativeSelect } from '@/components/base/select/select-native';
import { t } from '@/i18n';

/**
 * Sends an approved WhatsApp template into a conversation whose 24 hours have passed: pick it,
 * fill its variables, see the message, send (backend: WhatsAppTemplatesController::send).
 */
export function WhatsAppTemplateModal({ chatId, integrationId, onClose, onSent }: { chatId: number; integrationId: number; onClose: () => void; onSent: () => void }) {
  const [templates, setTemplates] = useState<WhatsAppTemplate[] | null>(null);
  const [picked, setPicked] = useState('');
  const [values, setValues] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    integrationsApi.templates(integrationId).then(
      (list) => {
        setTemplates(list);
        if (list[0]) setPicked(`${list[0].name}|${list[0].language}`);
      },
      (err) => {
        setTemplates([]);
        setError(err instanceof ApiError ? err.message : t('The templates could not be read.'));
      },
    );
  }, [integrationId]);

  const template = useMemo(() => templates?.find((x) => `${x.name}|${x.language}` === picked) ?? null, [templates, picked]);
  const complete = !!template && template.variables.every((_, i) => (values[i] ?? '').trim() !== '');

  async function send() {
    if (!template) return;
    setBusy(true);
    setError(null);
    try {
      await chatApi.sendTemplate(chatId, template.name, template.language, template.variables.map((_, i) => values[i] ?? ''));
      onSent();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('The template could not be sent.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={t('Send a template')} description={t('After 24 hours WhatsApp only takes templates approved in WhatsApp Manager.')} onClose={onClose} size="sm">
      <div className="modal-split space-y-4">
        <div className="modal-scroll space-y-4">
          {error && <Alert>{error}</Alert>}
          {templates === null ? (
            <p className="text-sm text-tertiary">{t('Loading')}…</p>
          ) : templates.length === 0 ? (
            !error && <p className="text-sm text-tertiary">{t('There are no approved templates yet. Make one in WhatsApp Manager and wait for Meta to approve it.')}</p>
          ) : (
            <>
              <NativeSelect
                label={t('Template')}
                value={picked}
                onChange={(e) => {
                  setPicked(e.target.value);
                  setValues([]);
                }}
                options={templates.map((x) => ({ value: `${x.name}|${x.language}`, label: `${x.name} (${x.language})` }))}
              />
              {template?.variables.map((v, i) => (
                <Input key={`${picked}-${v}`} label={`{{${v}}}`} value={values[i] ?? ''} onChange={(value) => setValues((all) => Object.assign([...all], { [i]: value }))} />
              ))}
              {template && <p className="whitespace-pre-wrap rounded-lg bg-secondary px-3 py-2 text-sm text-secondary">{renderTemplate(template, values)}</p>}
            </>
          )}
        </div>
        <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
          <Button size="xs" color="secondary" onPress={onClose}>
            {t('Cancel')}
          </Button>
          <Button size="xs" iconLeading={Send01} isDisabled={!complete} isLoading={busy} onPress={send}>
            {t('Send')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
