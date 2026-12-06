import { useEffect, useState } from 'react';
import { api } from './api';

/** GET /auth/providers: Google set up, whether people may sign up, and the single edition (APP_SINGLE). */
export interface AuthProviders {
  google: boolean;
  register: boolean;
  single: boolean;
}

let asked: Promise<AuthProviders> | null = null;

/** Asked once per page load: it only changes with the backend's .env. */
export function authProviders(): Promise<AuthProviders> {
  asked ??= api<AuthProviders>('/auth/providers').catch(() => {
    asked = null;
    return { google: false, register: true, single: false };
  });
  return asked;
}

/** The answer, or null until it comes. */
export function useAuthProviders(): AuthProviders | null {
  const [providers, setProviders] = useState<AuthProviders | null>(null);
  useEffect(() => {
    let live = true;
    authProviders().then((p) => live && setProviders(p));
    return () => {
      live = false;
    };
  }, []);
  return providers;
}

/** Whether this is the single edition: one organisation, administrators add everyone. */
export function useSingleEdition(): boolean {
  return useAuthProviders()?.single ?? false;
}
