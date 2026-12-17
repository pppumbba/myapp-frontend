import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Trash01 } from '@untitledui/icons';
import { Dialog, Modal as UModal, ModalOverlay } from '@/components/application/modals/modal';
import { Dialog as AriaDialog, Heading, Modal as AriaModal, ModalOverlay as AriaOverlay } from 'react-aria-components';
import { Button } from '@/components/base/buttons/button';
import { CloseButton } from '@/components/base/buttons/close-button';
import { FeaturedIcon } from '@/components/foundations/featured-icon/featured-icon';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';

type Edge = 'e' | 's' | 'se';

/** Smallest size a resized modal can shrink to, and how much of it must stay on screen when dragged. */
const MIN_W = 320;
const MIN_H = 200;
const KEEP_VISIBLE = 80;
/** Longest the skeleton stands in before the content shows anyway (its own placeholders, then). */
const MAX_WAIT = 8000;

/** Placeholders a modal waits for: loading (aria-busy) and not already drawn like their content (data-skeleton). */
const WAITING = '[aria-busy="true"]:not([data-skeleton])';

/**
 * Whether a modal's body has loaded: nothing in it is a loading placeholder (aria-busy) any more,
 * except skeletons shaped like their content (data-skeleton: components/Skeletons, a form's
 * fields, a grid's rows), which show as they are instead of the modal's generic bones.
 * Once loaded it stays so, so a later refetch in a grid never brings the skeleton back. Until
 * then ModalLoading shows bones over the content; one that had to wait fades its content in.
 */
export function useModalLoaded(body: HTMLElement | null) {
  const [loaded, setLoaded] = useState(false);
  // It was still loading when first drawn, so it had to wait (and now appears late).
  const [waited, setWaited] = useState(false);
  useLayoutEffect(() => {
    if (!body || loaded) return;
    const check = () => !body.querySelector(WAITING) && setLoaded(true);
    if (body.querySelector(WAITING)) setWaited(true);
    check();
    const observer = new MutationObserver(check);
    observer.observe(body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-busy'] });
    const timer = setTimeout(() => setLoaded(true), MAX_WAIT);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [body, loaded]);
  return { loaded, waited };
}

export type SkeletonShape = 'form' | 'table';

const bone = 'bone rounded bg-tertiary';

/** Bones standing in for a modal's content while it loads: a form's fields, or a table's rows. */
export function ModalSkeleton({ shape = 'form' }: { shape?: SkeletonShape }) {
  // Not aria-busy: useModalLoaded waits for those to go, and this one leaves only when it says so.
  return (
    <div role="status" aria-label={t('Loading')} className="motion-safe:[&_.bone]:animate-pulse">
      {shape === 'table' ? (
        <div className="space-y-3">
          <div className="flex gap-2">
            <div className={cx(bone, 'h-9 w-56 rounded-lg')} />
            <div className="flex-1" />
            <div className={cx(bone, 'h-9 w-20 rounded-lg')} />
          </div>
          <div className="overflow-hidden rounded-xl ring-1 ring-secondary">
            <div className="flex gap-4 border-b border-secondary bg-secondary/50 px-4 py-3">
              {[18, 28, 16, 22].map((w, i) => (
                <div key={i} className={cx(bone, 'h-3 bg-quaternary')} style={{ width: `${w}%` }} />
              ))}
            </div>
            {Array.from({ length: 7 }, (_, row) => (
              <div key={row} className="flex gap-4 border-b border-secondary px-4 py-3.5 last:border-b-0">
                {[18, 28, 16, 22].map((w, i) => (
                  <div key={i} className={cx(bone, 'h-3.5')} style={{ width: `${w - ((row * 3 + i * 5) % 8)}%` }} />
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
          {[38, 52, 30, 45, 34, 48].map((w, i) => (
            <div key={i}>
              <div className={cx(bone, 'mb-2 h-3 bg-quaternary')} style={{ width: `${w}%` }} />
              <div className={cx(bone, 'h-10 rounded-lg')} />
            </div>
          ))}
          <div className="sm:col-span-2">
            <div className={cx(bone, 'mb-2 h-3 w-1/4 bg-quaternary')} />
            <div className={cx(bone, 'h-20 rounded-lg')} />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * A modal body's content with the skeleton over it until it has loaded. The content is drawn
 * (unseen) underneath all along, so it loads and measures itself as usual, then fades in.
 */
export function ModalLoading({ loaded, waited, shape, className, children }: { loaded: boolean; waited: boolean; shape?: SkeletonShape; className?: string; children: ReactNode }) {
  return (
    <div className={cx('modal-loading relative', !loaded && 'min-h-80', className)}>
      <div className={cx('modal-content', !loaded ? 'pointer-events-none opacity-0' : waited && 'modal-content-in')} aria-hidden={!loaded || undefined}>
        {children}
      </div>
      {!loaded && (
        <div className="absolute inset-0 overflow-hidden">
          <ModalSkeleton shape={shape} />
        </div>
      )}
    </div>
  );
}

/**
 * Keeps the body's scrollbar above a sticky footer (.modal-footer): its height goes in
 * --modal-footer-h, which index.css takes off the bottom of the scrollbar track. A footer inside
 * a .modal-split form is left out: that form already scrolls only its fields.
 */
function useFooterClearance(body: HTMLElement | null) {
  useLayoutEffect(() => {
    if (!body) return;
    let footer: Element | null = null;
    const size = new ResizeObserver(() => body.style.setProperty('--modal-footer-h', `${footer ? Math.ceil(footer.getBoundingClientRect().height) : 0}px`));
    const find = () => {
      const next = body.querySelector('.modal-footer:not(.modal-split .modal-footer)');
      if (next === footer) return;
      if (footer) size.unobserve(footer);
      footer = next;
      if (footer) size.observe(footer);
      else body.style.removeProperty('--modal-footer-h');
    };
    find();
    // Footers can come later, once the content has loaded.
    const added = new MutationObserver(find);
    added.observe(body, { subtree: true, childList: true });
    return () => {
      added.disconnect();
      size.disconnect();
    };
  }, [body]);
}

/**
 * Untitled UI modal. React Aria handles Escape, clicking outside, focus trapping and
 * stopping the page behind from scrolling.
 *
 * Drag it by the header, resize it from the right/bottom edges or the corner. The header stays
 * fixed and only the body scrolls; a footer marked `modal-footer` sticks to the bottom.
 * With `fill`, phones get it at full height from the top, so its edges stay put as the content
 * changes and the on-screen keyboard covers none of it.
 * It opens at once; while its content is still loading, skeleton bones stand in for it (form
 * fields, or a table's rows with skeleton "table"), and an empty title shows as a bone too.
 */
export function Modal({
  title,
  description,
  icon,
  onClose,
  children,
  size = 'md',
  fill = false,
  skeleton,
}: {
  title: string;
  description?: string;
  /** Shown before the title, e.g. a meta type's TypeIcon. */
  icon?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  /** full: as wide as the window allows (a datagrid). */
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  fill?: boolean;
  /** What the bones look like while the content loads. */
  skeleton?: SkeletonShape;
}) {
  const width = { sm: 'sm:max-w-100', md: 'sm:max-w-2xl', lg: 'sm:max-w-3xl', xl: 'sm:max-w-5xl', full: 'sm:max-w-none' }[size];
  const boxRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [active, setActive] = useState(false);
  const [body, setBody] = useState<HTMLDivElement | null>(null);
  // Loaded at once (nothing to fetch), there is no skeleton at all.
  const { loaded, waited } = useModalLoaded(body);
  useFooterClearance(body);

  /** Tracks one pointer gesture on the window until it is released. */
  const track = (e: ReactPointerEvent, onMove: (dx: number, dy: number) => void) => {
    e.preventDefault();
    const sx = e.clientX;
    const sy = e.clientY;
    setActive(true);
    const move = (ev: PointerEvent) => onMove(ev.clientX - sx, ev.clientY - sy);
    const up = () => {
      setActive(false);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const startDrag = (e: ReactPointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button, a, input')) return;
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return;
    const start = offset;
    track(e, (dx, dy) => {
      // Keep the header reachable: never let it leave the top, and keep a strip on screen elsewhere.
      const x = Math.min(Math.max(dx, KEEP_VISIBLE - rect.right), window.innerWidth - KEEP_VISIBLE - rect.left);
      const y = Math.min(Math.max(dy, -rect.top), window.innerHeight - KEEP_VISIBLE - rect.top);
      setOffset({ x: start.x + x, y: start.y + y });
    });
  };

  const startResize = (edge: Edge) => (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return;
    const start = offset;
    track(e, (dx, dy) => {
      const w = edge === 's' ? rect.width : Math.min(Math.max(rect.width + dx, MIN_W), window.innerWidth - 16);
      const h = edge === 'e' ? rect.height : Math.min(Math.max(rect.height + dy, MIN_H), window.innerHeight - 16);
      setBox({ w, h });
      // The overlay centres the modal, so shift by half the growth to keep the top-left edge still.
      setOffset({ x: start.x + (w - rect.width) / 2, y: start.y + (h - rect.height) / 2 });
    });
  };

  return (
    <ModalOverlay isOpen isDismissable onOpenChange={(open) => !open && onClose()} className={cx(fill && 'max-sm:items-start')}>
      <UModal
        ref={boxRef}
        // Full size is full height too: its top stays put, so a grid filling it measures once.
        className={cx('relative flex flex-col max-sm:overflow-hidden', width, fill && 'max-sm:h-full', size === 'full' && 'sm:h-full', active && 'select-none')}
        style={{
          translate: `${offset.x}px ${offset.y}px`,
          ...(box && { width: box.w, height: box.h, maxWidth: 'none' }),
        }}
      >
        {/* Rounded like the box, so what scrolls inside is clipped at its corners. */}
        <Dialog aria-label={title || t('Loading')} className="flex h-full flex-col overflow-hidden rounded-[inherit]">
          <div
            onPointerDown={startDrag}
            className="relative shrink-0 cursor-move touch-none border-b border-secondary px-4 py-3 sm:px-6"
          >
            <CloseButton onPress={onClose} slot={null} className="absolute top-1/2 right-3 -translate-y-1/2" />
            <div className="flex items-center gap-3 pr-10">
              {icon}
              <div className="min-w-0">
                {title ? (
                  <h2 className="text-lg font-semibold text-primary">{title}</h2>
                ) : (
                  <div className="bone my-1 h-5 w-48 rounded bg-quaternary motion-safe:animate-pulse" role="presentation" />
                )}
                {description && <p className="mt-1 text-sm text-tertiary">{description}</p>}
              </div>
            </div>
          </div>
          <div ref={setBody} className="modal-body min-h-0 flex-1 overflow-y-auto">
            <div className="p-4 sm:p-6">
              <ModalLoading loaded={loaded} waited={waited} shape={skeleton}>
                {children}
              </ModalLoading>
            </div>
          </div>
        </Dialog>

        <div onPointerDown={startResize('e')} className="absolute top-3 -right-1 bottom-3 w-2 cursor-ew-resize max-sm:hidden" />
        <div onPointerDown={startResize('s')} className="absolute -bottom-1 left-3 right-3 h-2 cursor-ns-resize max-sm:hidden" />
        <div
          onPointerDown={startResize('se')}
          className="absolute right-0 bottom-0 size-4 cursor-nwse-resize max-sm:hidden"
          aria-hidden
        >
          <svg viewBox="0 0 16 16" className="size-full text-fg-quaternary">
            <path d="M14 6 6 14M14 10l-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </div>
      </UModal>
    </ModalOverlay>
  );
}

/** Asks before something that can't be undone. */
/** How long a drawer takes to slide in, and the same to slide out. */
export const DRAWER_MS = 300;

/**
 * A panel sliding in from the right, as tall as the window; it slides back out the same way
 * before onClose. Like Modal: opens at once with skeleton bones, a .modal-footer sticks to the
 * bottom. children may be a function given close, so the content's own Cancel slides it out too.
 * header: more under the title (a drilldown's path).
 */
export function Drawer({
  title,
  description,
  header,
  onClose,
  skeleton,
  children,
}: {
  title: string;
  description?: string | null;
  header?: ReactNode;
  onClose: () => void;
  skeleton?: SkeletonShape;
  children: ReactNode | ((close: () => void) => ReactNode);
}) {
  const [isOpen, setOpen] = useState(true);
  const [body, setBody] = useState<HTMLDivElement | null>(null);
  const { loaded, waited } = useModalLoaded(body);
  useFooterClearance(body);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (isOpen) return;
    const timer = setTimeout(() => closeRef.current(), DRAWER_MS);
    return () => clearTimeout(timer);
  }, [isOpen]);
  const close = () => setOpen(false);

  return (
    <AriaOverlay
      isOpen={isOpen}
      isDismissable
      onOpenChange={(open) => !open && close()}
      className={({ isEntering, isExiting }) =>
        cx(
          'fixed inset-0 z-50 flex justify-end bg-overlay/70 outline-hidden backdrop-blur-[6px]',
          isEntering && 'duration-300 ease-out animate-in fade-in',
          isExiting && 'duration-300 ease-out animate-out fade-out',
        )
      }
    >
      <AriaModal
        className={({ isEntering, isExiting }) =>
          cx(
            'h-dvh w-full max-w-4xl bg-primary shadow-xl outline-hidden',
            isEntering && 'duration-300 ease-out animate-in slide-in-from-right',
            isExiting && 'duration-300 ease-out animate-out slide-out-to-right',
          )
        }
      >
        <AriaDialog aria-label={title || t('Loading')} className="flex h-full flex-col outline-hidden">
          <header className="relative shrink-0 border-b border-secondary px-4 py-3 pr-14 sm:px-6">
            {title ? (
              <Heading slot="title" className="text-lg font-semibold text-primary">
                {title}
              </Heading>
            ) : (
              // A title still to come (as in Modal): a bone where it will be.
              <div className="bone my-1 h-5 w-48 rounded bg-quaternary motion-safe:animate-pulse" role="presentation" />
            )}
            {description && <p className="mt-0.5 text-sm text-tertiary">{description}</p>}
            {header}
            <CloseButton onPress={close} slot={null} className="absolute top-2.5 right-3" />
          </header>
          <div ref={setBody} className="modal-body min-h-0 flex-1 overflow-y-auto">
            <div className="p-4 sm:p-6">
              <ModalLoading loaded={loaded} waited={waited} shape={skeleton}>
                {typeof children === 'function' ? children(close) : children}
              </ModalLoading>
            </div>
          </div>
        </AriaDialog>
      </AriaModal>
    </AriaOverlay>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ModalOverlay isOpen isDismissable onOpenChange={(open) => !open && onCancel()}>
      <UModal className="sm:max-w-100">
        <Dialog aria-label={title}>
          <div className="w-full p-4 sm:p-6">
            <FeaturedIcon icon={Trash01} color="error" theme="light" size="lg" />
            <h2 className="mt-4 text-lg font-semibold text-primary">{title}</h2>
            <p className="mt-1 text-sm text-tertiary">{message}</p>
            <div className="mt-6 flex justify-end gap-2">
              <Button size="xs" color="secondary" onPress={onCancel}>
                {t('Keep it')}
              </Button>
              <Button size="xs" color="primary-destructive" isLoading={busy} showTextWhileLoading onPress={onConfirm}>
                {busy ? t('Deleting…') : confirmLabel}
              </Button>
            </div>
          </div>
        </Dialog>
      </UModal>
    </ModalOverlay>
  );
}
