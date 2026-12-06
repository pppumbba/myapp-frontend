import { useEffect, useState, type RefObject } from 'react';
import { t } from '@/i18n';
import { cx } from '@/utils/cx';

/**
 * The sections of a long dialog as tabs: each <fieldset> (components/form Section) directly in
 * `sections`, by its legend, and only the picked one shows (the dialog provides ShownSection with
 * `active`). Sections come and go with the form's values, so the list follows them; when the
 * picked one goes, the first is picked. A sidebar on larger screens, a row across the top on phones.
 */
export function SectionNav({
  sections,
  active,
  onPick,
}: {
  sections: RefObject<HTMLElement | null>;
  active: string;
  onPick: (title: string) => void;
}) {
  const [titles, setTitles] = useState<string[]>([]);

  useEffect(() => {
    const list = sections.current;
    if (!list) return;
    const read = () => {
      const next = Array.from(list.querySelectorAll<HTMLFieldSetElement>(':scope > fieldset')).map((f) => f.querySelector('legend')?.textContent?.trim() ?? '');
      setTitles((prev) => (prev.join('\n') === next.join('\n') ? prev : next));
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(list, { childList: true });
    return () => observer.disconnect();
  }, [sections]);

  useEffect(() => {
    if (titles.length && !titles.includes(active)) onPick(titles[0]);
  }, [titles, active, onPick]);

  if (titles.length < 2) return null;

  return (
    <nav aria-label={t('Sections')} className="-mx-1 overflow-x-auto px-1 sm:sticky sm:top-0 sm:mx-0 sm:self-start sm:overflow-visible sm:px-0" data-no-rubber-band>
      <ul className="flex gap-0.5 sm:flex-col">
        {titles.map((title) => (
          <li key={title} className="shrink-0">
            <button
              type="button"
              onClick={() => onPick(title)}
              aria-current={title === active ? 'true' : undefined}
              className={cx(
                'w-full truncate rounded-md px-2.5 py-1.5 text-left text-sm font-semibold whitespace-nowrap outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2',
                title === active ? 'bg-primary_hover text-secondary' : 'text-tertiary hover:bg-primary_hover/60 hover:text-tertiary_hover',
              )}
            >
              {title}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
