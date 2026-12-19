import { shortcutKey } from '@/lib/shortcutKey';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useParams } from 'react-router-dom';
import { Database01, Figma, FlipBackward, FlipForward, Hand, Cursor01, ZoomIn, ZoomOut } from '@untitledui/icons';
import { useDesignConnected } from '../../components/DesignPickerModal';
import { FigmaImportModal } from './FigmaImportModal';
import { ApiError } from '../../lib/api';
import { metaApi, type Meta, type MetaOption } from '../../lib/metaApi';
import { pageApi, propValues, type Widget } from '../../lib/pageApi';
import {
  absBox,
  asDrawing,
  cloneShape,
  fillPlaceholders,
  fillShape,
  findShape,
  insertShapes,
  parentOf,
  pathTo,
  removeShapes,
  rotatedBounds,
  unionBox,
  updateShape,
  newId,
  type Drawing,
  type Shape,
} from '../../lib/drawing';
import { LogoMark } from '../../components/AppShell';
import { Alert } from '../../components/ui';
import { SaveButton } from '@/components/SaveButton';
import { Tooltip, TooltipTrigger } from '@/components/base/tooltip/tooltip';
import { clearDrawing, useDrawingRecord } from '../../render/DrawingView';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';
import { DrawingCanvas, type Tool, type View } from './DrawingCanvas';
import { usePendingSave } from '../metas/PendingSaves';
import { Inspector, LayersPanel, TYPE_ICONS } from './DrawingPanels';

import { SkeletonCanvas } from '@/components/Skeletons';
/** The tools, with their keys (as in Figma). */
const TOOLS: { tool: Tool; label: string; key: string; icon: FC<{ className?: string }> }[] = [
  { tool: 'select', label: 'Move', key: 'V', icon: Cursor01 },
  { tool: 'hand', label: 'Hand', key: 'H', icon: Hand },
  { tool: 'frame', label: 'Frame', key: 'F', icon: TYPE_ICONS.frame },
  { tool: 'rect', label: 'Rectangle', key: 'R', icon: TYPE_ICONS.rect },
  { tool: 'ellipse', label: 'Ellipse', key: 'O', icon: TYPE_ICONS.ellipse },
  { tool: 'line', label: 'Line', key: 'L', icon: TYPE_ICONS.line },
  { tool: 'text', label: 'Text', key: 'T', icon: TYPE_ICONS.text },
  { tool: 'image', label: 'Picture', key: 'I', icon: TYPE_ICONS.image },
  { tool: 'icon', label: 'Icon', key: 'K', icon: TYPE_ICONS.icon },
  { tool: 'input', label: 'Input', key: 'N', icon: TYPE_ICONS.input },
];

const HISTORY = 200;
const FrameIcon = TYPE_ICONS.frame;

/** Copied shapes, placed on the frame (their x/y counted from its corner). */
let clipboard: Shape[] = [];

const typing = (el: EventTarget | null) => {
  const e = el as HTMLElement | null;
  return !!e && (e.tagName === 'INPUT' || e.tagName === 'TEXTAREA' || e.tagName === 'SELECT' || e.isContentEditable || !!e.closest?.('.cm-editor'));
};

/**
 * Draw a widget, Figma style: frames, shapes, text, pictures and icons on a frame, with
 * layers, constraints, snapping and undo. It's kept in the widget's template meta
 * (json_config.drawing) when saved; nothing is saved until Save (or Ctrl+S).
 */
export default function DrawingEditorPage() {
  const { id } = useParams();
  return <DrawingEditor templateId={Number(id)} />;
}

/** The editor in a project tab: the project's right panel shows the properties, its Save saves. */
export interface DrawingEmbed {
  /** This tab is in front. */
  active: boolean;
  /** Where the properties go (the project's right panel). */
  propsHost: HTMLElement | null;
  /** Where the layers go (the project's left panel). */
  layersHost: HTMLElement | null;
  onPick: (picked: boolean) => void;
  onPartName?: (name: string | null) => void;
  /** Changes when the project asks to drop the selection. */
  unpick?: number;
  /** Told once loaded whether this is a drawing (the page shows its Layers tab then). */
  onDrawing?: (on: boolean) => void;
  /** Shown instead when the template holds no drawing (a composite's parts). */
  fallback?: ReactNode;
}

/** Keys the project page has its own meaning for, left to it while drawing. */
const leaveToPage = (e: KeyboardEvent) => {
  const mod = e.ctrlKey || e.metaKey;
  const k = shortcutKey(e);
  return (mod && k === 's') || e.altKey || /^F\d+$/.test(e.key) || (mod && !'zycxvdga=+-'.includes(k));
};

export function DrawingEditor({ templateId, embed }: { templateId: number; embed?: DrawingEmbed }) {
  const [isDrawing, setIsDrawing] = useState(true);
  // In a project tab: the frame itself picked (its size, look and data in the right panel).
  const [framePicked, setFramePicked] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [widget, setWidget] = useState<Widget | null>(null);
  const [options, setOptions] = useState<MetaOption[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [doc, setDoc] = useState<Drawing | null>(null);
  const [saved, setSaved] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [tool, setTool] = useState<Tool>('select');
  const [view, setView] = useState<View>({ zoom: 1, x: 80, y: 80 });
  const [entered, setEntered] = useState<string | null>(null);
  const [editingText, setEditingText] = useState<string | null>(null);
  const [withData, setWithData] = useState(false);
  const [figmaOpen, setFigmaOpen] = useState(false);
  const figmaConnected = useDesignConnected();
  const [spaceDown, setSpaceDown] = useState(false);

  // Undo: the drawings before each change. A change with a key (typing in a box) that repeats
  // the last one's key folds into it, so one Undo takes the whole edit back.
  const past = useRef<Drawing[]>([]);
  const future = useRef<Drawing[]>([]);
  const lastKey = useRef<{ key: string; at: number } | null>(null);
  const dragBase = useRef<Drawing | null>(null);
  const docRef = useRef(doc);
  docRef.current = doc;
  const [, setHistoryTick] = useState(0);

  useEffect(() => {
    let live = true;
    Promise.all([metaApi.get(templateId), pageApi.widgets(), metaApi.options()]).then(
      ([m, list, o]) => {
        if (!live) return;
        const d = asDrawing(m.json_config?.drawing);
        setIsDrawing(!!m.json_config?.drawing);
        setMeta(m);
        setWidget(list.find((w) => w.template_meta_id === templateId) ?? null);
        setOptions(o);
        setDoc(d);
        setSaved(JSON.stringify(d));
      },
      (err) => live && setError(err instanceof ApiError ? err.message : t('This drawing could not be loaded.')),
    );
    return () => {
      live = false;
    };
  }, [templateId]);

  const commit = useCallback((next: Drawing, key?: string) => {
    const cur = docRef.current;
    if (!cur) return;
    const now = Date.now();
    const fold = key && lastKey.current?.key === key && now - lastKey.current.at < 1500;
    if (!fold) {
      past.current = [...past.current.slice(-HISTORY), cur];
      future.current = [];
    }
    lastKey.current = key ? { key, at: now } : null;
    setDoc(next);
    setHistoryTick((n) => n + 1);
  }, []);
  const begin = useCallback(() => {
    dragBase.current = docRef.current;
  }, []);
  const preview = useCallback((next: Drawing) => setDoc(next), []);
  const end = useCallback(() => {
    const base = dragBase.current;
    dragBase.current = null;
    if (base && base !== docRef.current) {
      past.current = [...past.current.slice(-HISTORY), base];
      future.current = [];
      lastKey.current = null;
      setHistoryTick((n) => n + 1);
    }
  }, []);
  const undo = () => {
    const prev = past.current.pop();
    if (!prev || !doc) return;
    future.current.push(doc);
    lastKey.current = null;
    setDoc(prev);
    setSelection((sel) => sel.filter((i) => findShape(prev.shapes, i)));
    setHistoryTick((n) => n + 1);
  };
  const redo = () => {
    const next = future.current.pop();
    if (!next || !doc) return;
    past.current.push(doc);
    lastKey.current = null;
    setDoc(next);
    setSelection((sel) => sel.filter((i) => findShape(next.shapes, i)));
    setHistoryTick((n) => n + 1);
  };

  const dirty = !!doc && JSON.stringify(doc) !== saved;

  useEffect(() => {
    if (!dirty || embed) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  /** Writes the drawing; the project page runs it at its Save, together with the rest. */
  async function write() {
    const d = docRef.current;
    if (!d) return;
    await metaApi.update(templateId, { json_config_patch: { drawing: d } });
    clearDrawing(templateId);
    setSaved(JSON.stringify(d));
  }
  const holding = usePendingSave(`drawing:${templateId}`, !!embed && dirty, write, doc, { changed: 1 });

  async function save() {
    const d = docRef.current;
    if (!d || busy) return;
    setBusy(true);
    setError(null);
    try {
      await metaApi.update(templateId, { json_config_patch: { drawing: d } });
      clearDrawing(templateId);
      setSaved(JSON.stringify(d));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('The drawing could not be saved.'));
    } finally {
      setBusy(false);
    }
  }

  // ----- the canvas's size, for "fit" -----
  const stage = useRef<HTMLDivElement>(null);
  const fit = useCallback(() => {
    const el = stage.current;
    const d = docRef.current;
    if (!el || !d) return;
    const pad = 96;
    const zoom = Math.min(2, Math.max(0.1, Math.min((el.clientWidth - pad) / d.w, (el.clientHeight - pad) / d.h)));
    setView({ zoom, x: (el.clientWidth - d.w * zoom) / 2, y: (el.clientHeight - d.h * zoom) / 2 });
  }, []);
  const fitted = useRef(false);
  useLayoutEffect(() => {
    if (doc && !fitted.current) {
      fitted.current = true;
      fit();
    }
  }, [doc, fit]);
  const zoomBy = (f: number) => {
    const el = stage.current;
    const cx0 = (el?.clientWidth ?? 0) / 2;
    const cy0 = (el?.clientHeight ?? 0) / 2;
    setView((v) => {
      const zoom = Math.min(16, Math.max(0.1, v.zoom * f));
      return { zoom, x: cx0 - ((cx0 - v.x) * zoom) / v.zoom, y: cy0 - ((cy0 - v.y) * zoom) / v.zoom };
    });
  };

  // ----- editing commands -----
  const selected = (d: Drawing) => selection.map((i) => findShape(d.shapes, i)).filter((s): s is Shape => !!s);

  const remove = () => {
    if (!doc || !selection.length) return;
    commit({ ...doc, shapes: removeShapes(doc.shapes, new Set(selection)) });
    setSelection([]);
  };

  const copy = () => {
    if (!doc) return;
    clipboard = selected(doc).map((s) => {
      const a = absBox(doc.shapes, s);
      return { ...s, x: a.x, y: a.y };
    });
  };

  const paste = (offset = 10) => {
    if (!doc || !clipboard.length) return;
    // Into the one frame picked, else onto the frame (or the group being edited).
    const target = selection.length === 1 && findShape(doc.shapes, selection[0])?.type === 'frame' ? selection[0] : entered;
    const origin = target ? absBox(doc.shapes, findShape(doc.shapes, target)!) : { x: 0, y: 0 };
    const added = clipboard.map((s) => ({ ...cloneShape(s), x: s.x - origin.x + offset, y: s.y - origin.y + offset }));
    commit({ ...doc, shapes: insertShapes(doc.shapes, target, added) });
    setSelection(added.map((s) => s.id));
    clipboard = clipboard.map((s) => ({ ...s, x: s.x + offset, y: s.y + offset }));
  };

  const duplicate = () => {
    if (!doc || !selection.length) return;
    let shapes = doc.shapes;
    const ids: string[] = [];
    for (const s of selected(doc)) {
      const copyOf = { ...cloneShape(s), x: s.x + 10, y: s.y + 10 };
      const parent = parentOf(shapes, s.id);
      const list = parent?.children ?? shapes;
      shapes = insertShapes(shapes, parent?.id ?? null, [copyOf], list.findIndex((x) => x.id === s.id) + 1);
      ids.push(copyOf.id);
    }
    commit({ ...doc, shapes });
    setSelection(ids);
  };

  const group = () => {
    if (!doc || !selection.length) return;
    const shapes = selected(doc);
    const parent = parentOf(doc.shapes, shapes[0].id);
    if (shapes.some((s) => parentOf(doc.shapes, s.id)?.id !== parent?.id)) return;
    const siblings = parent?.children ?? doc.shapes;
    const ordered = siblings.filter((s) => selection.includes(s.id));
    const box = unionBox(ordered.map((s) => rotatedBounds({ x: s.x, y: s.y, w: s.w, h: s.h }, s.rotation)))!;
    const g: Shape = {
      id: newId(),
      type: 'group',
      name: t('Group {n}', { n: countGroups(doc) + 1 }),
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
      children: ordered.map((s) => ({ ...s, x: s.x - box.x, y: s.y - box.y })),
    };
    const index = Math.max(...ordered.map((s) => siblings.indexOf(s))) - ordered.length + 1;
    const without = removeShapes(doc.shapes, new Set(selection));
    commit({ ...doc, shapes: insertShapes(without, parent?.id ?? null, [g], index) });
    setSelection([g.id]);
  };

  const ungroup = () => {
    if (!doc) return;
    const groups = selected(doc).filter((s) => s.type === 'group');
    if (!groups.length) return;
    let shapes = doc.shapes;
    const ids: string[] = [];
    for (const g of groups) {
      const parent = parentOf(shapes, g.id);
      const list = parent?.children ?? shapes;
      const index = list.findIndex((s) => s.id === g.id);
      const kids = (g.children ?? []).map((c) => ({ ...c, x: c.x + g.x, y: c.y + g.y }));
      shapes = removeShapes(shapes, new Set([g.id]));
      shapes = insertShapes(shapes, parent?.id ?? null, kids, index);
      ids.push(...kids.map((k) => k.id));
    }
    commit({ ...doc, shapes });
    setSelection(ids);
    setEntered(null);
  };

  /** Moves the picked shapes up or down among their siblings (or all the way). */
  const reorder = (how: 'up' | 'down' | 'top' | 'bottom') => {
    if (!doc || !selection.length) return;
    let shapes = doc.shapes;
    for (const id of selection) {
      const parent = parentOf(shapes, id);
      const list = [...(parent?.children ?? shapes)];
      const i = list.findIndex((s) => s.id === id);
      const [s] = list.splice(i, 1);
      const to = how === 'up' ? Math.min(list.length, i + 1) : how === 'down' ? Math.max(0, i - 1) : how === 'top' ? list.length : 0;
      list.splice(to, 0, s);
      shapes = parent ? updateShape(shapes, parent.id, { children: list }) : list;
    }
    commit({ ...doc, shapes });
  };

  const nudge = (dx: number, dy: number) => {
    if (!doc || !selection.length) return;
    let shapes = doc.shapes;
    for (const id of selection) shapes = updateShape(shapes, id, (s) => ({ ...s, x: s.x + dx, y: s.y + dy }));
    commit({ ...doc, shapes }, `nudge:${selection.join(',')}`);
  };

  // ----- keys -----
  const keysRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keysRef.current = (e: KeyboardEvent) => {
    if (!doc) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = shortcutKey(e);
    if (mod && k === 's') {
      if (holding) return;
      e.preventDefault();
      save();
      return;
    }
    if (typing(e.target) || editingText) return;
    if (e.key === ' ') {
      e.preventDefault();
      setSpaceDown(true);
      return;
    }
    if (mod && k === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if (mod && k === 'y') {
      e.preventDefault();
      redo();
    } else if (mod && k === 'c') copy();
    else if (mod && k === 'x') {
      copy();
      remove();
    } else if (mod && k === 'v') {
      e.preventDefault();
      paste();
    } else if (mod && k === 'd') {
      e.preventDefault();
      duplicate();
    } else if (mod && k === 'g') {
      e.preventDefault();
      if (e.shiftKey) ungroup();
      else group();
    } else if (mod && k === 'a') {
      e.preventDefault();
      const scope = entered ? (findShape(doc.shapes, entered)?.children ?? []) : doc.shapes;
      setSelection(scope.filter((s) => !s.locked && !s.hidden).map((s) => s.id));
    } else if (e.key === ']' || e.key === '[') {
      e.preventDefault();
      reorder(e.key === ']' ? (mod ? 'top' : 'up') : mod ? 'bottom' : 'down');
    } else if (mod && (e.key === '=' || e.key === '+')) {
      e.preventDefault();
      zoomBy(1.25);
    } else if (mod && e.key === '-') {
      e.preventDefault();
      zoomBy(0.8);
    } else if (e.shiftKey && e.key === '!') fit();
    else if (e.shiftKey && e.key === ')') setView((v) => ({ ...v, zoom: 1 }));
    else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      remove();
    } else if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      nudge(e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0);
    } else if (e.key === 'Escape') {
      if (entered) {
        setSelection([entered]);
        setEntered(null);
      } else setSelection([]);
      setFramePicked(false);
      setTool('select');
    } else if (e.key === 'Enter' && selection.length === 1) {
      const s = findShape(doc.shapes, selection[0]);
      if (s?.type === 'group') {
        setEntered(s.id);
        setSelection((s.children ?? []).map((c) => c.id));
      } else if (s?.type === 'text') setEditingText(s.id);
    } else if (!mod && !e.altKey) {
      const found = TOOLS.find((x) => x.key.toLowerCase() === k);
      if (found) setTool(found.tool);
    }
  };
  useEffect(() => {
    // In a project tab the keys come from the tab itself (onKeyDown), not the whole window.
    if (embed) return;
    const down = (e: KeyboardEvent) => keysRef.current(e);
    const up = (e: KeyboardEvent) => e.key === ' ' && setSpaceDown(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // ----- data preview -----
  const settingProps = widget?.props ?? [];
  const defaults = useMemo(() => (widget ? propValues(widget, null) : {}), [widget]);
  const record = useDrawingRecord(doc?.source, defaults, true);
  const shown = useMemo(() => {
    if (!doc) return [];
    if (!withData) return doc.shapes;
    const fill = (text: string) => fillPlaceholders(text, defaults, record.field);
    return doc.shapes.map((s) => fillShape(s, fill));
  }, [doc, withData, defaults, record.field]);

  // Picked shapes that went away (undo, delete) drop out of the selection.
  useEffect(() => {
    if (doc && entered && !pathTo(doc.shapes, entered).length) setEntered(null);
  }, [doc, entered]);

  const canUndo = past.current.length > 0;
  const canRedo = future.current.length > 0;

  // In a project tab, as with its other metas: the right panel shows the picked layer's (or the
  // frame's) properties, and the meta's settings when nothing is picked.
  const pickKey = selection.join(',');
  const loaded = !!meta;
  useEffect(() => {
    if (loaded) embed?.onDrawing?.(isDrawing);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the page's callback changes every render
  }, [loaded, isDrawing]);
  useEffect(() => {
    if (selection.length) setFramePicked(false);
  }, [pickKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickedName =
    selection.length === 1 && doc
      ? (findShape(doc.shapes, selection[0])?.name ?? null)
      : selection.length > 1
        ? t('{n} layers', { n: selection.length })
        : framePicked
          ? t('Frame')
          : null;
  const picked = selection.length > 0 || framePicked;
  useEffect(() => {
    if (!embed?.active || !doc || !isDrawing) return;
    embed.onPick(picked);
    embed.onPartName?.(pickedName);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the page's callbacks change every render
  }, [embed?.active, !!doc, isDrawing, picked, pickedName]);
  useEffect(() => {
    if (!embed?.unpick) return;
    setSelection([]);
    setFramePicked(false);
  }, [embed?.unpick]);

  if (embed && !isDrawing) return <>{embed.fallback ?? null}</>;

  const inspector = doc && (
    <Inspector doc={doc} selection={selection} commit={commit} placeholders={{ settings: settingProps, fields: record.params }} settings={settingProps} options={options} />
  );

  return (
    <div
      ref={root}
      // Focusable, so its keys reach it when something on the canvas was clicked.
      tabIndex={embed ? -1 : undefined}
      onPointerDownCapture={
        embed
          ? (e) => {
              if (!(e.target as HTMLElement).closest('input,textarea,select,button,[contenteditable=true]')) root.current?.focus({ preventScroll: true });
            }
          : undefined
      }
      onKeyDown={
        embed
          ? (e) => {
              if (leaveToPage(e.nativeEvent) || typing(e.target)) return;
              keysRef.current(e.nativeEvent);
              // The project's own Undo, Copy, Delete… would act on its tree too.
              e.stopPropagation();
            }
          : undefined
      }
      onKeyUp={embed ? (e) => e.key === ' ' && setSpaceDown(false) : undefined}
      className={cx('flex flex-col overflow-hidden bg-primary text-primary', embed ? 'h-full outline-hidden' : 'h-dvh')}
    >
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-secondary px-3">
        {!embed && (
          <>
            <Link to="/widgets" aria-label={t('Back to the widget library')} className="flex items-center rounded-md outline-focus-ring focus-visible:outline-2">
              <LogoMark />
            </Link>
            <span className="text-sm font-semibold text-primary">{t('Drawing')}</span>
            {(widget || meta) && <span className="truncate text-sm text-tertiary">· {widget?.name ?? meta?.name}</span>}
          </>
        )}

        <div className="mx-auto flex items-center gap-0.5 rounded-lg bg-secondary p-0.5" role="toolbar" aria-label={t('Tools')}>
          {TOOLS.map((x) => (
            <Tooltip key={x.tool} title={`${t(x.label)} (${x.key})`} placement="bottom">
              <TooltipTrigger
                aria-label={t(x.label)}
                aria-pressed={tool === x.tool}
                onPress={() => setTool(x.tool)}
                className={cx(
                  'flex size-8 items-center justify-center rounded-md outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2',
                  tool === x.tool ? 'bg-brand-solid text-white shadow-xs' : 'text-fg-quaternary hover:bg-primary_hover hover:text-fg-secondary',
                )}
              >
                <x.icon className="size-4" />
              </TooltipTrigger>
            </Tooltip>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <HeaderButton label={t('Undo (Ctrl+Z)')} icon={FlipBackward} onPress={undo} isDisabled={!canUndo} />
          <HeaderButton label={t('Redo (Ctrl+Shift+Z)')} icon={FlipForward} onPress={redo} isDisabled={!canRedo} />
          <span className="mx-1 h-5 w-px bg-border-secondary" />
          <HeaderButton label={t('Zoom out (Ctrl+-)')} icon={ZoomOut} onPress={() => zoomBy(0.8)} />
          <button type="button" onClick={fit} title={t('Fit (Shift+1)')} className="w-12 rounded-md py-1 text-center text-xs text-secondary tabular-nums outline-focus-ring hover:bg-primary_hover focus-visible:outline-2">
            {Math.round(view.zoom * 100)}%
          </button>
          <HeaderButton label={t('Zoom in (Ctrl+=)')} icon={ZoomIn} onPress={() => zoomBy(1.25)} />
          <span className="mx-1 h-5 w-px bg-border-secondary" />
          <HeaderButton label={withData ? t('Show placeholders') : t('Show with data')} icon={Database01} onPress={() => setWithData((v) => !v)} pressed={withData} />
          {figmaConnected && <HeaderButton label={t('Import from Figma')} icon={Figma} onPress={() => setFigmaOpen(true)} isDisabled={!doc} />}
          {!holding && (
            <SaveButton size="xs" className="ml-1" isDisabled={!dirty} isLoading={busy} showTextWhileLoading onPress={save}>
              {dirty ? t('Save') : t('Saved')}
            </SaveButton>
          )}
        </div>
      </header>

      {figmaOpen && doc && (
        <FigmaImportModal
          onClose={() => setFigmaOpen(false)}
          onImport={(frame) => {
            setFigmaOpen(false);
            // An empty drawing becomes the frame; otherwise the frame comes in as a new frame shape.
            if (!doc.shapes.length) {
              const { shapes, w, h, fill, radius, clip, shadow } = frame;
              commit({ ...doc, shapes, w, h, fill, radius, clip, shadow });
            } else {
              const id = newId();
              commit({ ...doc, shapes: [...doc.shapes, { id, type: 'frame', name: t('Figma frame'), x: 0, y: 0, w: frame.w, h: frame.h, fill: frame.fill, radius: frame.radius, clip: frame.clip, shadow: frame.shadow, children: frame.shapes }] });
              setSelection([id]);
            }
          }}
        />
      )}

      {error && (
        <div className="border-b border-secondary p-3">
          <Alert>{error}</Alert>
        </div>
      )}

      {!doc ? (
        !error && <SkeletonCanvas className="m-4 flex-1" />
      ) : (
        <div className="flex min-h-0 flex-1">
          {embed ? (
            embed.active &&
            embed.layersHost &&
            createPortal(
              <LayersPanel
                doc={doc}
                selection={selection}
                onSelect={setSelection}
                commit={commit}
                header={
                  // The frame: picking it shows its size, look and data source.
                  <div className="px-1.5 pt-2 pb-1">
                    <button
                      type="button"
                      aria-pressed={framePicked}
                      onClick={() => {
                        setSelection([]);
                        setFramePicked(true);
                      }}
                      className={cx(
                        'flex h-7 w-full items-center gap-1.5 rounded-md px-1.5 text-xs font-semibold outline-focus-ring focus-visible:outline-2',
                        framePicked ? 'bg-brand-primary_alt text-primary' : 'text-secondary hover:bg-primary_hover',
                      )}
                    >
                      <FrameIcon className="size-3.5 shrink-0 text-fg-quaternary" />
                      <span className="truncate">{t('Frame')}</span>
                      <span className="ml-auto font-normal text-quaternary tabular-nums">
                        {doc.w} × {doc.h}
                      </span>
                    </button>
                  </div>
                }
              />,
              embed.layersHost,
            )
          ) : (
            <aside className="flex w-60 shrink-0 flex-col border-r border-secondary bg-primary" aria-label={t('Layers')}>
              <LayersPanel doc={doc} selection={selection} onSelect={setSelection} commit={commit} />
            </aside>
          )}
          <div ref={stage} className="flex min-w-0 flex-1 flex-col">
            <DrawingCanvas
              doc={doc}
              shown={shown}
              selection={selection}
              onSelect={setSelection}
              tool={tool}
              onTool={setTool}
              view={view}
              onView={setView}
              entered={entered}
              onEnter={setEntered}
              editingText={editingText}
              onEditText={setEditingText}
              begin={begin}
              preview={preview}
              end={end}
              commit={commit}
              spaceDown={spaceDown}
            />
            {withData && record.error && (
              <div className="border-t border-secondary p-2">
                <Alert>{record.error}</Alert>
              </div>
            )}
          </div>
          {embed ? (
            embed.active && picked && embed.propsHost && createPortal(<div className="flex h-full flex-col">{inspector}</div>, embed.propsHost)
          ) : (
            <aside className="flex w-72 shrink-0 flex-col border-l border-secondary bg-primary" aria-label={t('Properties')}>
              {inspector}
            </aside>
          )}
        </div>
      )}
    </div>
  );
}

function HeaderButton({ label, icon: Icon, onPress, isDisabled, pressed }: { label: string; icon: FC<{ className?: string }>; onPress: () => void; isDisabled?: boolean; pressed?: boolean }) {
  return (
    <Tooltip title={label} placement="bottom">
      <TooltipTrigger
        aria-label={label}
        aria-pressed={pressed}
        isDisabled={isDisabled}
        onPress={onPress}
        className={cx(
          'flex size-8 items-center justify-center rounded-md outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2 disabled:opacity-40',
          pressed ? 'bg-brand-primary_alt text-fg-brand-primary' : 'text-fg-quaternary hover:bg-primary_hover hover:text-fg-secondary',
        )}
      >
        <Icon className="size-4" />
      </TooltipTrigger>
    </Tooltip>
  );
}

function countGroups(d: Drawing): number {
  let n = 0;
  const visit = (list: Shape[]) => {
    for (const s of list) {
      if (s.type === 'group') n++;
      if (s.children) visit(s.children);
    }
  };
  visit(d.shapes);
  return n;
}

