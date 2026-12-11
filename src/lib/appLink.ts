import type { Meta } from './metaApi';

/** A link app's address (json_config.path: a page in this app, starting with /), or null for an app with its own menu. */
export function appLinkOf(app: Pick<Meta, 'json_config'>): string | null {
  const path = app.json_config?.path;
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') ? path : null;
}

/** Where an app opens: straight to its link, or its menu at /run/:id. */
export function appHref(app: Pick<Meta, 'id' | 'json_config'>): string {
  return appLinkOf(app) ?? `/run/${app.id}`;
}
