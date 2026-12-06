import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { sideNavItemClass } from './sideNav';
import { t } from '@/i18n';

/**
 * One entry in the side list. `label` is shown as given (already translated); `group` is a
 * translation key, and its name shows where the group starts (wide screens only). `danger`
 * sets the entry apart at the bottom in red (Delete).
 */
export type SideSection = { id: string; label: string; node: ReactNode; group?: string; danger?: boolean };

/**
 * The sections down the side (a sideways row on a phone) and the picked one beside them: a meta's
 * page, the profile. The pick is in the address (?section=), so reloading or going back keeps it;
 * the default one leaves the address clean. A section stays mounted once opened, only hidden, so
 * edits not yet saved survive a look at another one.
 */
export function SideSections({
  sections,
  defaultId,
  label,
  stickyTop = 'lg:top-6',
}: {
  sections: SideSection[];
  defaultId?: string;
  label: string;
  /** Where the side list sticks while the page scrolls; lower it under a sticky top bar. */
  stickyTop?: string;
}) {
  const [params, setParams] = useSearchParams();
  const first = sections.find((s) => s.id === defaultId) ?? sections[0];
  const current = sections.find((s) => s.id === params.get('section')) ?? first;
  const [opened, setOpened] = useState<string[]>([]);
  if (current && !opened.includes(current.id)) setOpened([...opened, current.id]);

  if (!current) return null;
  if (sections.length === 1) return <div>{current.node}</div>;

  const pick = (id: string) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (id === first.id) next.delete('section');
        else next.set('section', id);
        return next;
      },
      { replace: true },
    );

  return (
    <div className="lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-6">
      <nav aria-label={label} className={`mb-6 lg:sticky ${stickyTop} lg:mb-0 lg:self-start`}>
        <ul className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:pb-0">
          {sections.map((s, i) => (
            <li key={s.id} className={s.danger ? 'shrink-0 lg:mt-4 lg:border-t lg:border-secondary lg:pt-4' : 'shrink-0'}>
              {/* Where a group starts, its name, then a line (wide screens only; a phone gets one sideways row). */}
              {s.group && (i === 0 || s.group !== sections[i - 1].group) ? (
                <p className="mt-4 mb-1.5 hidden items-center gap-2 px-2.5 text-[11px] font-semibold tracking-wider text-quaternary uppercase lg:flex">
                  {t(s.group)}
                  <span aria-hidden="true" className="h-px flex-1 bg-border-secondary" />
                </p>
              ) : null}
              <button type="button" className={`${sideNavItemClass(s.id === current.id)} whitespace-nowrap`} aria-current={s.id === current.id ? 'true' : undefined} onClick={() => pick(s.id)}>
                {s.danger ? <span className="text-error-primary">{s.label}</span> : s.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0">
        {sections
          .filter((s) => opened.includes(s.id) || s.id === current.id)
          .map((s) => (
            <div key={s.id} hidden={s.id !== current.id}>
              {s.node}
            </div>
          ))}
      </div>
    </div>
  );
}
