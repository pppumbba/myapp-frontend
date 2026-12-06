import { createAvatar } from '@dicebear/core';
import * as adventurerNeutral from '@dicebear/adventurer-neutral';
import { api } from './api';
import type { User } from '../auth/AuthContext';

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000/api';

/** Who an avatar is for: their uploaded picture's file, and their id (else name) to draw a stand-in from. */
type AvatarOwner = { avatar?: string | null; id?: number | null; name?: string | null };

// Drawn once per seed: every list of people asks again on each render.
const drawn = new Map<string, string>();

/**
 * A DiceBear face (adventurer neutral) drawn in the browser, the same for the same seed every time.
 * Seeded by the user id, so a person keeps their face when they rename; nothing leaves the browser.
 */
function generatedAvatar(seed: string): string {
  let uri = drawn.get(seed);
  if (!uri) {
    uri = createAvatar(adventurerNeutral, { seed }).toDataUri();
    drawn.set(seed, uri);
  }
  return uri;
}

/**
 * Where a user's picture loads from (no token needed: the file name is random). Without one, a
 * generated face seeded by their id (or name when there is no id); null only when neither is known.
 */
export const avatarUrl = (user?: AvatarOwner | Pick<User, 'avatar'> | null): string | null => {
  if (!user) return null;
  if (user.avatar) return `${BASE_URL}/avatars/${user.avatar}`;
  const owner = user as AvatarOwner;
  if (owner.id != null) return generatedAvatar(`user-${owner.id}`);
  if (owner.name) return generatedAvatar(`name-${owner.name}`);
  return null;
};

export const avatarApi = {
  /** A PNG, JPG, WebP or GIF up to 5 MB as the signed-in user's picture; answers the user. */
  upload: (file: File) => {
    const form = new FormData();
    form.append('avatar', file);
    return api<User>('/user/avatar', { method: 'POST', body: form });
  },
  remove: () => api<User>('/user/avatar', { method: 'DELETE' }),
};
