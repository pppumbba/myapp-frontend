import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Map as LeafletMap, Marker } from 'leaflet';
import { Dialog, DialogTrigger, Popover } from 'react-aria-components';
import { MarkerPin01, NavigationPointer01 } from '@untitledui/icons';
import { ComboField, type ComboOption } from '../components/ComboField';
import { addressOf, knownAddress, searchPlaces, type Place } from '../lib/geocode';
import { Button } from '@/components/base/buttons/button';
import { ButtonUtility } from '@/components/base/buttons/button-utility';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';

/** Where an empty map opens: Ulaanbaatar. */
export const HOME: [number, number] = [47.9187, 106.9177];

/** Map tiles from OpenStreetMap (free, no key; heavy use wants a paid tile provider here). */
export function addTiles(L: typeof import('leaflet'), m: LeafletMap) {
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(m);
}

/** Leaflet and its css, loaded the first time a map is shown. */
export async function loadLeaflet(): Promise<typeof import('leaflet')> {
  const L = (await import('leaflet')).default;
  await import('leaflet/dist/leaflet.css');
  return L;
}

/**
 * A drawn pin (Leaflet's own picture doesn't survive bundling): the brand colour, or a swatch's
 * dot class and style (render/palette) for a coloured one.
 */
export function pinIcon(L: typeof import('leaflet'), swatch?: { dot: string; style?: CSSProperties }) {
  const style = swatch?.style ? Object.entries(swatch.style as Record<string, unknown>).map(([k, v]) => `${k}:${String(v)}`).join(';') : '';
  const html = swatch ? `<span class="${swatch.dot}" style="${style}"></span>` : '<span></span>';
  return L.divIcon({ className: 'map-field-pin', html, iconSize: [24, 24], iconAnchor: [12, 29], tooltipAnchor: [0, -26] });
}

/** "lat,lng" → numbers, or null when it isn't a place on Earth. */
export function parseCoords(value: unknown): [number, number] | null {
  const m = String(value ?? '').match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
}

/** How a map field stores a place: "lat,lng", six decimals (about 10 cm). */
export const formatCoords = (lat: number, lng: number) => `${lat.toFixed(6)},${lng.toFixed(6)}`;

/** The place on OpenStreetMap, for links from grids. */
export const coordsHref = ([lat, lng]: [number, number]) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;


/** The address at the value's place: known at once when looked up before, else asked (null meanwhile or when there is none). */
function useAddress(value: string): string | null {
  const at = parseCoords(value);
  const lat = at?.[0];
  const lng = at?.[1];
  const [found, setFound] = useState<{ key: string; address: string | null } | null>(null);
  const key = at ? formatCoords(at[0], at[1]) : '';
  useEffect(() => {
    if (lat === undefined || lng === undefined) return;
    if (knownAddress(lat, lng)) return;
    const stop = new AbortController();
    void addressOf(lat, lng, stop.signal).then((address) => !stop.signal.aborted && setFound({ key: formatCoords(lat, lng), address }));
    return () => stop.abort();
  }, [lat, lng]);
  if (lat === undefined || lng === undefined) return null;
  return knownAddress(lat, lng) ?? (found?.key === key ? found.address : null);
}

const coordsLabel = ([lat, lng]: [number, number]) => `${lat.toFixed(6)}, ${lng.toFixed(6)}`;

/**
 * The place as words: the box shows the address of the saved coordinates and searches places
 * as you type (an address, a building, a street); picking one saves its coordinates. Typed
 * coordinates ("47.9, 106.9") are offered as they are.
 */
function PlaceBox({
  value,
  onChange,
  label,
  ariaLabel,
  size = 'md',
  isRequired,
  isInvalid,
  hint,
  isDisabled,
  addon,
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  isRequired?: boolean;
  isInvalid?: boolean;
  hint?: string;
  isDisabled?: boolean;
  addon?: ReactNode;
}) {
  const at = parseCoords(value);
  const address = useAddress(value);
  const own: ComboOption | null = at ? { id: formatCoords(at[0], at[1]), label: address ?? coordsLabel(at) } : null;
  const [typed, setTyped] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [loading, setLoading] = useState(false);
  const pending = useRef<{ timer?: ReturnType<typeof setTimeout>; stop?: AbortController }>({});

  // Each pause in typing asks for matching places; the address shown for the value isn't a search.
  const search = (text: string) => {
    // The box showing the value's own name is not typing.
    if (text === own?.label) return;
    clearTimeout(pending.current.timer);
    pending.current.stop?.abort();
    setTyped(text);
    if (!text.trim() || text === own?.label || parseCoords(text)) {
      // Unchanged state stays the same object, or the box's own text echo loops.
      setResults((r) => (r.length ? [] : r));
      setLoading(false);
      return;
    }
    setLoading(true);
    pending.current.timer = setTimeout(() => {
      const stop = new AbortController();
      pending.current.stop = stop;
      void searchPlaces(text, stop.signal).then((found) => {
        if (stop.signal.aborted) return;
        setResults(found);
        setLoading(false);
      });
    }, 600);
  };
  useEffect(() => () => {
    clearTimeout(pending.current.timer);
    pending.current.stop?.abort();
  }, []);

  const ownId = own?.id;
  const ownLabel = own?.label;
  // The same list object while nothing in it changed: the combo box rebuilds its collection on a new one.
  const items = useMemo(() => {
    const typedAt = parseCoords(typed);
    // The value first, under its own name (the box shows it); ids once each.
    const list: ComboOption[] = ownId && ownLabel ? [{ id: ownId, label: ownLabel }] : [];
    const add = (id: string, label: string) => !list.some((i) => i.id === id) && list.push({ id, label });
    if (typedAt) add(formatCoords(typedAt[0], typedAt[1]), t('Coordinates {place}', { place: coordsLabel(typedAt) }));
    for (const p of results) add(formatCoords(p.lat, p.lng), p.label);
    return list;
  }, [typed, results, ownId, ownLabel]);

  return (
    <ComboField
      // Shown again once the address comes, so the box says it.
      key={own?.label ?? ''}
      label={label}
      aria-label={ariaLabel}
      items={items}
      value={own?.id ?? ''}
      onChange={(next) => {
        setResults((r) => (r.length ? [] : r));
        setTyped('');
        onChange(next);
      }}
      onSearch={search}
      isLoading={loading}
      placeholder={t('Search an address, or 47.918873, 106.917701')}
      size={size}
      isRequired={isRequired}
      isInvalid={isInvalid}
      hint={hint}
      isDisabled={isDisabled}
      addon={addon}
    />
  );
}

/** My location: the device's place, or why it couldn't be had. */
function useLocate(onChange: (value: string) => void) {
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const pick = (lat: number, lng: number) => {
    setProblem(null);
    onChange(formatCoords(lat, lng));
  };
  const locate = () => {
    if (!navigator.geolocation) {
      setProblem(t('This device cannot tell its location.'));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        pick(p.coords.latitude, p.coords.longitude);
      },
      () => {
        setLocating(false);
        setProblem(t('Could not get your location. Allow location access and try again.'));
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };
  return { locating, problem, pick, locate };
}

/**
 * The map itself: click it or drag the pin to pick a place; the pin follows value. Leaflet
 * (and its css) load the first time a map is shown; tiles come from OpenStreetMap.
 */
function MapPicker({ value, label, isDisabled, onPick, className }: { value: string; label: string; isDisabled?: boolean; onPick: (lat: number, lng: number) => void; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const [ready, setReady] = useState(false);
  // The latest handler and lock, for Leaflet's events bound once.
  const pick = useRef(onPick);
  pick.current = onPick;
  const disabled = useRef(isDisabled);
  disabled.current = isDisabled;

  // The map, made once.
  useEffect(() => {
    let gone = false;
    (async () => {
      const L = await loadLeaflet();
      if (gone || !box.current) return;
      const at = parseCoords(value);
      const m = L.map(box.current, { center: at ?? HOME, zoom: at ? 16 : 12 });
      addTiles(L, m);
      m.on('click', (e) => !disabled.current && pick.current(e.latlng.lat, e.latlng.lng));
      map.current = m;
      // In a popover the box may still be settling (opening animation): measure it again.
      setTimeout(() => map.current?.invalidateSize(), 200);
      setReady(true);
    })();
    return () => {
      gone = true;
      map.current?.remove();
      map.current = null;
      marker.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- made once; the pin follows value below
  }, []);

  // The pin follows the value: placed, moved or taken away; the map goes to it when it is out of sight.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    void import('leaflet').then(({ default: L }) => {
      const at = parseCoords(value);
      if (!at) {
        marker.current?.remove();
        marker.current = null;
        return;
      }
      if (marker.current) {
        marker.current.setLatLng(at);
      } else {
        marker.current = L.marker(at, { icon: pinIcon(L), draggable: !disabled.current, keyboard: false }).addTo(m);
        marker.current.on('dragend', () => {
          const p = marker.current!.getLatLng();
          pick.current(p.lat, p.lng);
        });
      }
      if (!m.getBounds().contains(at)) m.setView(at, Math.max(m.getZoom(), 15));
    });
  }, [value, ready]);

  useEffect(() => {
    if (!marker.current?.dragging) return;
    if (isDisabled) marker.current.dragging.disable();
    else marker.current.dragging.enable();
  }, [isDisabled, ready]);

  return (
    <div
      ref={box}
      role="application"
      aria-label={t('Map for {field}', { field: label })}
      className={cx('relative z-0 overflow-hidden rounded-lg bg-secondary ring-1 ring-secondary', isDisabled && 'opacity-70', className)}
    />
  );
}

/** The pin button that opens the map in a popover (My location inside), for a popup map field and a line cell. */
function MapPopover({ label, value, isDisabled, onChange }: { label: string; value: string; isDisabled?: boolean; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const c = useLocate(onChange);
  return (
    <DialogTrigger isOpen={open} onOpenChange={setOpen}>
      <ButtonUtility size="xs" color="tertiary" icon={MarkerPin01} isDisabled={isDisabled} tooltip={t('Pick on the map')} aria-label={t('Pick {field} on the map', { field: label })} />
      <Popover
        placement="bottom end"
        offset={6}
        className={({ isEntering, isExiting }) =>
          cx(
            'w-[28rem] max-w-[calc(100vw-2rem)] rounded-xl bg-primary p-3 shadow-lg outline-hidden will-change-transform dark:shadow-[0_8px_24px_-6px_rgb(255_255_255/0.09)]',
            isEntering && 'duration-150 ease-out animate-in fade-in placement-bottom:slide-in-from-top-0.5',
            isExiting && 'duration-100 ease-in animate-out fade-out',
          )
        }
      >
        <Dialog aria-label={t('Map for {field}', { field: label })} className="space-y-2 outline-hidden">
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 truncate text-sm font-semibold text-primary">{label}</p>
            <Button color="secondary" size="sm" iconLeading={NavigationPointer01} isLoading={c.locating} onPress={c.locate}>
              {t('My location')}
            </Button>
          </div>
          <MapPicker value={value} label={label} onPick={c.pick} className="h-64" />
          <MapHint problem={c.problem} small />
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

/** What shows under the map: the location problem, the save error, else how to use it. */
function MapHint({ problem, error, isDisabled, small }: { problem: string | null; error?: string; isDisabled?: boolean; small?: boolean }) {
  const text = problem ?? error ?? (isDisabled ? null : t('Click the map or drag the pin.'));
  if (!text) return null;
  return <p className={cx(small ? 'text-xs' : 'text-sm', problem || error ? 'text-error-primary' : 'text-tertiary')}>{text}</p>;
}

/**
 * A map param in a form: the box shows the place's address (searching places as you type), the
 * value saved is its coordinates ("lat,lng" in the record's own column). The map is under the
 * box, or behind a pin button in a popup with json_config.map_popup.
 */
export function MapField({
  label,
  value,
  error,
  isRequired,
  isDisabled,
  popup,
  onChange,
}: {
  label: string;
  value: string;
  error?: string;
  isRequired?: boolean;
  isDisabled?: boolean;
  /** The map opens from a pin button instead of sitting under the box. */
  popup?: boolean;
  onChange: (value: string) => void;
}) {
  const c = useLocate(onChange);
  const at = parseCoords(value);
  // Under the box: the saved coordinates, or the save error.
  const hint = error ?? (at ? coordsLabel(at) : undefined);

  if (popup) {
    return (
      <PlaceBox
        label={label}
        value={value}
        onChange={onChange}
        isRequired={isRequired}
        isInvalid={!!error}
        hint={hint}
        isDisabled={isDisabled}
        addon={<MapPopover label={label} value={value} isDisabled={isDisabled} onChange={onChange} />}
      />
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <PlaceBox label={label} value={value} onChange={onChange} isRequired={isRequired} isInvalid={!!error} hint={hint} isDisabled={isDisabled} />
        </div>
        {!isDisabled && (
          // Level with the box, under its label.
          <div className="pt-6.5">
            <Button color="secondary" size="md" iconLeading={NavigationPointer01} isLoading={c.locating} onPress={c.locate}>
              {t('My location')}
            </Button>
          </div>
        )}
      </div>
      <MapPicker value={value} label={label} isDisabled={isDisabled} onPick={c.pick} className="h-72" />
      <MapHint problem={c.problem} isDisabled={isDisabled} />
    </div>
  );
}

/**
 * A map param in a detail line: the place's address in a small box (searching as you type), and a
 * pin button that opens the map in a popover to pick the place.
 */
export function LineMapField({ label, value, error, isRequired, onChange }: { label: string; value: string; error?: string; isRequired?: boolean; onChange: (value: string) => void }) {
  return (
    <PlaceBox
      ariaLabel={label}
      size="sm"
      value={value}
      onChange={onChange}
      isRequired={isRequired}
      isInvalid={!!error}
      hint={error}
      addon={<MapPopover label={label} value={value} onChange={onChange} />}
    />
  );
}
