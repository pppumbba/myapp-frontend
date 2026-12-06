import { createContext, useContext } from 'react';

/** The app meta whose menu opened the screen (null outside an app): criteria read it as appMetaId. */
export const AppMetaContext = createContext<number | null>(null);

export const useAppMetaId = () => useContext(AppMetaContext);

/**
 * The app whose frame (its menu) is around this, null outside one. Unlike AppMetaContext it covers
 * the whole frame, the account menu included, so Profile can open inside the same app.
 */
export const AppFrameContext = createContext<number | null>(null);

/** Where Profile opens: inside the open app's frame when there is one, else on its own. */
export function useProfileHref(): string {
  const appId = useContext(AppFrameContext);
  return appId ? `/profile?app=${appId}` : '/profile';
}

/** Where the messages page opens: inside that app's frame (appId), or on its own (null). */
export const messagesHref = (appId: number | null) => (appId ? `/messages?app=${appId}` : '/messages');

/** The messages page link from here: inside the open app's frame when there is one, as Profile. */
export function useMessagesHref(): string {
  return messagesHref(useContext(AppFrameContext));
}
