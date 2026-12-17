import { useState } from 'react';
import { createAvatar } from '@dicebear/core';
import * as shapes from '@dicebear/shapes';
import type { Meta } from '../lib/metaApi';
import { appImageUrl, type AppImageKind } from '../lib/appImageApi';
import { cx } from '@/utils/cx';
import { LogoMark } from './AppShell';

// Drawn once per seed: every grid of apps asks again on each render.
const drawn = new Map<string, string>();

/** DiceBear shapes drawn in the browser, the same for the same seed every time. */
function generatedCover(seed: string): string {
  let uri = drawn.get(seed);
  if (!uri) {
    uri = createAvatar(shapes, { seed }).toDataUri();
    drawn.set(seed, uri);
  }
  return uri;
}

/**
 * An app's icon or cover: its own upload (image_path / cover_path). Without one, a cover with a
 * seed (the app tiles pass the app's id) gets DiceBear shapes; otherwise the Wand mark (white on
 * the brand colour as an icon, brand-coloured on a soft brand background as a cover). A picture
 * that fails to load falls back the same way.
 */
export function AppImage({ app, variant, seed, className }: { app: Partial<Pick<Meta, 'image_path' | 'cover_path'>>; variant: AppImageKind; seed?: string; className?: string }) {
  const own = appImageUrl(app, variant);
  const [broken, setBroken] = useState<string | null>(null);
  const url = own && broken !== own ? own : variant === 'cover' && seed ? generatedCover(seed) : null;
  if (url) {
    return (
      <span className={cx('block overflow-hidden', className)} aria-hidden="true">
        <img src={url} alt="" className="size-full object-cover" onError={() => setBroken(url)} />
      </span>
    );
  }
  return (
    <span className={cx('flex items-center justify-center overflow-hidden', variant === 'icon' ? 'bg-brand-solid' : 'bg-brand-primary', className)} aria-hidden="true">
      {variant === 'icon' ? <LogoMark size={16} className="translate-x-px translate-y-px text-white" /> : <LogoMark size={44} />}
    </span>
  );
}
