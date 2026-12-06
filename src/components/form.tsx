import { createContext, useContext, type ReactNode } from 'react';

/**
 * The title of the one Section to show, for a dialog that shows its sections one at a time
 * (pages/metas/SectionNav). Without a provider every Section shows.
 */
export const ShownSection = createContext<string | null>(null);

/** A group of related fields with a short heading; hideTitle keeps it for screen readers only (a form's one group). */
export function Section({ title, hideTitle = false, children }: { title: string; hideTitle?: boolean; children: ReactNode }) {
  const shown = useContext(ShownSection);
  // Hidden rather than left out, so its fields keep their state and the sections list still finds it.
  return (
    <fieldset className="space-y-4" hidden={shown !== null && shown !== title}>
      <legend className={hideTitle ? 'sr-only' : 'mb-3 text-sm font-semibold text-primary'}>{title}</legend>
      {children}
    </fieldset>
  );
}
