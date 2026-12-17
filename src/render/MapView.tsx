import { useEffect, useMemo, useRef, useState } from 'react';
import type { Map as LeafletMap, Marker } from 'leaflet';
import { FilterLines, Plus } from '@untitledui/icons';
import { Dialog, DialogTrigger, Popover } from 'react-aria-components';
import { ApiError } from '../lib/api';
import { toast } from '../lib/notices';
import { dataApi, type DataRow } from '../lib/dataApi';
import { Alert } from '../components/ui';
import { Button } from '@/components/base/buttons/button';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';
import { GridFilters, type Filters } from './GridFilters';
import { GridSidebar, readFiltersFolded, saveFiltersFolded } from './GridSidebar';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import { optionsOf, primaryKey, title, type MetaDef } from './definitions';
import { directColor, swatchFor } from './palette';
import { useRecordActions } from './recordActions';
import { iconOf } from './GridView';
import { refused } from './CalendarView';
import { HOME, addTiles, formatCoords, loadLeaflet, parseCoords, pinIcon } from './MapField';

interface Pin {
  key: string;
  title: string;
  at: [number, number];
  row: DataRow;
}

/**
 * A map meta: its records as pins, like a calendar shows them as events. json_config names the
 * location_field (a map param, "lat,lng"), title_field (the pin's tooltip), color_field (whose
 * value is the colour itself, as on a calendar) and legend_field (names the colours). Its buttons
 * work as a grid's: a pin opens its record, right-click shows its menu; a click on the map opens
 * the Add button's form with the place filled in, and dragging a pin moves the record (saved
 * through the Edit button's form). The map fits itself to the pins.
 */
export function MapView({ def, scope, initialFilters }: { def: MetaDef; scope?: Filters; initialFilters?: Filters }) {
  const { meta, params } = def;
  const config = meta.json_config ?? {};
  const field = (name: string, fallback?: string) => (typeof config[name] === 'string' ? (config[name] as string) : fallback);
  const locationField = field('location_field', params.find((p) => p.data_type === 'map')?.field_path);
  const titleField = field('title_field', params.find((p) => p.is_show && !p.is_primary && p.data_type === 'string')?.field_path);
  const colorField = field('color_field');
  const legendField = field('legend_field');
  const key = primaryKey(params);

  const [rows, setRows] = useState<DataRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const actions = useRecordActions({
    meta,
    params,
    scope,
    nameOf: (row) => (titleField ? String(row[titleField] ?? '') : ''),
    onChanged: () => setReload((n) => n + 1),
    onError: setError,
  });
  const formId = actions.editForm;

  // Filters, as on a calendar: the params marked is_criteria, where json_config.filter_layout puts them.
  const filterParams = useMemo(() => params.filter((p) => p.is_criteria && p.data_type !== 'detail' && p.data_type !== 'subgrid'), [params]);
  const [filters, setFilters] = useState<Filters>(() => initialFilters ?? {});
  const filterLayout = config.filter_layout;
  const roomy = useBreakpoint('lg');
  const sidebarLayout = filterLayout === 'sidebar' && filterParams.length > 0 && roomy;
  const dropdown = filterLayout === 'sidebar' ? !roomy : filterLayout !== 'panel';
  const [folded, setFolded] = useState(() => readFiltersFolded(meta.id));
  const sidebar = sidebarLayout && !folded;
  const [showFilters, setShowFilters] = useState(() => !!initialFilters && !dropdown);
  const applied = Object.keys(filters).length;
  const filterKey = JSON.stringify([filters, scope]);

  useEffect(() => {
    if (!locationField) return;
    let live = true;
    dataApi.list(meta.id, { per_page: 1000, filter: filters, scope }).then(
      (r) => {
        if (!live) return;
        setRows(r.data);
        setError(null);
      },
      (err) => live && setError(err instanceof ApiError ? err.message : t('Places could not be loaded.')),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- filterKey stands for filters and scope
  }, [meta.id, locationField, reload, filterKey]);

  const pins = useMemo<Pin[]>(
    () =>
      (rows ?? []).flatMap((row) => {
        const at = parseCoords(row[locationField!]);
        return at ? [{ key: String(row[key]), title: String((titleField && row[titleField]) ?? t('Untitled')), at, row }] : [];
      }),
    [rows, locationField, titleField, key],
  );

  // What each colour means: the legend field's values of the pins with that colour.
  const legend = useMemo(() => {
    if (!colorField || !legendField) return [];
    const param = params.find((p) => p.field_path === legendField);
    const named = new Map((param ? (optionsOf(param) ?? []) : []).map((o) => [o.id, o.label]));
    const byColor = new Map<string, Set<string>>();
    for (const row of rows ?? []) {
      const color = directColor(row[colorField]);
      if (!color) continue;
      const names = byColor.get(color) ?? new Set<string>();
      const name = row[legendField];
      if (name !== null && name !== undefined && name !== '') names.add(named.get(String(name)) ?? String(name));
      byColor.set(color, names);
    }
    return [...byColor].map(([color, names]) => ({ value: color, label: [...names].join(', ') || color, swatch: swatchFor(null, color) }));
  }, [colorField, legendField, params, rows]);

  if (!locationField) return <Alert>{t('"{name}" doesn\'t say which field holds the place. Pick it in its Map settings.', { name: meta.name })}</Alert>;

  /** Moves a record to a dropped place: shown at once, saved through the Edit form, then read back. */
  const move = async (pin: Pin, lat: number, lng: number) => {
    const place = formatCoords(lat, lng);
    setRows((rs) => rs?.map((r) => (String(r[key]) === pin.key ? { ...r, [locationField]: place } : r)) ?? rs);
    try {
      await dataApi.update(formId!, pin.key, { [locationField]: place }, { notify: false });
      toast(t('Saved'));
    } catch (err) {
      refused(err); // the reload puts it back where it was
    }
    setReload((n) => n + 1);
  };

  /** A click on the map: the Add button's form, the place filled in. */
  const addAt = (lat: number, lng: number) => {
    if (actions.add) actions.run(actions.add, undefined, { [locationField]: formatCoords(lat, lng) });
  };

  return (
    <>
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}

      <div className={sidebar ? 'flex flex-col gap-4 lg:flex-row' : undefined}>
        {sidebar && (
          <div className="shrink-0 lg:relative lg:w-64">
            <GridSidebar metaId={meta.id} params={filterParams} filters={filters} onChange={setFilters} search="" scope={scope} />
          </div>
        )}
        <div className={cx('rounded-xl bg-primary shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]', sidebar && 'min-w-0 flex-1')}>
          <div className="flex flex-col gap-4 border-b border-secondary px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-primary">{title(meta)}</h2>
              <p className="mt-0.5 truncate text-sm text-tertiary">
                {rows === null ? t('Loading…') : pins.length === 1 ? t('1 place') : t('{count} places', { count: pins.length })}
                {meta.description ? ` · ${meta.description}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {filterParams.length > 0 &&
                (sidebarLayout ? (
                  <Button
                    size="sm"
                    color={!folded || applied ? 'primary' : 'secondary'}
                    iconLeading={FilterLines}
                    aria-expanded={!folded}
                    onPress={() => {
                      setFolded(!folded);
                      saveFiltersFolded(meta.id, !folded);
                    }}
                  >
                    {applied ? t('Filters ({count})', { count: applied }) : t('Filters')}
                  </Button>
                ) : dropdown ? (
                  <DialogTrigger isOpen={showFilters} onOpenChange={setShowFilters}>
                    <Button size="sm" color={showFilters || applied ? 'primary' : 'secondary'} iconLeading={FilterLines}>
                      {applied ? t('Filters ({count})', { count: applied }) : t('Filters')}
                    </Button>
                    <Popover
                      placement="bottom end"
                      offset={6}
                      className={({ isEntering, isExiting }) =>
                        cx(
                          'max-h-[min(36rem,calc(100vh-4rem))] overflow-y-auto rounded-xl bg-primary shadow-lg outline-hidden will-change-transform dark:shadow-[0_8px_24px_-6px_rgb(255_255_255/0.09)]',
                          filterParams.length > 1 ? 'w-[36rem] max-w-[calc(100vw-2rem)]' : 'w-80',
                          isEntering && 'duration-150 ease-out animate-in fade-in placement-bottom:slide-in-from-top-0.5',
                          isExiting && 'duration-100 ease-in animate-out fade-out',
                        )
                      }
                    >
                      <Dialog aria-label={t('Filters')} className="outline-hidden">
                        <GridFilters
                          dropdown
                          params={filterParams}
                          applied={filters}
                          onApply={(next) => {
                            setFilters(next);
                            setShowFilters(false);
                          }}
                        />
                      </Dialog>
                    </Popover>
                  </DialogTrigger>
                ) : (
                  <Button size="sm" color={showFilters || applied ? 'primary' : 'secondary'} iconLeading={FilterLines} aria-expanded={showFilters} onPress={() => setShowFilters((s) => !s)}>
                    {applied ? t('Filters ({count})', { count: applied }) : t('Filters')}
                  </Button>
                ))}
              {actions.toolbar.map((a) => (
                <Button key={a.id} size="sm" color={a.action === 'add' ? 'primary' : 'secondary'} iconLeading={a.action === 'add' ? Plus : iconOf(a)} onPress={() => actions.run(a)}>
                  {a.label}
                </Button>
              ))}
            </div>
          </div>
          {legend.length > 0 && (
            <ul aria-label={t('Colours')} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-secondary px-4 py-2 sm:px-5">
              {legend.map((l) => (
                <li key={l.value} className="flex items-center gap-1.5 text-xs text-tertiary">
                  <span style={l.swatch.style} className={cx('size-2 shrink-0 rounded-full', l.swatch.dot)} aria-hidden="true" />
                  {l.label}
                </li>
              ))}
            </ul>
          )}

          {showFilters && !sidebar && !dropdown && <GridFilters params={filterParams} applied={filters} onApply={setFilters} />}

          <div className="p-3">
            <PinsMap
              pins={pins}
              colorField={colorField}
              fitKey={`${meta.id}|${filterKey}|${rows === null ? 'loading' : 'loaded'}`}
              label={title(meta)}
              onOpen={actions.canOpen ? (pin) => actions.openRecord(pin.row) : undefined}
              onMenu={actions.hasMenu ? (e, pin) => actions.openMenu(e, pin.row) : undefined}
              onMove={formId ? move : undefined}
              onAdd={actions.add ? addAt : undefined}
            />
            {actions.add && <p className="mt-2 text-xs text-tertiary">{t('Click the map to add a record there. Drag a pin to move it.')}</p>}
          </div>
        </div>
      </div>
      {actions.element}
    </>
  );
}

/**
 * The Leaflet map with the pins: made once, the pins redrawn when they change. It fits itself
 * to the pins when fitKey changes (first load, other filters), not after a pin is moved.
 */
function PinsMap({
  pins,
  colorField,
  fitKey,
  label,
  onOpen,
  onMenu,
  onMove,
  onAdd,
}: {
  pins: Pin[];
  colorField?: string;
  fitKey: string;
  label: string;
  onOpen?: (pin: Pin) => void;
  onMenu?: (e: React.MouseEvent, pin: Pin) => void;
  onMove?: (pin: Pin, lat: number, lng: number) => void;
  onAdd?: (lat: number, lng: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const [L, setL] = useState<typeof import('leaflet') | null>(null);
  const fitted = useRef<string | null>(null);
  // The latest handlers, for Leaflet's events (the pins aren't redrawn when only these change).
  const on = useRef({ onOpen, onMenu, onMove, onAdd });
  on.current = { onOpen, onMenu, onMove, onAdd };
  const canOpen = !!onOpen;
  const canMenu = !!onMenu;
  const canMove = !!onMove;

  useEffect(() => {
    let gone = false;
    void loadLeaflet().then((leaflet) => {
      if (gone || !box.current) return;
      const m = leaflet.map(box.current, { center: HOME, zoom: 12 });
      addTiles(leaflet, m);
      m.on('click', (e) => on.current.onAdd?.(e.latlng.lat, e.latlng.lng));
      map.current = m;
      setL(leaflet);
    });
    return () => {
      gone = true;
      map.current?.remove();
      map.current = null;
      markers.current = [];
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || !L) return;
    for (const marker of markers.current) marker.remove();
    markers.current = pins.map((pin) => {
      const marker = L.marker(pin.at, { icon: pinIcon(L, colorField ? swatchFor(null, pin.row[colorField]) : undefined), draggable: canMove, keyboard: true, title: pin.title });
      // The title as text, never as HTML.
      const tip = document.createElement('span');
      tip.textContent = pin.title;
      marker.bindTooltip(tip, { direction: 'top' });
      if (canOpen) marker.on('click', () => on.current.onOpen?.(pin));
      if (canMenu) {
        marker.on('contextmenu', (e) => {
          e.originalEvent.preventDefault();
          on.current.onMenu?.(e.originalEvent as unknown as React.MouseEvent, pin);
        });
      }
      if (canMove) {
        marker.on('dragend', () => {
          const p = marker.getLatLng();
          on.current.onMove?.(pin, p.lat, p.lng);
        });
      }
      return marker.addTo(m);
    });
    if (fitted.current !== fitKey && !fitKey.endsWith('|loading')) {
      fitted.current = fitKey;
      if (pins.length === 1) m.setView(pins[0].at, 16);
      else if (pins.length > 1) m.fitBounds(L.latLngBounds(pins.map((p) => p.at)), { padding: [40, 40], maxZoom: 16 });
    }
  }, [L, pins, colorField, fitKey, canOpen, canMenu, canMove]);

  return <div ref={box} role="application" aria-label={t('Map of {name}', { name: label })} className="relative z-0 h-[min(70vh,40rem)] min-h-80 overflow-hidden rounded-lg bg-secondary" />;
}
