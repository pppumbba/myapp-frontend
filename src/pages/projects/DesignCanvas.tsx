import { useCallback, useEffect, useState } from "react";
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
  removeNode,
  type PaletteItem,
  type StudioMode,
  type StudioNode,
} from "../studio/tree";
import { addComponent } from "./ComponentsPanel";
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
}: {
  meta: MetaOption;
  byId: Map<number, MetaOption>;
  /** A component being dragged from the left. */
  paletteItem: PaletteItem | null;
  onPaletteDone: () => void;
  onChanged: () => void;
}) {
  const mode = meta.type as StudioMode;
  const [nodes, setNodes] = useState<StudioNode[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [hint, setHint] = useState<DropHint | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [params, actions] = await Promise.all([
      metaApi.params(meta.id),
      mode === "datagrid" ? metaApi.actions(meta.id) : Promise.resolve([]),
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
        const item: StudioNode =
          saved.kind === "param"
            ? fromParams([saved.param])[0]
            : fromActions([saved.action])[0];
        await place(item, nodes, h);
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
    select: setSelected,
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
    canOpen: () => false,
    open: () => undefined,
    menu: (key) => setSelected(key),
  };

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
    </div>
  );
}
