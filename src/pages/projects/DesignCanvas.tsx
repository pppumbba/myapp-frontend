import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ActionInspector,
  InspectorTabs,
  ParamInspector,
  type Target,
} from "../studio/StudioInspector";
import { ApiError } from "../../lib/api";
import { metaApi, type MetaOption } from "../../lib/metaApi";
import { Alert } from "../../components/ui";
import {
  StudioCanvas,
  type CanvasCtx,
  type DropHint,
  type DropWhere,
} from "../studio/StudioCanvas";
import {
  MAX_DEPTH,
  depthOf,
  findNode,
  fromActions,
  fromParams,
  insertNode,
  locateNode,
  nodeLabel,
  paramsOf,
  removeNode,
  updateNode,
  type PaletteItem,
  type StudioMode,
  type StudioNode,
} from "../studio/tree";
import { addComponent, canvasMode, COLUMN_TYPES } from "./ComponentsPanel";
import { t } from "@/i18n";

const height = (n: StudioNode): number =>
  n.children.length ? 1 + Math.max(...n.children.map(height)) : 0;

/**
 * Saves where every part now sits: each param's folder (parent) and place among its own
 * params, each button's place among the buttons. Only what changed is sent.
 */
async function saveOrder(
  nodes: StudioNode[],
  before: Map<string, { parent: number | null; order: number }>,
  parent: number | null = null,
) {
  let p = 0;
  let a = 0;
  for (const n of nodes) {
    const order = n.kind === "param" ? ++p : ++a;
    const was = before.get(n.key);
    if (n.id && (!was || was.parent !== parent || was.order !== order)) {
      if (n.kind === "param")
        await metaApi.updateParam(n.id, {
          parent_id: parent,
          order_number: order,
        });
      else await metaApi.updateAction(n.id, { order_number: order });
    }
    if (n.kind === "param" && n.children.length)
      await saveOrder(n.children, before, n.id ?? null);
  }
}

/** Where each part sits now, to compare with after a move. */
function places(
  nodes: StudioNode[],
  parent: number | null = null,
  into = new Map<string, { parent: number | null; order: number }>(),
) {
  let p = 0;
  let a = 0;
  for (const n of nodes) {
    into.set(n.key, { parent, order: n.kind === "param" ? ++p : ++a });
    if (n.children.length) places(n.children, n.id ?? null, into);
  }
  return into;
}

/**
 * The meta's parts on the studio's canvas: columns, fields, tabs or menu items, and a grid's
 * buttons. Click one to pick it; drag it to a new place, or drop a component where it should
 * go. Every move saves at once.
 */
export function DesignCanvas({
  meta,
  byId,
  paletteItem,
  onPaletteDone,
  onChanged,
  propsHost,
  unpick,
  onPick,
  onPartName,
}: {
  /** The picked part's name (null: none), from the tab in front only; kept up as it is renamed. */
  onPartName?: (name: string | null) => void;
  /** Changes when the page lets go of the picked part. */
  unpick: number;
  /** Where the picked part's properties are drawn (the left panel), when it is shown. */
  propsHost: HTMLElement | null;
  /** A part was picked (true) or let go (false). */
  onPick: (picked: boolean) => void;
  meta: MetaOption;
  byId: Map<number, MetaOption>;
  /** A component being dragged from the left. */
  paletteItem: PaletteItem | null;
  onPaletteDone: () => void;
  onChanged: () => void;
}) {
  const mode = canvasMode(meta.type);
  const [nodes, setNodes] = useState<StudioNode[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const partNode = selected && nodes ? findNode(nodes, selected) : null;
  const partName = partNode ? nodeLabel(partNode) : null;
  useEffect(() => {
    if (propsHost) onPartName?.(partName);
  }, [propsHost, partName, onPartName]);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [hint, setHint] = useState<DropHint | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Edits wait a moment before saving, so typing a label sends one change.
  const pending = useRef<{
    node: StudioNode;
    patch: Record<string, unknown>;
  } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const p = pending.current;
    pending.current = null;
    if (!p?.node.id) return;
    try {
      if (p.node.kind === "param")
        await metaApi.updateParam(p.node.id, p.patch);
      else await metaApi.updateAction(p.node.id, p.patch);
      onChanged();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : t("Something went wrong. Try again."),
      );
    }
  }, [onChanged]);

  useEffect(() => () => void flush(), [flush]);

  /** Changes a part on the canvas at once and saves it shortly after. */
  function edit(key: string, patch: Record<string, unknown>) {
    const node = nodes && findNode(nodes, key);
    if (!node) return;
    if (pending.current && pending.current.node.key !== key) void flush();
    pending.current = {
      node,
      patch: { ...(pending.current?.patch ?? {}), ...patch },
    };
    setNodes(
      (list) =>
        list &&
        updateNode(
          list,
          key,
          (n) => ({ ...n, values: { ...n.values, ...patch } }) as StudioNode,
        ),
    );
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 600);
  }

  const pickPart = (key: string | null) => {
    if (key !== selected) void flush();
    setSelected(key);
    onPick(key !== null);
  };

  useEffect(() => {
    if (!unpick) return;
    void flush();
    setSelected(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the page asks
  }, [unpick]);

  const load = useCallback(async () => {
    const [params, actions] = await Promise.all([
      metaApi.params(meta.id),
      meta.type === "datagrid" ? metaApi.actions(meta.id) : Promise.resolve([]),
    ]);
    setNodes([...fromParams(params), ...fromActions(actions)]);
  }, [meta.id, mode]);

  useEffect(() => {
    load().catch(() => setError(t("Its parts could not be loaded.")));
  }, [load]);

  const end = () => {
    setDragKey(null);
    setHint(null);
  };

  /** Puts a part (moved, or just made from a component) at the drop place and saves the order. */
  async function place(item: StudioNode, rest: StudioNode[], h: DropHint) {
    let parent: string | null = null;
    let index = rest.length;
    if (h.where === "into" && h.key) {
      parent = h.key;
      index = findNode(rest, h.key)?.children.length ?? 0;
    } else if (h.key && h.where !== "end") {
      const at = locateNode(rest, h.key);
      if (!at) return;
      parent = at.parent;
      index = at.index + (h.where === "after" ? 1 : 0);
    }
    if (
      (parent ? depthOf(rest, parent) + 1 : 0) + height(item) >
      MAX_DEPTH[mode]
    ) {
      setError(t("That would nest it too deeply."));
      return;
    }
    const next = insertNode(rest, parent, index, item);
    const before = places(nodes ?? []);
    setNodes(next);
    setSelected(item.key);
    await saveOrder(next, before);
    await load();
    onChanged();
  }

  /** Takes a part off the meta (a param's own params go with it) and lets go of it. */
  async function remove(key: string) {
    const node = nodes && findNode(nodes, key);
    if (!node?.id) return;
    if (pending.current?.node.key === key) {
      window.clearTimeout(timer.current);
      pending.current = null;
    }
    setError(null);
    setNodes((list) => list && removeNode(list, key));
    pickPart(null);
    try {
      if (node.kind === "param") await metaApi.removeParam(node.id);
      else await metaApi.removeAction(node.id);
      onChanged();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : t("Something went wrong. Try again."),
      );
    }
    await load().catch(() => undefined);
  }

  // Delete removes the picked part, on the tab in front, unless a box has the keyboard.
  useEffect(() => {
    if (!selected || !propsHost) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Delete") return;
      const el = e.target as HTMLElement | null;
      if (
        el &&
        (el.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))
      )
        return;
      e.preventDefault();
      void remove(selected);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function drop() {
    const h = hint;
    const moving = dragKey;
    const made = paletteItem;
    end();
    onPaletteDone();
    if (!nodes || !h) return;
    setError(null);
    try {
      if (moving) {
        const item = findNode(nodes, moving);
        if (
          !item ||
          (h.key && (h.key === moving || findNode(item.children, h.key)))
        )
          return;
        await place(item, removeNode(nodes, moving), h);
      } else if (made) {
        // Made at the end first, then moved to where it was dropped.
        const saved = await addComponent(meta.id, made);
        if (saved.kind === "toolbar") {
          // A form's toolbar: its buttons go in the grid's toolbar, wherever it was dropped.
          await load();
          onChanged();
          return;
        }
        await place(fromParams([saved.param])[0], nodes, h);
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : t("Something went wrong. Try again."),
      );
      await load().catch(() => undefined);
    }
  }

  const ctx: CanvasCtx = {
    mode,
    selected,
    select: pickPart,
    active: !!dragKey || !!paletteItem,
    draggingKey: dragKey,
    hint,
    startNode: setDragKey,
    end,
    over: (key: string | null, where: DropWhere) => {
      if (hint?.key !== key || hint?.where !== where) setHint({ key, where });
    },
    drop: () => void drop(),
    targetName: (n) => {
      const id =
        n.kind === "param" ? n.values.ref_meta_id : n.values.form_meta_id;
      return id ? (byId.get(id)?.name ?? `#${id}`) : null;
    },
    remove: (key) => void remove(key),
    noButtons: COLUMN_TYPES.includes(meta.type ?? ""),
    canOpen: () => false,
    open: () => undefined,
    menu: (key) => pickPart(key),
  };

  const picked = selected ? findNode(nodes ?? [], selected) : null;
  const targets: Target[] = [...byId.values()].map((o) => ({
    value: String(o.id),
    label: o.name,
    type: o.type ?? "",
  }));

  if (!nodes) {
    return error ? (
      <div className="p-6">
        <Alert>{error}</Alert>
      </div>
    ) : (
      <div className="m-6 h-60 animate-pulse rounded-xl bg-secondary motion-reduce:animate-none" />
    );
  }
  return (
    <div className="p-6">
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <StudioCanvas ctx={ctx} nodes={nodes} title={meta.name} />
      {picked &&
        propsHost &&
        createPortal(
          <InspectorTabs key={picked.key}>
            {picked.kind === "param" ? (
              <ParamInspector
                key={picked.key}
                mode={mode}
                node={picked}
                targets={targets}
                self={String(meta.id)}
                onChange={(patch) => edit(picked.key, patch)}
                siblings={paramsOf(nodes)
                  .filter((n) => n.key !== picked.key)
                  .map((n) => n.values)}
                onRef={(value) =>
                  edit(picked.key, {
                    ref_meta_id: value ? Number(value) : null,
                  })
                }
              />
            ) : (
              <ActionInspector
                key={picked.key}
                node={picked}
                targets={targets}
                onChange={(patch) => edit(picked.key, patch)}
                onForm={(value) =>
                  edit(picked.key, {
                    form_meta_id: value ? Number(value) : null,
                  })
                }
              />
            )}
          </InspectorTabs>,
          propsHost,
        )}
    </div>
  );
}
