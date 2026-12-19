import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ApiError } from '../lib/api';
import { dataApi, type DataRow } from '../lib/dataApi';
import { pageApi, type Widget } from '../lib/pageApi';
import { asDrawing, fillPlaceholders, fillShape, layoutForWidth, SHADOWS, type Drawing, type DrawingSource, type Shape, type ShapeState } from '../lib/drawing';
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
/**
 * What a list needs to know of a drawn widget once its drawing has loaded: its frame's width,
 * and whether the frame has its own hover, pressed or selected look. Null before, or for any other widget.
 */
export function useDrawingFrame(widget: Widget): { width: number; hasStates: boolean } | null {
  const templateId = widget.renderer === 'drawing' ? widget.template_meta_id : null;
  const [frame, setFrame] = useState<{ width: number; hasStates: boolean } | null>(null);
  useEffect(() => {
    if (!templateId) return setFrame(null);
    let live = true;
    loadDrawing(templateId).then(
      (d) => live && setFrame({ width: d.w, hasStates: !!(d.hover || d.active || d.selected) }),
      () => live && setFrame(null),
    );
    return () => {
      live = false;
    };
  }, [templateId]);
  return frame;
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

/**
 * Lets a drawing's input shapes be typed in: value is a setting's value as it is (not as
 * shown), set changes it. Without one (pages, the editor, cards) an input just shows its value.
 */
export interface DrawingInputs {
  value: (key: string) => string;
  /** Only settings that may be typed in (mapped to a plain field); others stay as shown. */
  editable: (key: string) => boolean;
  set: (key: string, value: string) => void;
  /**
   * The setting's own control, when it's mapped to a field: a lookup, date, time, number,
   * yes/no or list as the field is. Null falls back to a plain text box (or the value).
   */
  control?: (key: string) => ReactNode | null;
}
export const DrawingInputsContext = createContext<DrawingInputs | null>(null);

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
  if (s.type === 'rect' || s.type === 'frame' || s.type === 'ellipse' || s.type === 'image' || s.type === 'input') {
    style.background = css(s.fill);
    style.borderRadius = s.type === 'ellipse' ? '50%' : s.radius ? s.radius : undefined;
    if (s.stroke && s.strokeWidth) style.border = `${s.strokeWidth}px solid ${s.stroke}`;
    if (s.shadow && s.shadow !== 'none') style.boxShadow = SHADOWS[s.shadow];
    if (s.type === 'frame' && s.clip) style.overflow = 'hidden';
    if (s.type === 'image') style.overflow = 'hidden';
  }
  return style;
}

/** A CSS class name safe for an id. */
const stateClass = (id: string) => `dws-${id.replace(/[^\w-]/g, '_')}`;

/** One state's rules for a box: background, border, shadow, opacity, or (text, icons) colour. */
function stateRules(sel: string, st: ShapeState | undefined, kind: Shape['type'] | 'drawing', strokeWidth?: number): string {
  if (!st) return '';
  const own: string[] = [];
  const inner: string[] = [];
  const colourOnly = kind === 'text' || kind === 'icon';
  if (st.fill) (colourOnly ? inner : own).push(`${colourOnly ? 'color' : 'background'}:${st.fill} !important`);
  if (st.stroke) {
    if (kind === 'line') inner.push(`border-top-color:${st.stroke} !important`);
    else own.push(`border:${strokeWidth || 1}px solid ${st.stroke} !important`);
  }
  if (st.opacity != null) own.push(`opacity:${st.opacity} !important`);
  if (st.shadow) own.push(`box-shadow:${st.shadow === 'none' ? 'none' : SHADOWS[st.shadow]} !important`);
  return (own.length ? `${sel}{${own.join(';')}}` : '') + (inner.length ? `${sel}>*{${inner.join(';')}}` : '');
}

/**
 * Whether the widget being drawn is the selected one (a grid's picked row drawn as cards):
 * its frame then takes its selected look, and so do shapes that have one.
 */
export const DrawingSelectedContext = createContext(false);

/** The hover, pressed and selected looks of the shapes (and their children), as CSS. frame: the frame's class. */
function statesCss(shapes: Shape[], frame: string): string {
  let css = '';
  for (const s of shapes) {
    const c = `.${stateClass(s.id)}`;
    if (s.hover || s.active || s.selected) {
      css += `${c}{transition:background-color .15s,color .15s,opacity .15s,box-shadow .15s,border-color .15s}`;
    }
    if (s.hover || s.active) css += `${c}{cursor:pointer}`;
    // Selected first, so hovering or pressing a selected card still shows those.
    css += stateRules(`.${frame}[data-selected] ${c}`, s.selected, s.type, s.strokeWidth);
    css += stateRules(`${c}:hover`, s.hover, s.type, s.strokeWidth);
    css += stateRules(`${c}:active`, s.active, s.type, s.strokeWidth);
    if (s.children) css += statesCss(s.children, frame);
  }
  return css;
}

/** The shapes as drawn (placed inside their parent). Hidden ones aren't drawn. */
export function DrawnShapes({ shapes, editing }: { shapes: Shape[]; editing?: string | null }) {
  const inputs = useContext(DrawingInputsContext);
  // Where a field's own control fills an input's box, the control draws its own border and
  // background: the box keeps only its place, so there aren't two borders.
  const style = (s: Shape): CSSProperties => {
    const own = shapeStyle(s);
    if (s.type !== 'input' || !s.bind || !inputs?.control?.(s.bind)) return own;
    return { ...own, background: undefined, border: undefined, boxShadow: undefined };
  };
  return (
    <>
      {shapes.map((s) =>
        s.hidden ? null : (
          <div key={s.id} data-shape-id={s.id} className={s.hover || s.active ? stateClass(s.id) : undefined} style={style(s)}>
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
    case 'input':
      return <InputBody shape={s} />;
    default:
      // rect, ellipse: their box is the shape
      return null;
  }
}

/** An input shape: a real input where the widget is edited, else its value (or placeholder) as text. */
function InputBody({ shape: s }: { shape: Shape }) {
  const inputs = useContext(DrawingInputsContext);
  const style: CSSProperties = {
    width: '100%',
    height: '100%',
    padding: '0 8px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: { left: 'flex-start', center: 'center', right: 'flex-end' }[s.align ?? 'left'],
    color: css(s.color),
    fontSize: s.fontSize ?? 14,
    fontWeight: s.fontWeight ?? 400,
    textAlign: s.align ?? 'left',
    background: 'transparent',
    border: 0,
    outline: 'none',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  };
  const control = inputs?.control && s.bind ? inputs.control(s.bind) : null;
  if (control) {
    // The field's own control fills the drawn box; the box keeps its look around it.
    return <div className="flex size-full items-center *:w-full *:min-w-0">{control}</div>;
  }
  if (inputs && s.bind && inputs.editable(s.bind)) {
    return (
      <input
        aria-label={s.placeholder || s.name}
        placeholder={s.placeholder}
        value={inputs.value(s.bind)}
        onChange={(e) => inputs.set(s.bind!, e.target.value)}
        className="rounded-[inherit] focus:ring-2 focus:ring-brand"
        style={style}
      />
    );
  }
  const text = s.text ?? (s.bind ? `{{${s.bind}}}` : '');
  return <div style={{ ...style, opacity: text ? 1 : 0.5 }}>{text || s.placeholder}</div>;
}

/** The frame itself: its size, background, corners and shadow, holding the shapes. */
export function DrawingFrame({ drawing, shapes, width, children, editing }: { drawing: Drawing; shapes: Shape[]; width?: number | string; children?: React.ReactNode; editing?: string | null }) {
  const frameClass = `dwf-${useId().replace(/[^\w-]/g, '_')}`;
  const selected = useContext(DrawingSelectedContext);
  // Hover, pressed and selected looks are CSS (:hover, :active, [data-selected]), over the inline styles.
  const states = useMemo(() => {
    let css = statesCss(shapes, frameClass);
    if (drawing.hover || drawing.active || drawing.selected) {
      css += `.${frameClass}{transition:background-color .15s,opacity .15s,box-shadow .15s}`;
    }
    if (drawing.hover || drawing.active) css += `.${frameClass}{cursor:pointer}`;
    css += stateRules(`.${frameClass}[data-selected]`, drawing.selected, 'drawing');
    css += stateRules(`.${frameClass}:hover`, drawing.hover, 'drawing') + stateRules(`.${frameClass}:active`, drawing.active, 'drawing');
    return css;
  }, [shapes, drawing.hover, drawing.active, drawing.selected, frameClass]);
  return (
    <div
      className={frameClass}
      data-selected={selected || undefined}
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
      {states && <style>{states}</style>}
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

/** Input shapes show their setting's value (as the widget got it). */
function withInputValues(s: Shape, settings: Record<string, unknown>): Shape {
  const out: Shape = s.type === 'input' && s.bind ? { ...s, text: settings[s.bind] == null ? '' : String(settings[s.bind]) } : s;
  return out.children ? { ...out, children: out.children.map((c) => withInputValues(c, settings)) } : out;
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
    return laid.map((s) => withInputValues(fillShape(s, fill), settings));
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
