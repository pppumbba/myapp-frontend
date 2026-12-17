/**
 * Drawn widgets: a frame of shapes drawn in the drawing editor, kept in the widget's template
 * meta as json_config.drawing. Shapes inside a frame or group are placed relative to it.
 * When the page column is wider or narrower than the frame, each top-level shape follows its
 * horizontal constraint; a frame's children follow theirs when the frame is resized.
 */

export type ShapeType = 'frame' | 'rect' | 'ellipse' | 'line' | 'text' | 'image' | 'icon' | 'input' | 'group';

/** How a shape follows its parent's size on one axis (Figma's constraints). */
export type Constraint = 'start' | 'end' | 'center' | 'stretch' | 'scale';

export type ShadowSize = 'none' | 'sm' | 'md' | 'lg';

/**
 * A look over the shape's own while the pointer is on it (hover), it's pressed (active) or its
 * widget is the selected one in a list (selected): only what's set changes. fill is the box's colour (text and icons: their colour).
 */
export interface ShapeState {
  fill?: string;
  stroke?: string;
  /** 0..1 */
  opacity?: number;
  shadow?: ShadowSize;
}

export interface Shape {
  id: string;
  type: ShapeType;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Degrees, clockwise. Frames and groups don't turn. */
  rotation?: number;
  hidden?: boolean;
  /** Can't be picked on the canvas (still in the layers list). */
  locked?: boolean;
  /** 0..1 */
  opacity?: number;
  /** Fill colour; for text and icons, their colour. May hold {{key}} or {field}. */
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  radius?: number;
  shadow?: ShadowSize;
  /** Horizontal and vertical constraints; start (left/top) when not set. */
  ch?: Constraint;
  cv?: Constraint;
  // text
  text?: string;
  fontSize?: number;
  fontWeight?: number;
  align?: 'left' | 'center' | 'right';
  valign?: 'top' | 'middle' | 'bottom';
  lineHeight?: number;
  mono?: boolean;
  /** One line; what doesn't fit ends in … */
  truncate?: boolean;
  // image
  src?: string;
  fit?: 'cover' | 'contain';
  // icon: a name from the menu icons
  icon?: string;
  // input: a box to type in. bind is the widget setting it shows and, where the widget is
  // edited (a line's card in its Edit modal), changes; color is its text's colour (fill: its box).
  bind?: string;
  placeholder?: string;
  color?: string;
  hover?: ShapeState;
  active?: ShapeState;
  /** While the widget is the selected one (a grid's picked row drawn as this widget). */
  selected?: ShapeState;
  /** frame: hide what sticks out past its edges. */
  clip?: boolean;
  /** frame and group */
  children?: Shape[];
}

/** Where a drawn widget's record comes from, for {field} placeholders. */
export interface DrawingSource {
  /** A grid; its filters and permissions apply. */
  meta_id?: number | null;
  /** The widget setting that holds the record's id; without it, the grid's first record. */
  record_setting?: string;
  sort?: string;
  dir?: 'asc' | 'desc';
  /** The record shown while drawing (the editor's preview), when no setting picks one. */
  sample_id?: string;
}

export interface Drawing {
  w: number;
  h: number;
  fill?: string;
  radius?: number;
  shadow?: ShadowSize;
  clip?: boolean;
  /** The whole widget's look while hovered, pressed or selected (its background, shadow, opacity). */
  hover?: ShapeState;
  active?: ShapeState;
  selected?: ShapeState;
  shapes: Shape[];
  source?: DrawingSource;
}

export const EMPTY_DRAWING: Drawing = { w: 320, h: 200, shapes: [] };

export const isContainer = (s: Shape) => s.type === 'frame' || s.type === 'group';
/** Frames and groups don't turn: only leaf shapes. */
export const canRotate = (s: Shape) => !isContainer(s);

export function asDrawing(value: unknown): Drawing {
  const d = (value && typeof value === 'object' ? value : {}) as Partial<Drawing>;
  return {
    ...d,
    w: Number(d.w) > 0 ? Number(d.w) : EMPTY_DRAWING.w,
    h: Number(d.h) > 0 ? Number(d.h) : EMPTY_DRAWING.h,
    shapes: Array.isArray(d.shapes) ? d.shapes : [],
  };
}

export const newId = () => Math.random().toString(36).slice(2, 10);

/** Colours of the app's theme: they follow light, dark and theme metas. */
export const COLOR_TOKENS: { label: string; value: string }[] = [
  { label: 'Brand', value: 'var(--color-bg-brand-solid)' },
  { label: 'Brand tint', value: 'var(--color-bg-brand-secondary)' },
  { label: 'Text', value: 'var(--color-text-primary)' },
  { label: 'Muted text', value: 'var(--color-text-tertiary)' },
  { label: 'White', value: 'var(--color-text-white)' },
  { label: 'Surface', value: 'var(--color-bg-primary)' },
  { label: 'Subtle', value: 'var(--color-bg-secondary)' },
  { label: 'Border', value: 'var(--color-border-secondary)' },
  { label: 'Success', value: 'var(--color-fg-success-primary)' },
  { label: 'Warning', value: 'var(--color-fg-warning-primary)' },
  { label: 'Error', value: 'var(--color-fg-error-primary)' },
];

export const SHADOWS: Record<ShadowSize, string> = {
  none: 'none',
  sm: '0 1px 3px rgb(16 24 40 / 0.10), 0 1px 2px rgb(16 24 40 / 0.06)',
  md: '0 4px 8px -2px rgb(16 24 40 / 0.10), 0 2px 4px -2px rgb(16 24 40 / 0.06)',
  lg: '0 12px 16px -4px rgb(16 24 40 / 0.08), 0 4px 6px -2px rgb(16 24 40 / 0.03)',
};

/** A new shape of a type, as the tools draw it. */
export function makeShape(type: ShapeType, box: { x: number; y: number; w: number; h: number }, count: number): Shape {
  const name = `${type.charAt(0).toUpperCase()}${type.slice(1)} ${count}`;
  const base: Shape = { id: newId(), type, name, ...box };
  switch (type) {
    case 'frame':
      return { ...base, fill: 'var(--color-bg-primary)', radius: 12, clip: true, children: [] };
    case 'rect':
      return { ...base, fill: 'var(--color-bg-secondary)', radius: 8 };
    case 'ellipse':
      return { ...base, fill: 'var(--color-bg-brand-solid)' };
    case 'line':
      return { ...base, stroke: 'var(--color-border-secondary)', strokeWidth: 2 };
    case 'text':
      return { ...base, text: 'Text', fontSize: 14, fontWeight: 400, fill: 'var(--color-text-primary)', lineHeight: 1.4, valign: 'top' };
    case 'image':
      return { ...base, src: '', fit: 'cover', radius: 8, fill: 'var(--color-bg-tertiary)' };
    case 'icon':
      return { ...base, icon: 'star', fill: 'var(--color-fg-brand-primary, var(--color-bg-brand-solid))' };
    case 'input':
      return { ...base, bind: '', placeholder: '', fill: 'var(--color-bg-primary)', stroke: 'var(--color-border-primary)', strokeWidth: 1, radius: 8, fontSize: 14, fontWeight: 400, color: 'var(--color-text-primary)', align: 'left' };
    case 'group':
      return { ...base, children: [] };
  }
}

/** One axis: where a child goes and how big it gets when its parent goes from `from` to `to`. */
function axis(c: Constraint | undefined, pos: number, size: number, from: number, to: number): [number, number] {
  const d = to - from;
  switch (c) {
    case 'end':
      return [pos + d, size];
    case 'center':
      return [pos + d / 2, size];
    case 'stretch':
      return [pos, Math.max(1, size + d)];
    case 'scale':
      return from > 0 ? [(pos * to) / from, Math.max(1, (size * to) / from)] : [pos, size];
    default:
      return [pos, size];
  }
}

/**
 * The shape in a new box. A frame's children follow their constraints; a group's children
 * scale with it, as in Figma.
 */
export function resizeShape(s: Shape, box: { x: number; y: number; w: number; h: number }): Shape {
  const next = { ...s, ...box };
  if (!s.children?.length || (box.w === s.w && box.h === s.h)) return next;
  next.children = s.children.map((c) => {
    const ch = s.type === 'group' ? 'scale' : c.ch;
    const cv = s.type === 'group' ? 'scale' : c.cv;
    const [x, w] = axis(ch, c.x, c.w, s.w, box.w);
    const [y, h] = axis(cv, c.y, c.h, s.h, box.h);
    return resizeShape(c, { x, y, w, h });
  });
  return next;
}

/** The top-level shapes laid out for a width other than the drawn one (the height stays). */
export function layoutForWidth(d: Drawing, width: number): Shape[] {
  if (!width || Math.abs(width - d.w) < 0.5) return d.shapes;
  return d.shapes.map((s) => {
    const [x, w] = axis(s.ch, s.x, s.w, d.w, width);
    return resizeShape(s, { x, y: s.y, w, h: s.h });
  });
}

/** Every shape, depth first, with its parent's id. */
export function walk(shapes: Shape[], fn: (s: Shape, parent: Shape | null) => void, parent: Shape | null = null) {
  for (const s of shapes) {
    fn(s, parent);
    if (s.children) walk(s.children, fn, s);
  }
}

export function findShape(shapes: Shape[], id: string): Shape | null {
  let found: Shape | null = null;
  walk(shapes, (s) => {
    if (s.id === id) found = s;
  });
  return found;
}

/** The ids from the top down to the shape (its own last); empty when it isn't there. */
export function pathTo(shapes: Shape[], id: string, trail: string[] = []): string[] {
  for (const s of shapes) {
    if (s.id === id) return [...trail, s.id];
    if (s.children) {
      const p = pathTo(s.children, id, [...trail, s.id]);
      if (p.length) return p;
    }
  }
  return [];
}

export function parentOf(shapes: Shape[], id: string): Shape | null {
  const p = pathTo(shapes, id);
  return p.length > 1 ? findShape(shapes, p[p.length - 2]) : null;
}

/** Where a shape's parent starts on the frame: the sum of its containers' positions. */
export function offsetOf(shapes: Shape[], id: string): { x: number; y: number } {
  const p = pathTo(shapes, id);
  let x = 0;
  let y = 0;
  for (const pid of p.slice(0, -1)) {
    const s = findShape(shapes, pid);
    if (s) {
      x += s.x;
      y += s.y;
    }
  }
  return { x, y };
}

/** A shape's box on the frame (before rotation). */
export function absBox(shapes: Shape[], s: Shape) {
  const o = offsetOf(shapes, s.id);
  return { x: o.x + s.x, y: o.y + s.y, w: s.w, h: s.h };
}

/** Every shape changed by fn (fn returns it as it should be, or null to remove it). */
export function mapShapes(shapes: Shape[], fn: (s: Shape) => Shape | null): Shape[] {
  const out: Shape[] = [];
  for (const s of shapes) {
    const next = fn(s);
    if (!next) continue;
    out.push(next.children ? { ...next, children: mapShapes(next.children, fn) } : next);
  }
  return out;
}

export function updateShape(shapes: Shape[], id: string, patch: Partial<Shape> | ((s: Shape) => Shape)): Shape[] {
  return mapShapes(shapes, (s) => (s.id === id ? (typeof patch === 'function' ? patch(s) : { ...s, ...patch }) : s));
}

export function removeShapes(shapes: Shape[], ids: Set<string>): Shape[] {
  return mapShapes(shapes, (s) => (ids.has(s.id) ? null : s));
}

/** Adds shapes at the end (on top) of a container, or of the frame when parentId is null. */
export function insertShapes(shapes: Shape[], parentId: string | null, add: Shape[], index?: number): Shape[] {
  const put = (list: Shape[]) => {
    const copy = [...list];
    copy.splice(index ?? copy.length, 0, ...add);
    return copy;
  };
  if (!parentId) return put(shapes);
  return mapShapes(shapes, (s) => (s.id === parentId ? { ...s, children: put(s.children ?? []) } : s));
}

/** The list a shape sits in (its siblings, itself included). */
export function siblingsOf(shapes: Shape[], id: string): Shape[] {
  return parentOf(shapes, id)?.children ?? shapes;
}

/** A copy with new ids all the way down. */
export function cloneShape(s: Shape): Shape {
  return { ...s, id: newId(), children: s.children?.map(cloneShape) };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The box around a shape once turned (its axis-aligned bounds). */
export function rotatedBounds(b: Box, deg = 0): Box {
  if (!deg) return b;
  const r = (deg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(r));
  const sin = Math.abs(Math.sin(r));
  const w = b.w * cos + b.h * sin;
  const h = b.w * sin + b.h * cos;
  return { x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - h / 2, w, h };
}

export function unionBox(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  const x1 = Math.min(...boxes.map((b) => b.x));
  const y1 = Math.min(...boxes.map((b) => b.y));
  const x2 = Math.max(...boxes.map((b) => b.x + b.w));
  const y2 = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/**
 * Text with its placeholders filled: {{key}} from the widget's settings, then {field} from
 * the record (as the record shows it).
 */
export function fillPlaceholders(text: string, settings: Record<string, unknown>, field: (name: string) => string | null): string {
  const withSettings = text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => {
    const v = settings[key];
    return v == null ? '' : String(v);
  });
  return withSettings.replace(/\{\s*(\w+)\s*\}/g, (all, name: string) => field(name) ?? all);
}

/** Every string on a shape (text, colours, picture) with its placeholders filled. */
export function fillShape(s: Shape, fill: (text: string) => string): Shape {
  const out: Shape = { ...s };
  for (const key of ['text', 'fill', 'stroke', 'src', 'icon', 'placeholder', 'color'] as const) {
    if (typeof s[key] === 'string' && s[key]!.includes('{')) out[key] = fill(s[key]!);
  }
  if (s.children) out.children = s.children.map((c) => fillShape(c, fill));
  return out;
}
