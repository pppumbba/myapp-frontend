import { useState } from 'react';
import { Plus, Trash01 } from '@untitledui/icons';
import type { Role } from '../lib/accessApi';
import { Button } from '@/components/base/buttons/button';
import { AddRolesDialog } from '../pages/metas/PermissionsPanel';
import { IconAction } from './ui';
import { t } from '@/i18n';

/**
 * A person's roles as lines, each with a bin; Add roles opens the grid of the rest to tick
 * several at once. Used by Add user, the Roles dialog and New invite code. empty: what shows with none.
 */
export function RoleLines({
  roles,
  picked,
  onChange,
  who,
  empty,
  title,
}: {
  roles: Role[];
  picked: number[];
  onChange: (ids: number[]) => void;
  who: string;
  empty?: string;
  /** The heading; Roles when not given. */
  title?: string;
}) {
  const [choosing, setChoosing] = useState(false);
  const given = picked.map((id) => roles.find((r) => r.id === id)).filter((r): r is Role => !!r);
  const others = roles.filter((r) => !picked.includes(r.id));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-secondary">{title ?? t('Roles')}</p>
        <Button size="xs" color="secondary" iconLeading={Plus} isDisabled={others.length === 0} onPress={() => setChoosing(true)}>
          {t('Add roles')}
        </Button>
      </div>
      {given.length === 0 ? (
        <p className="rounded-lg px-3 py-4 text-center text-sm text-tertiary ring-1 ring-secondary">{empty ?? t('No roles yet. They can sign in but see nothing until they have one.')}</p>
      ) : (
        <ul className="divide-y divide-secondary overflow-hidden rounded-lg ring-1 ring-secondary">
          {given.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-primary">{r.name}</p>
                {r.description && <p className="truncate text-xs text-tertiary">{r.description}</p>}
              </div>
              <IconAction icon={Trash01} label={t('Remove {value}', { value: r.name })} onPress={() => onChange(picked.filter((id) => id !== r.id))} />
            </li>
          ))}
        </ul>
      )}
      {choosing && (
        <AddRolesDialog
          roles={others}
          description={t('Tick the roles {name} gets.', { name: who })}
          onAdd={(ids) => {
            onChange([...picked, ...ids.filter((id) => !picked.includes(id))]);
            setChoosing(false);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </div>
  );
}
