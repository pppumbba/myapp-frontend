import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  absBox,
  canRotate,
  findShape,
  insertShapes,
  makeShape,
  newId,
  offsetOf,
  pathTo,
  resizeShape,
  rotatedBounds,
  unionBox,
  updateShape,
  walk,
  type Box,
  type Drawing,
  type Shape,
  type ShapeType,
} from '../../lib/drawing';
import { DrawingFrame } from '../../render/DrawingView';
import { t } from '@/i18n';

export type Tool = 'select' | 'hand' | ShapeType;

export interface View {
  zoom: number;
  x: number;
  y: number;
}

type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const CURSORS: Record<Handle, string> = { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize' };

/** What a click without dragging draws, by tool. */
const DEFAULT_SIZE: Partial<Record<ShapeType, [number, number]>> = {
  frame: [240, 160],
  rect: [120, 80],
  ellipse: [80, 80],
  line: [120, 8],
  text: [160, 24],
  image: [160, 120],
  icon: [32, 32],
};

/** How near (on screen) a moving edge jumps to another. */
const SNAP_PX = 6;

type Drag =
  | { kind: 'move'; start: Pt; base: Drawing; ids: string[]; box: Box; moved: boolean }
  | { kind: 'resize'; start: Pt; base: Drawing; ids: string[]; handle: Handle; box: Box; rotation: number; single: boolean }
  | { kind: 'rotate'; base: Drawing; id: string; center: Pt }
  | { kind: 'create'; start: Pt; base: Drawing; type: ShapeType; parentId: string | null; id: string | null }
  | { kind: 'marquee'; start: Pt; add: string[] }
  | { kind: 'pan'; start: Pt; view: View }
  | { kind: 'frame'; start: Pt; base: Drawing; edge: 'e' | 's' | 'se'; ignore: boolean };

interface Pt {
  x: number;
  y: number;
}

interface Guide {
  axis: 'x' | 'y';
  at: number;
}

const rad = (deg: number) => (deg * Math.PI) / 180;
const rotate = (p: Pt, deg: number): Pt => {
  const r = rad(deg);
  return { x: p.x * Math.cos(r) - p.y * Math.sin(r), y: p.x * Math.sin(r) + p.y * Math.cos(r) };
};

/**
 * The drawing editor's canvas: the frame at the doc's origin, panned and zoomed by `view`.
 * Clicking picks a shape (a group as a whole until it's entered with a double-click), dragging
 * moves it, the handles resize and turn it, and edges snap to the frame and other shapes.
 * Shape tools draw a new shape by dragging (or a click for its usual size).
 */
export function DrawingCanvas({
  doc,
  shown,
  selection,
  onSelect,
  tool,
  onTool,
  view,
  onView,
  entered,
  onEnter,
  editingText,
  onEditText,
  begin,
  preview,
  end,
  commit,
  spaceDown,
}: {
  doc: Drawing;
  /** The shapes as drawn (with placeholders filled in when previewing data). */
  shown: Shape[];
  selection: string[];
  onSelect: (ids: string[]) => void;
  tool: Tool;
  onTool: (tool: Tool) => void;
  view: View;
  onView: (view: View) => void;
  entered: string | null;
  onEnter: (id: string | null) => void;
  editingText: string | null;
  onEditText: (id: string | null) => void;
  begin: () => void;
  preview: (next: Drawing) => void;
  end: () => void;
  commit: (next: Drawing, key?: string) => void;
  spaceDown: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [marquee, setMarquee] = useState<Box | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [hover, setHover] = useState<string | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  /** A point on screen as a point on the frame. */
  const toDoc = (e: { clientX: number; clientY: number }): Pt => {
    const r = ref.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - view.x) / view.zoom, y: (e.clientY - r.top - view.y) / view.zoom };
  };

  // Wheel: scroll pans, Ctrl/⌘ (or a pinch) zooms around the pointer.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = viewRef.current;
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect();
        const px = e.clientX - r.left;
        const py = e.clientY - r.top;
        const zoom = Math.min(16, Math.max(0.1, v.zoom * Math.exp(-e.deltaY * 0.01)));
        onView({ zoom, x: px - ((px - v.x) * zoom) / v.zoom, y: py - ((py - v.y) * zoom) / v.zoom });
      } else {
        onView({ ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey ? 0 : e.deltaY) });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [onView]);

  const enteredPath = useMemo(() => (entered ? pathTo(doc.shapes, entered) : []), [doc.shapes, entered]);

  /** What a click on a shape picks: the group around it until that group is entered. Locked: nothing. */
  const pickable = (leafId: string, within = enteredPath): string | null => {
    const path = pathTo(doc.shapes, leafId);
    for (let i = 0; i < path.length; i++) {
      const s = findShape(doc.shapes, path[i]);
      if (!s || s.locked) return null;
      if (s.type === 'group' && !within.includes(s.id)) return s.id;
      if (i === path.length - 1) return s.id;
    }
    return null;
  };

  const shapeAt = (target: EventTarget | null) => (target as HTMLElement | null)?.closest?.('[data-shape-id]')?.getAttribute('data-shape-id') ?? null;

  /** The box around the selected shapes on the frame (turned shapes by their bounds). */
  const boxOf = (shapes: Shape[], ids: string[]): Box | null =>
    unionBox(
      ids
        .map((id) => findShape(shapes, id))
        .filter((s): s is Shape => !!s)
        .map((s) => rotatedBounds(absBox(shapes, s), s.rotation)),
    );

  /** Edges other shapes and the frame offer to snap to, leaving out the moving ones. */
  const snapLines = (skip: string[]) => {
    const xs = [0, doc.w / 2, doc.w];
    const ys = [0, doc.h / 2, doc.h];
    const skipAll = new Set<string>();
    for (const id of skip) {
      const s = findShape(doc.shapes, id);
      if (s) walk([s], (c) => skipAll.add(c.id));
    }
    walk(doc.shapes, (s) => {
      if (skipAll.has(s.id) || s.hidden) return;
      const b = rotatedBounds(absBox(doc.shapes, s), s.rotation);
      xs.push(b.x, b.x + b.w / 2, b.x + b.w);
      ys.push(b.y, b.y + b.h / 2, b.y + b.h);
    });
    return { xs, ys };
  };

  /** The nearest line within reach of any of the values: how far to move, and where the guide goes. */
  const nearest = (values: number[], lines: number[]): { d: number; at: number } | null => {
    const reach = SNAP_PX / view.zoom;
    let best: { d: number; at: number } | null = null;
    for (const v of values) {
      for (const l of lines) {
        const d = l - v;
        if (Math.abs(d) <= reach && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: l };
      }
    }
    return best;
  };

  /** The topmost frame (on the top level) under a point, for drawing into it. */
  const frameAt = (p: Pt): string | null => {
    for (let i = doc.shapes.length - 1; i >= 0; i--) {
      const s = doc.shapes[i];
      if (s.type === 'frame' && !s.hidden && !s.locked && p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h) return s.id;
    }
    return null;
  };

  function onPointerDown(e: ReactPointerEvent) {
    if (e.button === 2) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const p = toDoc(e);
    const handle = (e.target as HTMLElement).closest('[data-handle]')?.getAttribute('data-handle');

    if (e.button === 1 || tool === 'hand' || spaceDown) {
      drag.current = { kind: 'pan', start: { x: e.clientX, y: e.clientY }, view };
      return;
    }
    if (editingText) onEditText(null);

    if (handle === 'rotate' && selection.length === 1) {
      const s = findShape(doc.shapes, selection[0])!;
      const b = absBox(doc.shapes, s);
      begin();
      drag.current = { kind: 'rotate', base: doc, id: s.id, center: { x: b.x + b.w / 2, y: b.y + b.h / 2 } };
      return;
    }
    if (handle?.startsWith('frame-')) {
      begin();
      drag.current = { kind: 'frame', start: p, base: doc, edge: handle.slice(6) as 'e' | 's' | 'se', ignore: e.ctrlKey || e.metaKey };
      return;
    }
    if (handle && selection.length) {
      const single = selection.length === 1 ? findShape(doc.shapes, selection[0]) : null;
      const box = single ? absBox(doc.shapes, single) : boxOf(doc.shapes, selection);
      if (!box) return;
      begin();
      drag.current = { kind: 'resize', start: p, base: doc, ids: selection, handle: handle as Handle, box, rotation: single?.rotation ?? 0, single: !!single };
      return;
    }

    if (tool !== 'select') {
      const parentId = frameAt(p);
      begin();
      drag.current = { kind: 'create', start: p, base: doc, type: tool, parentId, id: null };
      return;
    }

    const leaf = shapeAt(e.target);
    const picked = leaf ? pickable(leaf) : null;
    if (picked) {
      let ids = selection;
      if (e.shiftKey) ids = selection.includes(picked) ? selection.filter((i) => i !== picked) : [...selection, picked];
      else if (!selection.includes(picked)) ids = [picked];
      onSelect(ids);
      // Leave a group by picking something outside it.
      if (entered && !pathTo(doc.shapes, picked).includes(entered)) onEnter(null);
      const box = boxOf(doc.shapes, ids);
      if (box && ids.includes(picked)) {
        begin();
        drag.current = { kind: 'move', start: p, base: doc, ids, box, moved: false };
      }
      return;
    }
    if (!e.shiftKey) {
      onSelect([]);
      onEnter(null);
    }
    drag.current = { kind: 'marquee', start: p, add: e.shiftKey ? selection : [] };
  }

  function onPointerMove(e: ReactPointerEvent) {
    const d = drag.current;
    if (!d) {
      if (tool === 'select') {
        const leaf = shapeAt(e.target);
        setHover(leaf ? pickable(leaf) : null);
      }
      return;
    }
    const p = toDoc(e);
    switch (d.kind) {
      case 'pan':
        onView({ ...d.view, x: d.view.x + e.clientX - d.start.x, y: d.view.y + e.clientY - d.start.y });
        return;

      case 'move': {
        let dx = p.x - d.start.x;
        let dy = p.y - d.start.y;
        // Shift: only across or only down.
        if (e.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        if (!d.moved && Math.hypot(dx, dy) * view.zoom < 3) return;
        d.moved = true;
        const g: Guide[] = [];
        if (!e.altKey) {
          const { xs, ys } = snapLines(d.ids);
          const b = d.box;
          const sx = nearest([b.x + dx, b.x + dx + b.w / 2, b.x + dx + b.w], xs);
          const sy = nearest([b.y + dy, b.y + dy + b.h / 2, b.y + dy + b.h], ys);
          if (sx) {
            dx += sx.d;
            g.push({ axis: 'x', at: sx.at });
          }
          if (sy) {
            dy += sy.d;
            g.push({ axis: 'y', at: sy.at });
          }
        }
        setGuides(g);
        let shapes = d.base.shapes;
        for (const id of d.ids) shapes = updateShape(shapes, id, (s) => ({ ...s, x: round(s.x + dx), y: round(s.y + dy) }));
        preview({ ...d.base, shapes });
        return;
      }

      case 'resize': {
        const next = resizeBox(d, p, e.shiftKey, e.altKey);
        // Snap the moving edges (unturned shapes only).
        const g: Guide[] = [];
        if (!d.rotation && !e.altKey) {
          const { xs, ys } = snapLines(d.ids);
          if (d.handle.includes('e') || d.handle.includes('w')) {
            const edge = d.handle.includes('e') ? next.x + next.w : next.x;
            const s = nearest([edge], xs);
            if (s) {
              if (d.handle.includes('e')) next.w += s.d;
              else {
                next.x += s.d;
                next.w -= s.d;
              }
              g.push({ axis: 'x', at: s.at });
            }
          }
          if (d.handle.includes('n') || d.handle.includes('s')) {
            const edge = d.handle.includes('s') ? next.y + next.h : next.y;
            const s = nearest([edge], ys);
            if (s) {
              if (d.handle.includes('s')) next.h += s.d;
              else {
                next.y += s.d;
                next.h -= s.d;
              }
              g.push({ axis: 'y', at: s.at });
            }
          }
        }
        setGuides(g);
        preview({ ...d.base, shapes: applyBox(d, next) });
        return;
      }

      case 'rotate': {
        let deg = (Math.atan2(p.y - d.center.y, p.x - d.center.x) * 180) / Math.PI + 90;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15;
        deg = ((Math.round(deg) % 360) + 360) % 360;
        preview({ ...d.base, shapes: updateShape(d.base.shapes, d.id, { rotation: deg }) });
        return;
      }

      case 'frame': {
        const w = d.edge.includes('e') ? Math.max(20, round(d.base.w + p.x - d.start.x)) : d.base.w;
        const h = d.edge.includes('s') ? Math.max(20, round(d.base.h + p.y - d.start.y)) : d.base.h;
        // The shapes follow their constraints, as on a wider or narrower page (Ctrl/⌘: they stay put).
        const ignore = d.ignore || e.ctrlKey || e.metaKey;
        const shapes = ignore ? d.base.shapes : resizeShape({ id: '', type: 'frame', name: '', x: 0, y: 0, w: d.base.w, h: d.base.h, children: d.base.shapes }, { x: 0, y: 0, w, h }).children!;
        preview({ ...d.base, w, h, shapes });
        return;
      }

      case 'create': {
        if (!d.id && Math.hypot(p.x - d.start.x, p.y - d.start.y) * view.zoom < 3) return;
        const b = createBox(d, p, e.shiftKey);
        const parent = d.parentId ? absBox(d.base.shapes, findShape(d.base.shapes, d.parentId)!) : { x: 0, y: 0 };
        const rel = { x: round(b.x - parent.x), y: round(b.y - parent.y), w: b.w, h: b.h };
        if (!d.id) {
          d.id = newId();
          onSelect([d.id]);
        }
        preview({ ...d.base, shapes: withDrawn(d, rel, b.rotation) });
        return;
      }

      case 'marquee': {
        const b = { x: Math.min(d.start.x, p.x), y: Math.min(d.start.y, p.y), w: Math.abs(p.x - d.start.x), h: Math.abs(p.y - d.start.y) };
        setMarquee(b);
        const scope = entered ? (findShape(doc.shapes, entered)?.children ?? []) : doc.shapes;
        const hit = scope
          .filter((s) => !s.hidden && !s.locked)
          .filter((s) => {
            const r = rotatedBounds(absBox(doc.shapes, s), s.rotation);
            return r.x < b.x + b.w && r.x + r.w > b.x && r.y < b.y + b.h && r.y + r.h > b.y;
          })
          .map((s) => s.id);
        onSelect([...new Set([...d.add, ...hit])]);
        return;
      }
    }
  }

  function onPointerUp(e: ReactPointerEvent) {
    const d = drag.current;
    drag.current = null;
    setGuides([]);
    setMarquee(null);
    if (!d) return;
    if (d.kind === 'create') {
      if (!d.id) {
        // A click: the tool's usual size, centred where it was clicked.
        const [w, h] = DEFAULT_SIZE[d.type] ?? [100, 100];
        const parent = d.parentId ? absBox(d.base.shapes, findShape(d.base.shapes, d.parentId)!) : { x: 0, y: 0 };
        const shape = makeShape(d.type, { x: round(d.start.x - w / 2 - parent.x), y: round(d.start.y - h / 2 - parent.y), w, h }, countOf(d.base, d.type) + 1);
        commit({ ...d.base, shapes: insertShapes(d.base.shapes, d.parentId, [shape]) });
        onSelect([shape.id]);
        if (d.type === 'text') onEditText(shape.id);
      } else {
        end();
        if (d.type === 'text') onEditText(d.id);
      }
      // Back to picking after drawing one, as in Figma.
      onTool('select');
      return;
    }
    if (d.kind === 'move' || d.kind === 'resize' || d.kind === 'rotate' || d.kind === 'frame') end();
    void e;
  }

  function onDoubleClick(e: React.MouseEvent) {
    if (tool !== 'select') return;
    const leaf = shapeAt(e.target);
    if (!leaf) return;
    const picked = pickable(leaf);
    if (!picked) return;
    const s = findShape(doc.shapes, picked);
    if (s?.type === 'group') {
      // Into the group: pick the shape under the pointer inside it.
      onEnter(s.id);
      const inner = pickable(leaf, [...pathTo(doc.shapes, s.id)]);
      if (inner) onSelect([inner]);
    } else if (s?.type === 'text') {
      onEditText(s.id);
    }
  }

  // ----- helpers that need the drag state -----

  function resizeBox(d: Extract<Drag, { kind: 'resize' }>, p: Pt, keepRatio: boolean, fromCenter: boolean): Box {
    const b0 = d.box;
    const delta = rotate({ x: p.x - d.start.x, y: p.y - d.start.y }, -d.rotation);
    const hx = d.handle.includes('e') ? 1 : d.handle.includes('w') ? -1 : 0;
    const hy = d.handle.includes('s') ? 1 : d.handle.includes('n') ? -1 : 0;
    const grow = fromCenter ? 2 : 1;
    let w = Math.max(1, b0.w + hx * delta.x * grow);
    let h = Math.max(1, b0.h + hy * delta.y * grow);
    if (keepRatio && b0.w && b0.h) {
      const ratio = b0.w / b0.h;
      if (!hy) h = w / ratio;
      else if (!hx) w = h * ratio;
      else if (Math.abs(w / b0.w) > Math.abs(h / b0.h)) h = w / ratio;
      else w = h * ratio;
    }
    // The opposite handle (or the centre, with Alt) stays where it was.
    const c0 = { x: b0.x + b0.w / 2, y: b0.y + b0.h / 2 };
    const a0 = fromCenter ? { x: 0, y: 0 } : { x: (-hx * b0.w) / 2, y: (-hy * b0.h) / 2 };
    const a1 = fromCenter ? { x: 0, y: 0 } : { x: (-hx * w) / 2, y: (-hy * h) / 2 };
    const anchor = { x: c0.x + rotate(a0, d.rotation).x, y: c0.y + rotate(a0, d.rotation).y };
    const r1 = rotate(a1, d.rotation);
    const c1 = { x: anchor.x - r1.x, y: anchor.y - r1.y };
    return { x: c1.x - w / 2, y: c1.y - h / 2, w, h };
  }

  /** The selected shapes put into the new box: one shape takes it, several scale within it. */
  function applyBox(d: Extract<Drag, { kind: 'resize' }>, next: Box): Shape[] {
    let shapes = d.base.shapes;
    const b0 = d.box;
    for (const id of d.ids) {
      const s = findShape(d.base.shapes, id);
      if (!s) continue;
      const off = offsetOf(d.base.shapes, id);
      let abs: Box;
      if (d.single) abs = next;
      else {
        const sx = b0.w ? next.w / b0.w : 1;
        const sy = b0.h ? next.h / b0.h : 1;
        const a = absBox(d.base.shapes, s);
        abs = { x: next.x + (a.x - b0.x) * sx, y: next.y + (a.y - b0.y) * sy, w: Math.max(1, a.w * sx), h: Math.max(1, a.h * sy) };
      }
      shapes = updateShape(shapes, id, (cur) => resizeShape(cur, { x: round(abs.x - off.x), y: round(abs.y - off.y), w: round(abs.w), h: round(abs.h) }));
    }
    return shapes;
  }

  function createBox(d: Extract<Drag, { kind: 'create' }>, p: Pt, shift: boolean): Box & { rotation: number } {
    if (d.type === 'line') {
      let dx = p.x - d.start.x;
      let dy = p.y - d.start.y;
      let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (shift) {
        deg = Math.round(deg / 45) * 45;
        const len = Math.hypot(dx, dy);
        dx = len * Math.cos(rad(deg));
        dy = len * Math.sin(rad(deg));
      }
      const len = Math.max(1, Math.hypot(dx, dy));
      const cx = d.start.x + dx / 2;
      const cy = d.start.y + dy / 2;
      return { x: round(cx - len / 2), y: round(cy - 4), w: round(len), h: 8, rotation: Math.round(deg) };
    }
    let w = p.x - d.start.x;
    let h = p.y - d.start.y;
    if (shift) {
      const m = Math.max(Math.abs(w), Math.abs(h));
      w = Math.sign(w || 1) * m;
      h = Math.sign(h || 1) * m;
    }
    return { x: round(Math.min(d.start.x, d.start.x + w)), y: round(Math.min(d.start.y, d.start.y + h)), w: Math.max(1, round(Math.abs(w))), h: Math.max(1, round(Math.abs(h))), rotation: 0 };
  }

  /** The drawing as it was, with the shape being drawn at its newest box. */
  function withDrawn(d: Extract<Drag, { kind: 'create' }>, rel: Box, rotation: number): Shape[] {
    const shape = { ...makeShape(d.type, rel, countOf(d.base, d.type) + 1), id: d.id! };
    if (d.type === 'line') shape.rotation = rotation;
    return insertShapes(d.base.shapes, d.parentId, [shape]);
  }

  // ----- what goes over the shapes -----

  const selected = selection.map((id) => findShape(doc.shapes, id)).filter((s): s is Shape => !!s);
  const single = selected.length === 1 ? selected[0] : null;
  const z = view.zoom;
  const hoverShape = hover && !selection.includes(hover) ? findShape(doc.shapes, hover) : null;
  const editing = editingText ? findShape(doc.shapes, editingText) : null;

  const outline = (s: Shape, cls: string) => {
    const b = absBox(doc.shapes, s);
    return <div key={`o-${s.id}`} className={cls} style={{ position: 'absolute', left: b.x, top: b.y, width: b.w, height: b.h, transform: s.rotation ? `rotate(${s.rotation}deg)` : undefined, outline: `${1.5 / z}px solid var(--color-bg-brand-solid)`, pointerEvents: 'none' }} />;
  };

  const handleSize = 8 / z;
  const handlesFor = (b: Box, rotation: number, withRotate: boolean) => (
    <div style={{ position: 'absolute', left: b.x, top: b.y, width: b.w, height: b.h, transform: rotation ? `rotate(${rotation}deg)` : undefined, outline: `${1.5 / z}px solid var(--color-bg-brand-solid)`, pointerEvents: 'none' }}>
      {HANDLES.map((h) => {
        const left = h.includes('w') ? 0 : h.includes('e') ? b.w : b.w / 2;
        const top = h.includes('n') ? 0 : h.includes('s') ? b.h : b.h / 2;
        return (
          <div
            key={h}
            data-handle={h}
            aria-hidden="true"
            style={{ position: 'absolute', left: left - handleSize / 2, top: top - handleSize / 2, width: handleSize, height: handleSize, background: 'white', border: `${1 / z}px solid var(--color-bg-brand-solid)`, borderRadius: 2 / z, cursor: CURSORS[h], pointerEvents: 'auto' }}
          />
        );
      })}
      {withRotate && (
        <div
          data-handle="rotate"
          title={t('Turn (Shift: by 15°)')}
          style={{ position: 'absolute', left: b.w / 2 - handleSize / 2, top: -24 / z, width: handleSize, height: handleSize, background: 'white', border: `${1 / z}px solid var(--color-bg-brand-solid)`, borderRadius: '50%', cursor: 'grab', pointerEvents: 'auto' }}
        />
      )}
    </div>
  );

  const selBox = single ? absBox(doc.shapes, single) : boxOf(doc.shapes, selection);
  const cursor = spaceDown || tool === 'hand' ? 'grab' : tool === 'select' ? 'default' : tool === 'text' ? 'text' : 'crosshair';

  return (
    <div
      ref={ref}
      className="relative min-h-0 flex-1 touch-none overflow-hidden bg-secondary select-none"
      style={{ cursor, backgroundImage: 'radial-gradient(var(--color-border-secondary) 1px, transparent 1px)', backgroundSize: `${16 * z}px ${16 * z}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={() => setHover(null)}
      onDoubleClick={onDoubleClick}
      onContextMenu={(e) => e.preventDefault()}
      aria-label={t('Canvas')}
      role="application"
    >
      <div style={{ position: 'absolute', left: 0, top: 0, transform: `translate(${view.x}px, ${view.y}px) scale(${z})`, transformOrigin: '0 0' }}>
        <p className="pointer-events-none absolute text-xs whitespace-nowrap text-tertiary" style={{ left: 0, top: -20 / z, fontSize: 12 / z }}>
          {Math.round(doc.w)} × {Math.round(doc.h)}
        </p>
        {/* A see-through frame shows on white here, as in Figma; on a page it shows what's behind it. */}
        <div className="bg-primary shadow-xs" style={{ outline: `${1 / z}px solid var(--color-border-secondary)` }}>
          <DrawingFrame drawing={{ ...doc, clip: false }} shapes={shown} editing={editingText} />
        </div>

        {/* Frame size handles: drag to see the shapes follow their constraints (Ctrl/⌘: they stay). */}
        {!selection.length && tool === 'select' && (
          <>
            <div data-handle="frame-e" title={t('Drag to resize the frame (Ctrl: shapes stay put)')} style={{ position: 'absolute', left: doc.w - 3 / z, top: 0, width: 6 / z, height: doc.h, cursor: 'ew-resize' }} />
            <div data-handle="frame-s" title={t('Drag to resize the frame (Ctrl: shapes stay put)')} style={{ position: 'absolute', left: 0, top: doc.h - 3 / z, width: doc.w, height: 6 / z, cursor: 'ns-resize' }} />
            <div data-handle="frame-se" style={{ position: 'absolute', left: doc.w - handleSize / 2, top: doc.h - handleSize / 2, width: handleSize, height: handleSize, background: 'white', border: `${1 / z}px solid var(--color-border-primary)`, borderRadius: 2 / z, cursor: 'nwse-resize' }} />
          </>
        )}

        {hoverShape && !drag.current && outline(hoverShape, 'opacity-60')}
        {entered && (() => {
          const g = findShape(doc.shapes, entered);
          if (!g) return null;
          const b = absBox(doc.shapes, g);
          return <div style={{ position: 'absolute', left: b.x, top: b.y, width: b.w, height: b.h, outline: `${1 / z}px dashed var(--color-bg-brand-solid)`, pointerEvents: 'none' }} />;
        })()}
        {selected.length > 1 && selected.map((s) => outline(s, ''))}
        {selBox && !editing && handlesFor(selBox, single?.rotation ?? 0, !!single && canRotate(single))}
        {single && !editing && (
          <p className="pointer-events-none absolute rounded bg-brand-solid px-1 text-white" style={{ left: selBox!.x + selBox!.w / 2, top: selBox!.y + selBox!.h + 6 / z, fontSize: 11 / z, transform: 'translateX(-50%)', whiteSpace: 'nowrap' }}>
            {Math.round(single.w)} × {Math.round(single.h)}
          </p>
        )}

        {guides.map((g, i) =>
          g.axis === 'x' ? (
            <div key={i} style={{ position: 'absolute', left: g.at, top: -10000, width: 1 / z, height: 20000, background: 'var(--color-fg-error-primary)', pointerEvents: 'none' }} />
          ) : (
            <div key={i} style={{ position: 'absolute', top: g.at, left: -10000, height: 1 / z, width: 20000, background: 'var(--color-fg-error-primary)', pointerEvents: 'none' }} />
          ),
        )}
        {marquee && <div style={{ position: 'absolute', left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h, background: 'color-mix(in srgb, var(--color-bg-brand-solid) 10%, transparent)', outline: `${1 / z}px solid var(--color-bg-brand-solid)`, pointerEvents: 'none' }} />}

        {editing && <TextEditor key={editing.id} shape={editing} box={absBox(doc.shapes, editing)} onDone={(text) => {
          if (text !== editing.text) commit({ ...doc, shapes: updateShape(doc.shapes, editing.id, { text }) });
          onEditText(null);
        }} />}
      </div>
    </div>
  );
}

/** Typing a text shape's words in place; Esc or a click elsewhere keeps them. */
function TextEditor({ shape: s, box, onDone }: { shape: Shape; box: Box; onDone: (text: string) => void }) {
  const [text, setText] = useState(s.text ?? '');
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <textarea
      ref={ref}
      value={text}
      aria-label={t('Text')}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onDone(text)}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) onDone(text);
      }}
      style={{
        position: 'absolute',
        left: box.x,
        top: box.y,
        width: box.w,
        height: box.h,
        transform: s.rotation ? `rotate(${s.rotation}deg)` : undefined,
        resize: 'none',
        border: 'none',
        outline: '1px solid var(--color-bg-brand-solid)',
        background: 'transparent',
        padding: 0,
        margin: 0,
        overflow: 'hidden',
        color: s.fill,
        fontSize: s.fontSize ?? 14,
        fontWeight: s.fontWeight ?? 400,
        lineHeight: s.lineHeight ?? 1.4,
        textAlign: s.align ?? 'left',
        fontFamily: s.mono ? 'var(--font-mono, ui-monospace, monospace)' : 'inherit',
      }}
    />
  );
}

const round = (n: number) => Math.round(n);

/** How many shapes of a type there are, to name the next one. */
function countOf(d: Drawing, type: ShapeType): number {
  let n = 0;
  walk(d.shapes, (s) => {
    if (s.type === type) n++;
  });
  return n;
}

