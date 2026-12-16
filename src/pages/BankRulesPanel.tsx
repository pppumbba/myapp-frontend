import { useEffect, useState, type FormEvent } from 'react';
import { Edit01, Plus, Trash01 } from '@untitledui/icons';
import { bankApi, bankMessage, type BankRule } from '../lib/bankApi';
import { metaApi, type Meta } from '../lib/metaApi';
import { Alert, IconAction } from '../components/ui';
import { ConfirmDialog, Modal } from '../components/Modal';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { NativeSelect } from '@/components/base/select/select-native';
import { Toggle } from '@/components/base/toggle/toggle';
import { t } from '@/i18n';

/**
 * The matching rules: incoming money whose description holds a record's reference, and whose
 * amount is the record's, marks that record paid. Only when exactly one record fits; otherwise the
 * line waits on the Statement tab for a person.
 */
export function BankRulesPanel({ rules, metas, onChanged }: { rules: BankRule[]; metas: Meta[]; onChanged: () => void }) {
  const [editing, setEditing] = useState<BankRule | 'new' | null>(null);
  const [removing, setRemoving] = useState<BankRule | null>(null);
  const metaName = new Map(metas.map((m) => [m.id, m.name]));

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-tertiary">{t('Incoming money pays a record when its description has the record’s reference and the amounts are the same. If more than one record fits, it waits for you.')}</p>
        <Button size="sm" color="secondary" iconLeading={Plus} onPress={() => setEditing('new')}>
          {t('Add rule')}
        </Button>
      </div>
      {rules.length === 0 ? (
        <p className="py-10 text-center text-sm text-tertiary">{t('No rules yet: incoming money is only matched by hand.')}</p>
      ) : (
        <ul className="divide-y divide-secondary">
          {rules.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <div className="min-w-48 flex-1">
                <p className="text-sm font-medium text-primary">{r.name}</p>
                <p className="mt-0.5 text-xs text-tertiary">
                  {t('{screen}: reference {reference}, amount {amount}; sets {field} = {value}', {
                    screen: metaName.get(r.meta_id) ?? `#${r.meta_id}`,
                    reference: r.reference_field,
                    amount: r.amount_field,
                    field: r.set_field,
                    value: r.set_value,
                  })}
                </p>
              </div>
              <Toggle aria-label={t('{name} on', { name: r.name })} label={t('On')} size="sm" isSelected={!!r.is_active} onChange={(on) => bankApi.updateRule(r.id, { ...r, is_active: on }).then(onChanged)} />
              <IconAction icon={Edit01} label={t('Edit {name}', { name: r.name })} onPress={() => setEditing(r)} />
              <IconAction icon={Trash01} danger label={t('Remove {name}', { name: r.name })} onPress={() => setRemoving(r)} />
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <RuleModal
          rule={editing === 'new' ? null : editing}
          metas={metas}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onChanged();
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={t('Remove {name}?', { name: removing.name })}
          message={t('Payments it already matched stay matched.')}
          confirmLabel={t('Remove rule')}
          onConfirm={() =>
            bankApi.removeRule(removing.id).then(() => {
              setRemoving(null);
              onChanged();
            })
          }
          onCancel={() => setRemoving(null)}
        />
      )}
    </>
  );
}

/** Adds or edits a rule: the screen whose records get paid, and three of its fields. */
function RuleModal({ rule, metas, onClose, onSaved }: { rule: BankRule | null; metas: Meta[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(rule?.name ?? '');
  const [metaId, setMetaId] = useState<number>(rule?.meta_id ?? 0);
  const [fields, setFields] = useState<{ value: string; label: string }[]>([]);
  const [reference, setReference] = useState(rule?.reference_field ?? '');
  const [amount, setAmount] = useState(rule?.amount_field ?? '');
  const [setField, setSetField] = useState(rule?.set_field ?? '');
  const [setValue, setSetValue] = useState(rule?.set_value ?? 'paid');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // The columns of the screen's table, named as its fields where it has them.
  useEffect(() => {
    if (!metaId) {
      setFields([]);
      return;
    }
    let stale = false;
    Promise.all([bankApi.columns(metaId), metaApi.params(metaId).catch(() => [])]).then(
      ([columns, params]) => {
        if (stale) return;
        const label = new Map(params.filter((p) => p.field_path && !p.parent_id).map((p) => [p.field_path, p.label_name || p.param_name]));
        setFields(columns.map((c) => ({ value: c, label: label.get(c) ? `${label.get(c)} (${c})` : c })));
      },
      () => !stale && setFields([]),
    );
    return () => {
      stale = true;
    };
  }, [metaId]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const input = { name, meta_id: metaId, reference_field: reference, amount_field: amount, set_field: setField, set_value: setValue };
    try {
      await (rule ? bankApi.updateRule(rule.id, input) : bankApi.createRule(input));
      onSaved();
    } catch (err) {
      setError(bankMessage(err, t('That did not work.')));
      setBusy(false);
    }
  }

  const choose = [{ value: '', label: t('Pick a field') }, ...fields];

  return (
    <Modal title={rule ? t('Edit {name}', { name: rule.name }) : t('Add rule')} description={t('Which records incoming money pays, and how they are marked paid.')} onClose={onClose} size="md">
      <form onSubmit={save} className="modal-split space-y-4">
        <div className="modal-scroll space-y-4">
          {error && <Alert>{error}</Alert>}
          <Input label={t('Name')} isRequired value={name} onChange={setName} placeholder={t('Customer invoices')} />
          <NativeSelect
            label={t('Screen')}
            value={String(metaId || '')}
            onChange={(e) => setMetaId(Number(e.target.value))}
            options={[{ value: '', label: t('Pick a screen') }, ...metas.map((m) => ({ value: String(m.id), label: `${m.name} (${m.table_name})` }))]}
            hint={t('A form or grid with a table of its own.')}
          />
          <NativeSelect label={t('Reference field')} value={reference} onChange={(e) => setReference(e.target.value)} options={choose} hint={t('Its value must appear in the payment’s description, like an invoice number.')} />
          <NativeSelect label={t('Amount field')} value={amount} onChange={(e) => setAmount(e.target.value)} options={choose} hint={t('Must equal the amount paid.')} />
          <div className="grid gap-4 sm:grid-cols-2">
            <NativeSelect label={t('When paid, set')} value={setField} onChange={(e) => setSetField(e.target.value)} options={choose} />
            <Input label={t('To')} isRequired value={setValue} onChange={setSetValue} hint={t('Records already set to this are left out.')} />
          </div>
        </div>
        <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
          <Button size="xs" color="secondary" onPress={onClose}>
            {t('Cancel')}
          </Button>
          <Button size="xs" type="submit" isLoading={busy} showTextWhileLoading isDisabled={!name.trim() || !metaId || !reference || !amount || !setField || !setValue.trim()}>
            {rule ? t('Save') : t('Add')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
