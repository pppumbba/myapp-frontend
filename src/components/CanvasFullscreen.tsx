import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Maximize01, Minimize01 } from '@untitledui/icons';
import { Tooltip, TooltipTrigger } from '@/components/base/tooltip/tooltip';
import { t } from '@/i18n';

/**
 * A canvas (process flow, workflow) taken full screen: over the whole page, under dialogs
 * (z-40, modals are z-50), so a step or a status still opens its editor on top. Not the
 * browser's own full screen, which would hide those dialogs. Esc or the corner button leaves it.
 */
export function CanvasFullscreen({ full, onExit, title, actions, children }: { full: boolean; onExit: () => void; title: string; actions?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      // Esc in a dialog or a field closes or clears that, not the full screen.
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], input, textarea, select, [contenteditable="true"]') || document.querySelector('[role="dialog"]')) return;
      onExit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [full, onExit]);

  if (!full) return <>{children}</>;
  return createPortal(
    <div role="region" aria-label={title} className="fixed inset-0 z-40 flex flex-col gap-3 bg-primary p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-md font-semibold text-primary">{title}</h2>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>,
    document.body,
  );
}

/** The corner button over a canvas that takes it full screen and back. Sits in a relative box around the canvas, not in its scroll. */
export function CanvasFullscreenButton({ full, onToggle }: { full: boolean; onToggle: () => void }) {
  return (
    <Tooltip title={full ? t('Exit full screen (Esc)') : t('Full screen')} placement="left">
      <TooltipTrigger
        aria-label={full ? t('Exit full screen') : t('Full screen')}
        onPress={onToggle}
        className="absolute top-2 right-2 z-20 flex size-8 items-center justify-center rounded-md bg-primary text-fg-quaternary shadow-xs ring-1 ring-secondary outline-focus-ring transition duration-100 ease-linear hover:text-fg-quaternary_hover focus-visible:outline-2"
      >
        {full ? <Minimize01 className="size-4" /> : <Maximize01 className="size-4" />}
      </TooltipTrigger>
    </Tooltip>
  );
}
