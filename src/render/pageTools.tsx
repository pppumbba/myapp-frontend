import { createContext, useContext, useState, type ReactNode } from 'react';
import { cx } from '@/utils/cx';

/**
 * A place at the right of the page's breadcrumb (or heading): the page's main grid puts its search
 * and Filters button there, level with the breadcrumb, instead of in its own toolbar.
 */
const PageToolsContext = createContext<HTMLElement | null>(null);

export const usePageTools = () => useContext(PageToolsContext);

/** The breadcrumb (or heading) with the tools' place at its right; the children can use it. */
export function PageToolsRow({ start, hidden, className, children }: { start?: ReactNode; /** A drilldown fills the page: the main grid's tools hide with it. */ hidden?: boolean; className?: string; children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  return (
    <PageToolsContext.Provider value={host}>
      <div className={cx('page-tools-row flex flex-wrap items-center justify-between gap-x-4 gap-y-2', className)}>
        {start ?? <span />}
        <div ref={setHost} className={cx('flex min-w-0 flex-wrap items-center gap-2 empty:hidden', hidden && 'hidden')} />
      </div>
      {children}
    </PageToolsContext.Provider>
  );
}
