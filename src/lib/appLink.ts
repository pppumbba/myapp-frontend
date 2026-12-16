import type { Meta } from './metaApi';

/** A link app's address (json_config.path: a page in this app, starting with /), or null for an app with its own menu. */
export function appLinkOf(app: Pick<Meta, 'json_config'>): string | null {
  const path = app.json_config?.path;
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') ? path : null;
}

/** Where a meta runs: /app/{code}. /app/{id} still opens it and moves to the code; /run/... (old links, notifications, the phone app's form) moves to /app/... (RunPage). */
export function runPath(meta: { id: number; code?: string | null }): string {
  return `/app/${meta.code ? encodeURIComponent(meta.code) : meta.id}`;
}

/** Whether this address is the meta's run page, by its code or by its id. */
export function isRunPathOf(pathname: string, meta: { id: number; code?: string | null }): boolean {
  return pathname === `/app/${meta.id}` || pathname === runPath(meta);
}

/** Where an app opens: straight to its link, or its menu at /app/{code}. */
export function appHref(app: Pick<Meta, 'id' | 'code' | 'json_config'>): string {
  return appLinkOf(app) ?? runPath(app);
}
