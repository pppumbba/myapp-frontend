import posthog from 'posthog-js';
import { useEffect } from 'react';
import { useAuth } from '../auth/AuthContext';

/**
 * PostHog product analytics: on only when VITE_POSTHOG_KEY is set at build time (VITE_POSTHOG_HOST
 * picks the instance, e.g. https://eu.i.posthog.com). Page views follow route changes; the signed-in
 * person is known by id only (no name or email), the open customer as the "customer" group.
 * Session recordings, autocapture of clicks and surveys stay off: forms and grids show customers' data.
 */
const KEY = import.meta.env.VITE_POSTHOG_KEY as string | undefined;
const HOST = (import.meta.env.VITE_POSTHOG_HOST as string | undefined) || 'https://us.i.posthog.com';

let started = false;
// The person events are tied to, so sign-out (or a guest after them) starts a fresh visitor.
let identified = false;

export function startAnalytics() {
  if (!KEY || started) return;
  started = true;
  posthog.init(KEY, {
    api_host: HOST,
    capture_pageview: 'history_change',
    capture_pageleave: true,
    autocapture: false,
    disable_session_recording: true,
    disable_surveys: true,
    person_profiles: 'identified_only',
  });
}

/** Ties events to the signed-in person and their open customer; forgets them at sign-out. */
export function AnalyticsIdentity() {
  const { user, customer } = useAuth();
  const userId = user?.id;
  const customerId = customer?.id;
  const customerCode = customer?.code;

  useEffect(() => {
    if (!started) return;
    if (userId == null) {
      if (identified) posthog.reset();
      identified = false;
      return;
    }
    posthog.identify(String(userId));
    identified = true;
    if (customerId != null) posthog.group('customer', String(customerId), { code: customerCode });
    else posthog.resetGroups();
  }, [userId, customerId, customerCode]);

  return null;
}
