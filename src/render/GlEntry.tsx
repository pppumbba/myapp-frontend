import { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw01 } from '@untitledui/icons';
import { Button } from '@/components/base/buttons/button';
import { BadgeWithDot } from '@/components/base/badges/badges';
import { glApi } from '../lib/glApi';
import { ApiError } from '../lib/api';
import { DetailSection, newLines, type Line } from './DetailLines';
import { formatNumber } from './Cell';
import { FORM_ROW } from './fieldWidth';
import type { DetailNode } from './definitions';
import { t } from '@/i18n';

/** Each sub number's debit and credit totals, in cents so they compare exactly. */
function balanceOf(lines: Line[]): { sub: string; debit: number; credit: number }[] {
  const subs = new Map<string, { debit: number; credit: number }>();
  for (const l of lines) {
    const sub = String(l.sub_number || 1);
    const cur = subs.get(sub) ?? { debit: 0, credit: 0 };
    cur.debit += Math.round(Number(l.debit_amount || 0) * 100);
    cur.credit += Math.round(Number(l.credit_amount || 0) * 100);
    subs.set(sub, cur);
  }
  return [...subs.entries()].sort(([a], [b]) => Number(a) - Number(b)).map(([sub, v]) => ({ sub, ...v }));
}

/** Under journal lines: debit and credit per sub number, and whether each balances. */
export function GlBalance({ lines }: { lines: Line[] }) {
  const subs = balanceOf(lines).filter((s) => s.debit || s.credit);
  if (!subs.length) return null;
  const many = subs.length > 1;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-lg bg-secondary px-3 py-2 text-sm" aria-live="polite">
      {subs.map((s) => {
        const diff = s.debit - s.credit;
        return (
          <div key={s.sub} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {many && <span className="font-medium text-secondary">{t('Sub {n}', { n: s.sub })}</span>}
            <span className="text-tertiary">
              {t('Debit')} <span className="font-medium text-primary tabular-nums">{formatNumber(s.debit / 100)}</span>
            </span>
            <span className="text-tertiary">
              {t('Credit')} <span className="font-medium text-primary tabular-nums">{formatNumber(s.credit / 100)}</span>
            </span>
            {diff === 0 ? (
              <BadgeWithDot type="pill-color" size="sm" color="success">
                {t('Balanced')}
              </BadgeWithDot>
            ) : (
              <BadgeWithDot type="pill-color" size="sm" color="error">
                {t('Difference {amount}', { amount: formatNumber(Math.abs(diff) / 100) })}
              </BadgeWithDot>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** What the get meta reads as :params: the plain values, and each detail's lines (sent as JSON). */
const scalars = (values: Record<string, unknown>) => Object.fromEntries(Object.entries(values).filter(([, v]) => v == null || typeof v !== 'object' || Array.isArray(v)));

/**
 * A form's gl field: the record's journal entry as the journal's lines, with each sub number's
 * balance. On a new record its get meta fills the lines from the form's values as they change,
 * until the lines are changed by hand; Recalculate fills them again at any time.
 */
export function GlEntrySection({
  node,
  lines,
  errors,
  values,
  isNew,
  onChange,
}: {
  node: DetailNode & { gl: NonNullable<DetailNode['gl']> };
  lines: Line[];
  errors: Record<string, string[]>;
  values: Record<string, unknown>;
  isNew: boolean;
  onChange: (lines: Line[]) => void;
}) {
  const { formId, paramId } = node.gl;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Changed by hand: the get meta no longer refills them on its own.
  const byHand = useRef(!isNew);
  const asked = useRef(0);
  const sent = useMemo(() => JSON.stringify(scalars(values)), [values]);

  const generate = async (force: boolean) => {
    const ask = ++asked.current;
    setBusy(true);
    try {
      const { lines: rows } = await glApi.lines(formId, paramId, JSON.parse(sent));
      if (ask !== asked.current || (!force && byHand.current)) return;
      setProblem(null);
      byHand.current = false;
      onChange(newLines(node, rows));
    } catch (err) {
      if (ask === asked.current) setProblem(err instanceof ApiError ? err.message : t('The journal lines could not be worked out.'));
    } finally {
      if (ask === asked.current) setBusy(false);
    }
  };

  // A new record: the lines follow the form's values while nobody has changed them by hand.
  useEffect(() => {
    if (byHand.current) return;
    const timer = window.setTimeout(() => void generate(false), 500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- generate reads the latest values through sent
  }, [sent]);

  return (
    <div className={FORM_ROW}>
      <DetailSection
        node={node}
        lines={lines}
        errors={errors}
        onChange={(next) => {
          byHand.current = true;
          onChange(next);
        }}
      />
      <div className="mt-2 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <GlBalance lines={lines} />
          {problem && (
            <p className="mt-1.5 text-sm text-error-primary" role="alert">
              {problem}
            </p>
          )}
        </div>
        <Button size="sm" color="secondary" iconLeading={RefreshCw01} isLoading={busy} showTextWhileLoading onPress={() => void generate(true)}>
          {t('Recalculate')}
        </Button>
      </div>
    </div>
  );
}
