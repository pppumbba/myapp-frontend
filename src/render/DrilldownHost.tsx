import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronRight } from '@untitledui/icons';
import { cx } from '@/utils/cx';
import { Drawer, Modal } from '../components/Modal';
import { Alert } from '../components/ui';
import { BlurWords, wordCount } from '../components/motion';
import { FormView } from './FormView';
import { GridView } from './GridView';
import { MetaView } from './MetaView';
import { ReportView } from './ReportView';
import { StatementView } from './StatementView';
import { WorkspaceView } from './WorkspaceView';
import { title, useMetaDef } from './definitions';
import { PageToolsRow } from './pageTools';
import { DrilldownContextProvider, useDrilldown, type DrillTarget } from './drilldown';
import { t } from '@/i18n';

/**
 * Lets everything inside open drilldowns. They open in one modal, a drawer from the right
 * (open_in "drawer") or full screen in place of the children (open_in "page"), as the first one
 * asks; drilling further from there stacks up in it, with a breadcrumb to step back. trail is
 * the page's own breadcrumb (an app's name and menu path): given one, the host draws it, and
 * full-screen drilldowns add to it. Inside another host it adds nothing, so there is only ever one.
 */
export function DrilldownHost({ children, trail, heading }: { children: ReactNode; trail?: string[]; /** Shown instead of the trail (the header menu style): the screen's name and description. */ heading?: { title: string; description?: string | null } }) {
  const parent = useDrilldown();
  const [stack, setStack] = useState<DrillTarget[]>([]);
  const open = useCallback((target: DrillTarget) => setStack((s) => [...s, target]), []);
  const onBack = (depth: number) => setStack((s) => s.slice(0, depth + 1));
  const onClose = () => setStack([]);
  const mode = stack[0]?.open ?? 'modal';
  const page = stack.length > 0 && mode === 'page';

  if (parent) return <>{children}</>;

  // A drilldown filling the page still needs the path back.
  const top =
    heading && !page ? (
      <div>
        <h1 className="text-lg font-semibold text-primary">
          <BlurWords text={heading.title} />
        </h1>
        {heading.description && (
          <p className="mt-0.5 text-sm text-tertiary">
            <BlurWords text={heading.description} delay={wordCount(heading.title)} />
          </p>
        )}
      </div>
    ) : trail || heading || page ? (
      <PagePath trail={trail ?? (heading ? [heading.title] : [t('Back')])} stack={page ? stack : []} onBack={onBack} onClose={onClose} />
    ) : null;
  // Kept while a drilldown fills the page, so coming back finds the screen as it was.
  const screen = <div className={page ? 'hidden' : 'contents'}>{children}</div>;

  return (
    <DrilldownContextProvider value={open}>
      {trail || heading ? (
        // The breadcrumb (or the heading), with the page's main grid's search and filters at its right.
        <PageToolsRow className="mb-5 min-h-9" hidden={page} start={top}>
          {screen}
        </PageToolsRow>
      ) : (
        <>
          {top && <div className="mb-5">{top}</div>}
          {screen}
        </>
      )}
      {page && <DrillTargetView key={stack.length} target={stack[stack.length - 1]} />}
      {stack.length > 0 && mode === 'drawer' && <DrillDrawer stack={stack} onBack={onBack} onClose={onClose} />}
      {stack.length > 0 && mode === 'modal' && <DrillModal stack={stack} onBack={onBack} onClose={onClose} />}
    </DrilldownContextProvider>
  );
}

/**
 * The page's breadcrumb: its own trail, then what was drilled into full screen. The trail's
 * last step leads back to the screen, and each drilldown but the last back to itself.
 */
function PagePath({ trail, stack, onBack, onClose }: { trail: string[]; stack: DrillTarget[]; onBack: (depth: number) => void; onClose: () => void }) {
  const ref = useRef<HTMLElement>(null);
  // A drilldown opened from far down a long grid starts at its top.
  useEffect(() => {
    if (stack.length) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [stack.length]);

  const steps = [
    ...trail.map((label, i) => ({ label, onPress: stack.length && i === trail.length - 1 ? onClose : undefined })),
    ...stack.map((item, i) => ({ label: item.label, onPress: i < stack.length - 1 ? () => onBack(i) : undefined })),
  ];
  return (
    // Phones leave out where-you-are (the tab bar shows it); once drilled in, it is the way back.
    <nav ref={ref} aria-label={t('Breadcrumb')} data-phone-hidden={!stack.length || undefined} className={cx('scroll-mt-4', !stack.length && 'max-lg:hidden')}>
      <ol className="flex flex-wrap items-center gap-1.5 text-sm">
        {steps.map((step, i) => (
          <li key={i} className="flex items-center gap-1.5">
            {i > 0 && <ChevronRight className="size-4 text-fg-quaternary" aria-hidden="true" />}
            {i === steps.length - 1 ? (
              <span aria-current="page" className="rounded-md bg-primary_hover px-2 py-0.5 font-semibold text-secondary">
                {step.label}
              </span>
            ) : step.onPress ? (
              <button type="button" onClick={step.onPress} className="rounded font-medium text-tertiary outline-focus-ring hover:text-tertiary_hover focus-visible:outline-2">
                {step.label}
              </button>
            ) : (
              <span className="font-medium text-tertiary">{step.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

interface DrillProps {
  stack: DrillTarget[];
  onBack: (depth: number) => void;
  onClose: () => void;
}

function DrillModal({ stack, onBack, onClose }: DrillProps) {
  const top = stack[stack.length - 1];
  const { def } = useMetaDef(top.metaId);
  const grid = def?.meta.type?.code === 'datagrid' || def?.meta.type?.code === 'statement';

  return (
    // A datagrid gets the whole width and fills the height: only its rows scroll.
    <Modal title={def ? title(def.meta) : ''} description={top.label} onClose={onClose} size={grid ? 'full' : 'xl'} skeleton={grid ? 'table' : 'form'}>
      <DrillPath stack={stack} onBack={onBack} className="-mt-3 mb-4" />
      {/* Keyed on the depth so stepping back starts the view fresh. */}
      <DrillTargetView key={stack.length} target={top} fill />
    </Modal>
  );
}

/** The same as the modal, in a drawer from the right (components/Modal Drawer). */
function DrillDrawer({ stack, onBack, onClose }: DrillProps) {
  const top = stack[stack.length - 1];
  const { def } = useMetaDef(top.metaId);
  const name = def ? title(def.meta) : t('Loading…');
  const grid = def?.meta.type?.code === 'datagrid' || def?.meta.type?.code === 'statement';
  return (
    <Drawer title={name} description={top.label} header={<DrillPath stack={stack} onBack={onBack} className="mt-3" />} onClose={onClose} skeleton={grid ? 'table' : 'form'}>
      <DrillTargetView key={stack.length} target={top} />
    </Drawer>
  );
}

/** The breadcrumb back through what was drilled into; nothing until there are two. */
function DrillPath({ stack, onBack, className }: { stack: DrillTarget[]; onBack: (depth: number) => void; className?: string }) {
  if (stack.length < 2) return null;
  return (
    <nav aria-label={t('Drilldown path')} className={className}>
      <ol className="flex flex-wrap items-center gap-1 text-sm">
        {stack.map((item, i) => (
          <li key={i} className="flex items-center gap-1">
            {i > 0 && <ChevronRight className="size-4 text-fg-quaternary" aria-hidden="true" />}
            {i === stack.length - 1 ? (
              <span aria-current="page" className="font-semibold text-secondary">
                {item.label}
              </span>
            ) : (
              <button type="button" onClick={() => onBack(i)} className="rounded font-medium text-tertiary outline-focus-ring hover:text-tertiary_hover focus-visible:outline-2">
                {item.label}
              </button>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The target meta, given the drilldown's values as filters, parameters or the record to open. */
function DrillTargetView({ target, fill = false }: { target: DrillTarget; /** A grid fills the height it's given (in the modal). */ fill?: boolean }) {
  const { def, error } = useMetaDef(target.metaId);
  if (error) return <Alert>{error}</Alert>;
  if (!def) return <div aria-busy="true" className="h-64 animate-pulse rounded-xl bg-secondary motion-reduce:animate-none" />;

  switch (def.meta.type?.code) {
    case 'datagrid':
      return <GridView def={def} fixed={target.params} fill={fill} />;
    case 'statement':
      return <StatementView def={def} fixed={target.params} />;
    case 'report':
      return <ReportView def={def} recordId={target.params.id ?? null} />;
    case 'form':
      return <FormView metaId={def.meta.id} recordId={target.params.id ?? null} defaults={target.params} embedded />;
    case 'workspace':
      return <WorkspaceView def={def} recordId={target.params.id ?? null} single />;
    default:
      return <MetaView metaId={def.meta.id} />;
  }
}
