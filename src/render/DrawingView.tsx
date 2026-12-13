import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ApiError } from '../lib/api';
import { dataApi, type DataRow } from '../lib/dataApi';
import { pageApi, type Widget } from '../lib/pageApi';
import { asDrawing, fillPlaceholders, fillShape, layoutForWidth, SHADOWS, type Drawing, type DrawingSource, type Shape } from '../lib/drawing';
import { Alert } from '../components/ui';
import { MENU_ICONS } from './AppView';
import { useLookupLabels, useMetaDef } from './definitions';
import { shown } from './WidgetView';
import { t } from '@/i18n';

// Drawings, loaded once per template (as composites' parts are). The editor clears one after saving.
const drawings = new Map<number, Promise<Drawing>>();
export function clearDrawing(metaId: number) {
  drawings.delete(metaId);
}
/** A website's published page brings its drawings along, as visitors may not read the templates. */
export function seedDrawings(list: Record<string, unknown> | undefined) {
  for (const [id, d] of Object.entries(list ?? {})) drawings.set(Number(id), Promise.resolve(asDrawing(d)));
}
function loadDrawing(metaId: number): Promise<Drawing> {
  let p = drawings.get(metaId);
  if (!p) {
    p = pageApi.get(metaId).then((page) => asDrawing(page.meta.json_config?.drawing));
    p.catch(() => drawings.delete(metaId));
    drawings.set(metaId, p);
  }
  return p;
}

/** A colour as CSS: theme tokens and codes as they are. */
const css = (c: string | undefined) => (c && c.trim() ? c.trim() : undefined);

function shapeStyle(s: Shape): CSSProperties {
  const style: CSSProperties = {
    position: 'absolute',
    left: s.x,
    top: s.y,
    width: s.w,
    height: s.h,
    opacity: s.opacity ?? 1,
    transform: s.rotation ? `rotate(${s.rotation}deg)` : undefined,
    boxSizing: 'border-box',
  };
  if (s.type === 'rect' || s.type === 'frame' || s.type === 'ellipse' || s.type === 'image') {
    style.background = css(s.fill);
    style.borderRadius = s.type === 'ellipse' ? '50%' : s.radius ? s.radius : undefined;
    if (s.stroke && s.strokeWidth) style.border = `${s.strokeWidth}px solid ${s.stroke}`;
    if (s.shadow && s.shadow !== 'none') style.boxShadow = SHADOWS[s.shadow];
    if (s.type === 'frame' && s.clip) style.overflow = 'hidden';
    if (s.type === 'image') style.overflow = 'hidden';
  }
  return style;
}

/** The shapes as drawn (placed inside their parent). Hidden ones aren't drawn. */
export function DrawnShapes({ shapes, editing }: { shapes: Shape[]; editing?: string | null }) {
  return (
    <>
      {shapes.map((s) =>
        s.hidden ? null : (
          <div key={s.id} data-shape-id={s.id} style={shapeStyle(s)}>
            <ShapeBody shape={s} editing={editing} />
          </div>
        ),
      )}
    </>
  );
}

function ShapeBody({ shape: s, editing }: { shape: Shape; editing?: string | null }) {
  switch (s.type) {
    case 'frame':
    case 'group':
      return <DrawnShapes shapes={s.children ?? []} editing={editing} />;
    case 'line':
      return <div aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: '50%', borderTop: `${s.strokeWidth ?? 1}px solid ${css(s.stroke) ?? 'currentColor'}`, transform: 'translateY(-50%)' }} />;
    case 'text': {
      // The text being typed on the canvas shows in the editor's own box instead.
      if (editing === s.id) return null;
      const justify = { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[s.valign ?? 'top'];
      return (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: justify,
            height: '100%',
            color: css(s.fill),
            fontSize: s.fontSize ?? 14,
            fontWeight: s.fontWeight ?? 400,
            lineHeight: s.lineHeight ?? 1.4,
            textAlign: s.align ?? 'left',
            fontFamily: s.mono ? 'var(--font-mono, ui-monospace, monospace)' : undefined,
            whiteSpace: s.truncate ? 'nowrap' : 'pre-wrap',
            overflowWrap: 'anywhere',
          }}
        >
          {/* One line: what doesn't fit ends in … */}
          {s.truncate ? <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.text}</span> : s.text}
        </div>
      );
    }
    case 'image':
      // No picture (yet), or a {{setting}} not filled in: the shape's own fill shows instead.
      return s.src && !s.src.includes('{') ? <img src={s.src} alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: s.fit ?? 'cover', display: 'block' }} /> : null;
    case 'icon': {
      const Icon = MENU_ICONS[s.icon ?? ''] ?? MENU_ICONS.star;
      return Icon ? (
        <span style={{ display: 'flex', width: '100%', height: '100%', color: css(s.fill) }} aria-hidden="true">
          <Icon className="size-full" />
        </span>
      ) : null;
    }
    default:
      // rect, ellipse: their box is the shape
      return null;
  }
}

/** The frame itself: its size, background, corners and shadow, holding the shapes. */
export function DrawingFrame({ drawing, shapes, width, children, editing }: { drawing: Drawing; shapes: Shape[]; width?: number | string; children?: React.ReactNode; editing?: string | null }) {
  return (
    <div
      style={{
        position: 'relative',
        width: width ?? drawing.w,
        height: drawing.h,
        background: css(drawing.fill),
        borderRadius: drawing.radius || undefined,
        boxShadow: drawing.shadow && drawing.shadow !== 'none' ? SHADOWS[drawing.shadow] : undefined,
        overflow: drawing.clip === false ? 'visible' : 'hidden',
      }}
    >
      <DrawnShapes shapes={shapes} editing={editing} />
      {children}
    </div>
  );
}

/**
 * The record a drawing's {field} placeholders show: the one the widget's record setting names,
 * else the sample picked while drawing, else the grid's first. field() writes a value as the
 * grid would (lookups by name, dates, amounts); null when there's no such field.
 */
export function useDrawingRecord(source: DrawingSource | undefined, settings: Record<string, unknown>, useSample = false) {
  const metaId = Number(source?.meta_id) > 0 ? Number(source?.meta_id) : null;
  const { def } = useMetaDef(metaId);
  const labels = useLookupLabels(def?.params ?? []);
  const [row, setRow] = useState<DataRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fromSetting = source?.record_setting ? settings[source.record_setting] : undefined;
  const id = fromSetting != null && fromSetting !== '' ? String(fromSetting) : useSample && source?.sample_id ? source.sample_id : '';
  const sort = source?.sort || undefined;
  const dir = source?.dir === 'asc' ? 'asc' : 'desc';

  useEffect(() => {
    setRow(null);
    setError(null);
    if (!metaId) return;
    let live = true;
    const load = id ? dataApi.get(metaId, id) : dataApi.list(metaId, { per_page: 1, sort, dir }).then((r) => r.data[0] ?? null);
    load.then(
      (r) => live && setRow(r),
      (err) => live && setError(err instanceof ApiError ? err.message : t('The record could not be loaded.')),
    );
    return () => {
      live = false;
    };
  }, [metaId, id, sort, dir]);

  const byField = useMemo(() => new Map((def?.params ?? []).map((p) => [p.field_path, p])), [def]);
  const field = useCallback((name: string): string | null => (row && name in row ? shown(byField.get(name), row[name], labels) : null), [row, byField, labels]);
  return { row, field, error, params: def?.params ?? [] };
}

/** The width of a box, kept up to date. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A drawing as a page shows it: as wide as its column, shapes following their constraints. */
export function DrawingCanvasView({ drawing, settings }: { drawing: Drawing; settings: Record<string, unknown> }) {
  const [ref, width] = useWidth();
  const { field, error } = useDrawingRecord(drawing.source, settings);
  const shapes = useMemo(() => {
    const laid = layoutForWidth(drawing, width || drawing.w);
    const fill = (text: string) => fillPlaceholders(text, settings, field);
    return laid.map((s) => fillShape(s, fill));
  }, [drawing, width, settings, field]);
  return (
    <div ref={ref} className="w-full">
      {error && <Alert>{error}</Alert>}
      {width > 0 && <DrawingFrame drawing={drawing} shapes={shapes} width="100%" />}
    </div>
  );
}

/** A drawn widget on a page: its template's drawing with this widget's settings filled in. */
export function DrawingBlock({ widget, values }: { widget: Widget; values: Record<string, unknown> }) {
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const templateId = widget.template_meta_id;

  useEffect(() => {
    if (!templateId) return;
    let live = true;
    loadDrawing(templateId).then(
      (d) => live && setDrawing(d),
      (err) => live && setError(err instanceof ApiError ? err.message : t('This drawing could not be loaded.')),
    );
    return () => {
      live = false;
    };
  }, [templateId]);

  if (error) return <Alert>{error}</Alert>;
  if (templateId && !drawing) return <div aria-busy="true" className="h-24 animate-pulse rounded-xl bg-secondary motion-reduce:animate-none" />;
  if (!drawing?.shapes.length) {
    return <p className="rounded-lg border border-dashed border-primary px-4 py-6 text-center text-sm text-tertiary">{t('{name} has nothing drawn yet. Draw it from the widget library.', { name: widget.name })}</p>;
  }
  return <DrawingCanvasView drawing={drawing} settings={values} />;
}
