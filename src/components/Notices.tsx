import { useState, useSyncExternalStore } from 'react';
import { AlertCircle, CheckCircle, InfoCircle, LogOut01 } from '@untitledui/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import { Dialog, Modal as UModal, ModalOverlay } from '@/components/application/modals/modal';
import { Button } from '@/components/base/buttons/button';
import { CloseButton } from '@/components/base/buttons/close-button';
import { FeaturedIcon } from '@/components/foundations/featured-icon/featured-icon';
import { tokenStore } from '../lib/api';
import { closeError, dismissToast, notices, pauseToasts, resumeToasts, type Toast, type ToastKind } from '../lib/notices';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';

const KIND: Record<ToastKind, { icon: typeof CheckCircle; ink: string }> = {
  success: { icon: CheckCircle, ink: 'text-fg-success-primary' },
  info: { icon: InfoCircle, ink: 'text-fg-brand-primary' },
  error: { icon: AlertCircle, ink: 'text-fg-error-primary' },
};

const PEEK = 10; // how far each older toast shows above the one in front
const GAP = 8; // between toasts when spread out

/**
 * The toasts overlapped (newest in front, older ones peeking out behind, smaller); pointing at
 * them spreads them out and pauses their clocks.
 */
function ToastStack({ toasts }: { toasts: Toast[] }) {
  const [open, setOpen] = useState(false);
  const [heights, setHeights] = useState<Record<number, number>>({});
  const measure = (id: number) => (el: HTMLDivElement | null) => {
    const h = el?.offsetHeight;
    if (h && heights[id] !== h) setHeights((all) => ({ ...all, [id]: h }));
  };
  const front = toasts.at(-1);
  // Spread out: each toast sits above the newer ones.
  const above = (i: number) => toasts.slice(i + 1).reduce((sum, x) => sum + (heights[x.id] ?? 56) + GAP, 0);
  const height = !front ? 0 : open ? above(-1) - GAP : (heights[front.id] ?? 56) + PEEK * (toasts.length - 1);

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-20 z-[60] w-[min(24rem,calc(100vw-2rem))]"
      onPointerEnter={() => {
        setOpen(true);
        pauseToasts();
      }}
      onPointerLeave={() => {
        setOpen(false);
        resumeToasts();
      }}
    >
      <div className="relative transition-[height] duration-200 ease-out" style={{ height }}>
        {toasts.map((toast, i) => {
          const { icon: Icon, ink } = KIND[toast.kind];
          const depth = toasts.length - 1 - i;
          const transform = open ? `translateY(-${above(i)}px)` : `translateY(-${depth * PEEK}px) scale(${1 - depth * 0.05})`;
          return (
            <div
              key={toast.id}
              ref={measure(toast.id)}
              className="pointer-events-auto absolute inset-x-0 bottom-0 origin-bottom transition-transform duration-200 ease-out motion-reduce:transition-none"
              style={{ transform, zIndex: i + 1 }}
            >
              <div className="flex items-center gap-3 rounded-xl bg-primary py-3 pr-2 pl-4 shadow-lg dark:shadow-[0_8px_24px_-6px_rgb(255_255_255/0.09)] motion-safe:animate-[toast-in_160ms_ease-out]">
                <Icon className={cx('size-5 shrink-0', ink)} aria-hidden="true" />
                {/* Behind the front one only its edge shows: its words wait until spread out. */}
                <p className={cx('min-w-0 flex-1 text-sm font-semibold text-primary transition-opacity duration-200', depth > 0 && !open && 'opacity-0')}>
                  {toast.message}
                  {toast.count > 1 && <span className="ml-1.5 font-normal text-tertiary">×{toast.count}</span>}
                </p>
                <CloseButton size="sm" slot={null} label={t('Dismiss')} onPress={() => dismissToast(toast.id)} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The toasts (bottom right) and the error dialog for the whole app. Website pages draw their own
 * messages in the site's look, so nothing shows over them.
 */
export function Notices() {
  const { toasts, error } = useSyncExternalStore(notices.subscribe, notices.get);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  if (/^\/site(-preview)?\//.test(pathname)) return null;

  const signIn = () => {
    closeError();
    tokenStore.clear();
    navigate('/login');
  };

  return (
    <>
      <ToastStack toasts={toasts} />

      {error && (
        <ModalOverlay isOpen isDismissable={!error.session} onOpenChange={(open) => !open && closeError()}>
          <UModal className="sm:max-w-100">
            <Dialog aria-label={t(error.title)} role="alertdialog">
              <div className="w-full p-4 sm:p-6">
                <FeaturedIcon icon={error.session ? LogOut01 : AlertCircle} color={error.session ? 'gray' : 'error'} theme="light" size="lg" />
                <h2 className="mt-4 text-lg font-semibold text-primary">{t(error.title)}</h2>
                <p className="mt-1 text-sm whitespace-pre-line text-tertiary">{error.message}</p>
                {error.count > 1 && <p className="mt-2 text-xs text-quaternary">{t('This happened {n} times.', { n: error.count })}</p>}
                <div className="mt-8 flex justify-end gap-3">
                  {error.session ? (
                    <Button size="lg" color="primary" className="w-full" onPress={signIn}>
                      {t('Sign in again')}
                    </Button>
                  ) : (
                    <Button size="lg" color="secondary" className="w-full" onPress={closeError} autoFocus>
                      {t('Close')}
                    </Button>
                  )}
                </div>
              </div>
            </Dialog>
          </UModal>
        </ModalOverlay>
      )}
    </>
  );
}
