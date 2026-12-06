import { useState, type FormEvent } from 'react';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { cx } from '@/utils/cx';
import { useAuth } from '../auth/AuthContext';
import { ApiError } from '../lib/api';
import { customerApi, type OpenedCustomer } from '../lib/customerApi';
import { clearRenderCache } from '../render/definitions';
import { Modal } from './Modal';
import { Alert } from './ui';
import { t } from '@/i18n';

export type CustomerMode = 'new' | 'join';

/**
 * Opens a customer for this login (one made, joined or picked): keeps it, forgets what the last
 * one's screens loaded, then calls [opened]. Errors come back as a field error (the form's one
 * field) or a message.
 */
export function useOpenCustomer(opened: () => void) {
  const { openCustomer } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | undefined>();

  async function open(key: string, load: () => Promise<OpenedCustomer>) {
    setError(null);
    setFieldError(undefined);
    setBusy(key);
    try {
      await openCustomer(await load());
      // Another customer's metas: nothing kept from the last one may show.
      clearRenderCache();
      opened();
    } catch (err) {
      if (err instanceof ApiError) {
        const first = err.errors && Object.values(err.errors)[0]?.[0];
        if (first) setFieldError(first);
        else setError(err.message);
      } else {
        setError(t('Something went wrong. Try again.'));
      }
      setBusy(null);
    }
  }

  return { busy, error, fieldError, open, clearFieldError: () => setFieldError(undefined) };
}

/**
 * Make a new customer (as its admin) or join one with an invite code: two tabs, one form each.
 * On the start page the buttons are full width; in a modal they sit in its footer with Cancel.
 */
export function CustomerForms({
  initialMode = 'new',
  opener,
  inModal = false,
  onCancel,
}: {
  initialMode?: CustomerMode;
  opener: ReturnType<typeof useOpenCustomer>;
  inModal?: boolean;
  onCancel?: () => void;
}) {
  const [mode, setMode] = useState<CustomerMode>(initialMode);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const { busy, fieldError, open, clearFieldError } = opener;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (mode === 'new') void open('new', () => customerApi.create(name.trim()));
    else void open('join', () => customerApi.join(code.trim()));
  }

  const submit = (
    <Button type="submit" size={inModal ? 'xs' : 'lg'} isLoading={busy === mode} showTextWhileLoading={inModal} isDisabled={!!busy && busy !== mode}>
      {mode === 'new' ? t('Make the customer') : t('Join')}
    </Button>
  );

  return (
    // In a modal only .modal-scroll scrolls, so the scrollbar stops above the buttons (index.css).
    <div className={cx('flex flex-col', inModal ? 'modal-split space-y-4' : 'gap-6')}>
      <div role="tablist" aria-label={t('Make or join a customer')} className={cx('grid grid-cols-2 gap-1 rounded-lg bg-secondary p-1', inModal && 'mx-4')}>
        {(['new', 'join'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => {
              setMode(m);
              clearFieldError();
            }}
            className={`rounded-md px-3 py-2 text-sm font-semibold outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2 ${mode === m ? 'bg-primary text-primary shadow-xs' : 'text-tertiary hover:text-secondary'}`}
          >
            {m === 'new' ? t('New customer') : t('Join with a code')}
          </button>
        ))}
      </div>

      <form onSubmit={onSubmit} className={cx('flex flex-col', inModal ? 'modal-split space-y-4' : 'gap-5')}>
        <div className={inModal ? 'modal-scroll' : undefined}>
        {mode === 'new' ? (
          <Input
            key="new"
            label={t('Company name')}
            isRequired
            hideRequiredIndicator
            autoComplete="organization"
            autoFocus={inModal}
            value={name}
            onChange={setName}
            isInvalid={!!fieldError}
            hint={fieldError ?? t('You become its admin. It starts empty: you make its apps, roles and invite codes.')}
          />
        ) : (
          <Input
            key="join"
            label={t('Invite code')}
            isRequired
            hideRequiredIndicator
            autoComplete="off"
            autoFocus={inModal}
            value={code}
            onChange={setCode}
            placeholder="ABCD-2345"
            isInvalid={!!fieldError}
            hint={fieldError ?? t('Ask an admin of the customer for one. It gives you the roles they picked.')}
          />
        )}
        </div>
        {inModal ? (
          <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
            <Button size="xs" color="secondary" isDisabled={!!busy} onPress={onCancel}>
              {t('Cancel')}
            </Button>
            {submit}
          </div>
        ) : (
          submit
        )}
      </form>
    </div>
  );
}

/**
 * "New or join a customer" over the page it was opened from (the account menu, the profile):
 * once made or joined, that customer opens and the app goes home.
 */
export function CustomerModal({ initialMode = 'new', onClose, onOpened }: { initialMode?: CustomerMode; onClose: () => void; onOpened: () => void }) {
  const opener = useOpenCustomer(onOpened);
  return (
    <Modal title={t('New or join a customer')} description={t('Each customer has its own apps, people and data.')} onClose={onClose} size="sm">
      <div className="space-y-4">
        {opener.error && <Alert>{opener.error}</Alert>}
        <CustomerForms initialMode={initialMode} opener={opener} inModal onCancel={onClose} />
      </div>
    </Modal>
  );
}
