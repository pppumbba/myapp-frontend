import { useMemo } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useAppMetaId } from './appContext';
import type { CriteriaVars } from './criteria';

/**
 * What criteria can use about the person besides a record's values, as the server gives it
 * (Criteria::userVars): their session values, sessionUserId/Name/Email, roleId (every role they
 * have), today, now, and appMetaId (the app the screen is open in).
 */
export function useUserVars(): CriteriaVars {
  const { user, access, session } = useAuth();
  const appMetaId = useAppMetaId();
  return useMemo((): CriteriaVars => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    return {
      ...session,
      sessionUserId: user?.id ?? null,
      sessionUserName: user?.name ?? null,
      sessionUserEmail: user?.email ?? null,
      roleId: (access?.roles ?? []).map((r) => r.id),
      today,
      now: `${today} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`,
      appMetaId,
    };
  }, [session, user, access, appMetaId]);
}
