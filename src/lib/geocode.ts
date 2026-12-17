import { currentLocale } from '@/i18n';

/**
 * Addresses for map fields from OpenStreetMap's Nominatim (free, no key): a place's address from its
 * coordinates, and places matching typed text. Its policy allows about one request a second, so
 * requests wait their turn, and addresses are kept in localStorage (they rarely change). The
 * browser sends the coordinates or text to nominatim.openstreetmap.org.
 */
const BASE = 'https://nominatim.openstreetmap.org';
const CACHE_KEY = 'geocode:addresses';
const CACHE_MAX = 500;

export interface Place {
  label: string;
  lat: number;
  lng: number;
}

// One request a second, in order.
let queue: Promise<unknown> = Promise.resolve();
let last = 0;
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const next = queue.then(async () => {
    const wait = last + 1000 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    return run();
  });
  queue = next.catch(() => undefined);
  return next;
}

const lang = () => currentLocale() || navigator.language || 'en';

/** Addresses already looked up, by "lat,lng" at five decimals (about a metre) and language; read from localStorage once. */
let memory: Record<string, string> | null = null;
function readCache(): Record<string, string> {
  if (memory) return memory;
  try {
    memory = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Record<string, string>;
  } catch {
    memory = {};
  }
  return memory;
}
const cacheKey = (lat: number, lng: number) => `${lang()}|${lat.toFixed(5)},${lng.toFixed(5)}`;

/** An address already known for the place, without asking. */
export function knownAddress(lat: number, lng: number): string | null {
  return readCache()[cacheKey(lat, lng)] ?? null;
}

function remember(lat: number, lng: number, address: string) {
  const cache = readCache();
  cache[cacheKey(lat, lng)] = address;
  const keys = Object.keys(cache);
  // The oldest go first once it is full.
  for (const k of keys.slice(0, Math.max(0, keys.length - CACHE_MAX))) delete cache[k];
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Full or blocked storage: it is only a cache.
  }
}

/** The address at a place, or null when there is none (the sea) or it could not be asked. */
export async function addressOf(lat: number, lng: number, signal?: AbortSignal): Promise<string | null> {
  const known = knownAddress(lat, lng);
  if (known) return known;
  try {
    const body = await inTurn(async () => {
      signal?.throwIfAborted();
      const res = await fetch(`${BASE}/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&accept-language=${encodeURIComponent(lang())}`, { signal });
      return res.ok ? ((await res.json()) as { display_name?: string }) : null;
    });
    const address = body?.display_name?.trim();
    if (!address) return null;
    remember(lat, lng, address);
    return address;
  } catch {
    return null;
  }
}

/** Places matching typed text (an address, a building, a street…), the best first. */
export async function searchPlaces(text: string, signal?: AbortSignal): Promise<Place[]> {
  const q = text.trim();
  if (q.length < 3) return [];
  try {
    const found = await inTurn(async () => {
      signal?.throwIfAborted();
      const res = await fetch(`${BASE}/search?format=jsonv2&limit=6&q=${encodeURIComponent(q)}&accept-language=${encodeURIComponent(lang())}`, { signal });
      return res.ok ? ((await res.json()) as { display_name: string; lat: string; lon: string }[]) : [];
    });
    return found.map((p) => {
      const place = { label: p.display_name, lat: Number(p.lat), lng: Number(p.lon) };
      remember(place.lat, place.lng, place.label);
      return place;
    });
  } catch {
    return [];
  }
}
