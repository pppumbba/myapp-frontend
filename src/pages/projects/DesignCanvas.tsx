import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ActionInspector,
  InspectorTabs,
  ManyParamsInspector,
  ParamInspector,
  type Target,
} from "../studio/StudioInspector";
import { ApiError, saveTogether } from "../../lib/api";
import { FORM_LAYOUT_EVENT } from "../metas/MetaSettings";
import {
  metaApi,
  type MetaOption,
  type MetaParamInput,
} from "../../lib/metaApi";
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
  type ParamNode,
  type StudioMode,
  type StudioNode,
} from "../studio/tree";
import {
  addComponent,
  canvasMode,
  COLUMN_TYPES,
  componentsFor,
  type Component,
} from "./ComponentsPanel";
import { t } from "@/i18n";
import { usePendingSave } from "../metas/PendingSaves";

import { SkeletonCanvas } from '@/components/Skeletons';
const height = (n: StudioNode): number =>
  n.children.length ? 1 + Math.max(...n.children.map(height)) : 0;

/** A new part's own values, without where it sits (sent apart). */
function clean(values: Record<string, unknown>): Record<string, unknown> {
  const { id: _id, parent_id: _parent, order_number: _order, ...rest } = values;
  return rest;
}

/** "@ref:key": the id of the part made under that key earlier in the same save. */
const refTo = (n: StudioNode) => `@ref:${n.key}`;

type Spot = { node: StudioNode; parentKey: string | null; order: number };

/** Every part by key, parents before their own, with where it sits (place among its kind). */
function spots(
  list: StudioNode[],
  parentKey: string | null = null,
  into = new Map<string, Spot>(),
): Map<string, Spot> {
  let p = 0;
  let a = 0;
  for (const n of list) {
    into.set(n.key, {
      node: n,
      parentKey,
      order: n.kind === "param" ? ++p : ++a,
    });
    if (n.children.length) spots(n.children, n.key, into);
  }
  return into;
}

/**
 * What saving the draft takes, against what the server has: parts to make (parents first),
 * parts changed or moved (only what changed), and parts taken off (their own go with them).
 */
function planSave(saved: StudioNode[], draft: StudioNode[]) {
  const was = spots(saved);
  const now = spots(draft);
  const creates: {
    node: StudioNode;
    parent: StudioNode | null;
    order: number;
  }[] = [];
  const updates: { node: StudioNode; patch: Record<string, unknown> }[] = [];
  for (const [key, at] of now) {
    const parent = at.parentKey ? now.get(at.parentKey)!.node : null;
    const before = was.get(key);
    if (!before || !at.node.id) {
      if (at.node.kind === "param")
        creates.push({ node: at.node, parent, order: at.order });
      continue;
    }
    const patch: Record<string, unknown> = {};
    const values = at.node.values as Record<string, unknown>;
    const old = before.node.values as Record<string, unknown>;
    for (const k of new Set([...Object.keys(values), ...Object.keys(old)]))
      if (JSON.stringify(values[k] ?? null) !== JSON.stringify(old[k] ?? null))
        patch[k] = values[k] ?? null;
    if (at.node.kind === "param" && at.parentKey !== before.parentKey)
      patch.parent_id = parent ? (parent.id ?? refTo(parent)) : null;
    if (at.order !== before.order) patch.order_number = at.order;
    if (Object.keys(patch).length) updates.push({ node: at.node, patch });
  }
  const deletes = [...was.values()]
    .filter(
      (w) =>
        !now.has(w.node.key) &&
        !(w.parentKey && !now.has(w.parentKey)) &&
        w.node.id,
    )
    .map((w) => w.node);
  return {
    creates,
    updates,
    deletes,
    count: creates.length + updates.length + deletes.length,
  };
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
  reloadKey,
  addSignal,
}: {
  /** A component clicked on the left: added at the end (each n once). */
  addSignal?: { n: number; item: Component } | null;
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
  /** Changes when the page added a part (a component clicked on the left): loaded again. */
  reloadKey?: number;
}) {
  const mode = canvasMode(meta.type);
  const [nodes, setNodes] = useState<StudioNode[] | null>(null);
  // The form's layout: read with the meta, then as it is picked in its settings (before Save).
  const [formLayout, setFormLayout] = useState("");
  useEffect(() => {
    if (meta.type !== "form") return;
    let live = true;
    metaApi.get(meta.id).then(
      (m) =>
        live &&
        setFormLayout(
          typeof m.json_config?.layout === "string" ? m.json_config.layout : "",
        ),
      () => undefined,
    );
    const onPicked = (e: Event) => {
      const { metaId, layout } = (
        e as CustomEvent<{ metaId: number; layout: string }>
      ).detail;
      if (metaId === meta.id) setFormLayout(layout);
    };
    window.addEventListener(FORM_LAYOUT_EVENT, onPicked);
    return () => {
      live = false;
      window.removeEventListener(FORM_LAYOUT_EVENT, onPicked);
    };
  }, [meta.id, meta.type]);
  // The picked parts (Ctrl/Shift+click adds more); the last one picked leads.
  const [picks, setPicks] = useState<string[]>([]);
  const selected = picks.at(-1) ?? null;
  const setSelected = (key: string | null) => setPicks(key ? [key] : []);
  const partNode = selected && nodes ? findNode(nodes, selected) : null;
  const partName = partNode ? nodeLabel(partNode) : null;
  useEffect(() => {
    if (propsHost) onPartName?.(partName);
  }, [propsHost, partName, onPartName]);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [hint, setHint] = useState<DropHint | null>(null);
  const [error, setError] = useState<string | null>(null);
  // nodes is the draft shown; saved is what the server has (as last loaded or saved). Changes
  // (edits, drops, moves, deletes) show at once and go with the page's Save button (or its
  // autosave), worked out from the two, in one transaction.
  const saved = useRef<StudioNode[] | null>(null);
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const [version, setVersion] = useState(0);
  const changed = () => setVersion((v) => v + 1);
  const plan = nodes && saved.current ? planSave(saved.current, nodes) : null;
  const dirty = !!plan && plan.count > 0;

  async function saveDraft() {
    const base = saved.current;
    const draft = nodesRef.current;
    if (!base || !draft) return;
    const plan = planSave(base, draft);
    if (!plan.count) return;
    // Called in this order, so they run so: made first (a later one may go inside one made
    // just before), then changes and moves (out of a part going away), then what was taken off.
    const made = new Map<string, Promise<{ id: number }>>();
    const calls: Promise<unknown>[] = [];
    for (const c of plan.creates) {
      const call = metaApi.createParam(
        meta.id,
        {
          ...(clean(c.node.values) as MetaParamInput),
          parent_id: c.parent ? (c.parent.id ?? refTo(c.parent)) : null,
          order_number: c.order,
        } as MetaParamInput,
        c.node.key,
      );
      made.set(c.node.key, call);
      calls.push(call);
    }
    for (const u of plan.updates)
      calls.push(
        u.node.kind === "param"
          ? metaApi.updateParam(u.node.id!, u.patch as MetaParamInput)
          : metaApi.updateAction(u.node.id!, u.patch),
      );
    for (const n of plan.deletes)
      calls.push(
        n.kind === "param"
          ? metaApi.removeParam(n.id!)
          : metaApi.removeAction(n.id!),
      );
    await Promise.all(calls);
    // Saved: what was sent is what the server has now; the parts made get their ids (same keys).
    const ids = new Map<string, number>();
    for (const [key, call] of made) ids.set(key, (await call).id);
    const withIds = (list: StudioNode[]): StudioNode[] =>
      list.map(
        (n) =>
          ({
            ...n,
            id: ids.get(n.key) ?? n.id,
            children: withIds(n.children),
          }) as StudioNode,
      );
    saved.current = withIds(draft);
    setNodes((list) => list && withIds(list));
    changed();
    onChanged();
  }
  const holding = usePendingSave(
    `design:${meta.id}`,
    dirty,
    saveDraft,
    version,
    plan && {
      added: plan.creates.length,
      changed: plan.updates.length,
      deleted: plan.deletes.length,
    },
  );
  // With no Save button (not the project page): saved shortly after each change.
  useEffect(() => {
    if (holding || !dirty) return;
    const timer = window.setTimeout(() => {
      void saveTogether([saveDraft]).then(({ failed }) => {
        if (failed)
          setError(
            failed instanceof ApiError
              ? failed.message
              : t("Something went wrong. Try again."),
          );
      });
    }, 600);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holding, dirty, version]);

  /** Changes a part on the canvas at once (saved with the rest). */
  function edit(key: string, patch: Record<string, unknown>) {
    setNodes(
      (list) =>
        list &&
        updateNode(
          list,
          key,
          (n) => ({ ...n, values: { ...n.values, ...patch } }) as StudioNode,
        ),
    );
    changed();
  }

  const pickPart = (key: string | null) => {
    setSelected(key);
    onPick(key !== null);
  };
  const togglePart = (key: string) => {
    const next = picks.includes(key)
      ? picks.filter((k) => k !== key)
      : [...picks, key];
    setPicks(next);
    onPick(next.length > 0);
  };

  useEffect(() => {
    if (!unpick) return;
    setSelected(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the page asks
  }, [unpick]);

  const load = useCallback(async () => {
    const [params, actions] = await Promise.all([
      metaApi.params(meta.id),
      meta.type === "datagrid" ? metaApi.actions(meta.id) : Promise.resolve([]),
    ]);
    const next = [...fromParams(params), ...fromActions(actions)];
    saved.current = next;
    setNodes(next);
    changed();
    return next;
  }, [meta.id, mode]);

  useEffect(() => {
    load().catch(() => setError(t("Its parts could not be loaded.")));
  }, [load]);
  // Loaded again when the page asks, unless changes are waiting (they would be lost).
  useEffect(() => {
    if (!reloadKey || dirty) return;
    load().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  /** A new part from a component, its field name free among the shown and saved ones. */
  function made(item: PaletteItem): StudioNode {
    const taken = new Set(
      [...allNodes(nodes ?? []), ...allNodes(saved.current ?? [])].map((n) =>
        String((n.values as { field_path?: string }).field_path ?? ""),
      ),
    );
    const node = item.make({ taken, screen: null }).node;
    return {
      ...node,
      id: undefined,
      children: node.children ?? [],
    } as StudioNode;
  }

  /** A component at the end (a click on it, or on the end slot), picked so its properties show. */
  function addAtEnd(item: Component) {
    if (!nodes) return;
    if (item.formId) return void addToolbar(item);
    const node = made(item);
    place(node, nodes, { key: null, where: "end" });
  }
  const textItem = componentsFor(meta.type).find((p) => p.id === "text");
  useEffect(() => {
    if (addSignal?.item) addAtEnd(addSignal.item);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- each signal once
  }, [addSignal?.n]);

  /** A form dropped on a grid: its toolbar buttons, made now (they need the form's own checks). */
  async function addToolbar(item: Component) {
    setError(null);
    try {
      const done = await addComponent(meta.id, item);
      if (done.kind !== "toolbar") return;
      const add = fromActions(done.actions);
      saved.current = [...(saved.current ?? []), ...add];
      setNodes((list) => list && [...list, ...add]);
      changed();
      onChanged();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : t("Something went wrong. Try again."),
      );
    }
  }

  const end = () => {
    setDragKey(null);
    setHint(null);
  };

  /** Puts a part (moved, or just made from a component) at the drop place. */
  function place(item: StudioNode, rest: StudioNode[], h: DropHint) {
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
    setError(null);
    setNodes(insertNode(rest, parent, index, item));
    changed();
    pickPart(item.key);
  }

  /** Takes a part off the meta (a param's own params go with it) and lets go of it. */
  function remove(key: string) {
    if (!nodes || !findNode(nodes, key)) return;
    setError(null);
    setNodes((list) => list && removeNode(list, key));
    changed();
    pickPart(null);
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
      for (const key of picks) remove(key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /** Drops what is dragged at a hint. On a form, a field takes the group of the field it lands by, or the group given (a group's heading, tab or step). */
  function drop(at: DropHint | null = hint, group?: string) {
    const h = at;
    const moving = dragKey;
    const item = paletteItem as Component | null;
    end();
    onPaletteDone();
    if (!nodes || !h) return;
    const by = h.key && h.where !== "into" ? findNode(nodes, h.key) : null;
    const join =
      group ??
      (mode === "form" && by?.kind === "param" ? groupOfNode(by) : undefined);
    const grouped = (n: StudioNode) =>
      mode === "form" && n.kind === "param" && join !== undefined
        ? inGroup(n, join)
        : n;
    if (moving) {
      const node = findNode(nodes, moving);
      if (
        !node ||
        (h.key && (h.key === moving || findNode(node.children, h.key)))
      )
        return;
      place(grouped(node), removeNode(nodes, moving), h);
    } else if (item) {
      if (item.formId) void addToolbar(item);
      else place(grouped(made(item)), nodes, h);
    }
  }

  /** Dropped on a group's heading, tab or step: after the last field of that group. */
  /** Moves a group's fields, as one block, before or after another group's fields. */
  function moveGroup(name: string, target: string, where: "before" | "after") {
    if (!nodes || name === target || !name) return;
    const inGroupNamed = (n: StudioNode, g: string) =>
      n.kind === "param" && groupOfNode(n) === g;
    const block = nodes.filter((n) => inGroupNamed(n, name));
    const rest = nodes.filter((n) => !inGroupNamed(n, name));
    const spots = rest.flatMap((n, i) => (inGroupNamed(n, target) ? [i] : []));
    if (!block.length || !spots.length) return;
    const at =
      where === "before" && target ? spots[0] : spots[spots.length - 1] + 1;
    setError(null);
    setNodes([...rest.slice(0, at), ...block, ...rest.slice(at)]);
    changed();
  }

  /** Gives every field of a group another group name (the rest of each json_config kept). */
  function renameGroup(name: string, next: string) {
    if (!nodes) return;
    setNodes(
      nodes.map((n) =>
        n.kind === "param" && groupOfNode(n) === name
          ? inGroup(n, next.trim())
          : n,
      ),
    );
    changed();
  }

  function dropInGroup(name: string) {
    if (!nodes) return;
    const last = nodes
      .filter(
        (n) =>
          n.kind === "param" && n.key !== dragKey && groupOfNode(n) === name,
      )
      .at(-1);
    if (last) return drop({ key: last.key, where: "after" }, name);
    // Nothing else in that group: a moved field only changes group; a new one goes at the end.
    const moving = dragKey ? findNode(nodes, dragKey) : null;
    if (moving) {
      end();
      onPaletteDone();
      edit(moving.key, {
        json_config: inGroup(moving, name).values.json_config,
      });
      return;
    }
    drop({ key: null, where: "end" }, name);
  }

  const ctx: CanvasCtx = {
    mode,
    selected,
    select: pickPart,
    picks,
    toggle: togglePart,
    active: !!dragKey || !!paletteItem,
    draggingKey: dragKey,
    hint,
    startNode: setDragKey,
    end,
    over: (key: string | null, where: DropWhere) => {
      if (hint?.key !== key || hint?.where !== where) setHint({ key, where });
    },
    drop: () => drop(),
    targetName: (n) => {
      const id =
        n.kind === "param" ? n.values.ref_meta_id : n.values.form_meta_id;
      return id ? (byId.get(id)?.name ?? `#${id}`) : null;
    },
    remove: (key) => remove(key),
    addEnd: textItem ? () => addAtEnd(textItem) : undefined,
    formLayout,
    dropInGroup: mode === "form" ? dropInGroup : undefined,
    moveGroup: mode === "form" ? moveGroup : undefined,
    renameGroup: mode === "form" ? renameGroup : undefined,
    resize: mode === "form" || mode === "datagrid" ? edit : undefined,
    noButtons: COLUMN_TYPES.includes(meta.type ?? ""),
    canOpen: () => false,
    open: () => undefined,
    menu: (key) => pickPart(key),
  };

  const picked = selected ? findNode(nodes ?? [], selected) : null;
  // Several picked: the settings they share, changed on all of them.
  const pickedMany =
    picks.length > 1
      ? picks.flatMap((k) => findNode(nodes ?? [], k) ?? [])
      : [];
  const manyParams = pickedMany.filter(
    (n): n is ParamNode => n.kind === "param",
  );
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
      <SkeletonCanvas className="m-6 h-60" />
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
      {pickedMany.length > 1 &&
        propsHost &&
        createPortal(
          <InspectorTabs key={picks.join(",")}>
            <ManyParamsInspector
              mode={mode}
              nodes={manyParams}
              others={pickedMany.length - manyParams.length}
              groups={[
                ...new Set(
                  paramsOf(nodes).flatMap((p) =>
                    typeof p.values.json_config?.group === "string" &&
                    p.values.json_config.group.trim()
                      ? [p.values.json_config.group.trim()]
                      : [],
                  ),
                ),
              ]}
              onChange={(patch) => {
                for (const n of manyParams)
                  edit(
                    n.key,
                    typeof patch === "function" ? patch(n.values) : patch,
                  );
              }}
            />
          </InspectorTabs>,
          propsHost,
        )}
      {picked &&
        pickedMany.length <= 1 &&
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

/** A form field's layout group (json_config.group); '' for none, and for one called General. */
function groupOfNode(n: StudioNode): string {
  const g = (n.values as { json_config?: Record<string, unknown> | null })
    .json_config?.group;
  const name = typeof g === "string" ? g.trim() : "";
  return [t("General"), "General"].some(
    (x) => x.toLowerCase() === name.toLowerCase(),
  )
    ? ""
    : name;
}

/** The node with its group set ('' takes it out), the rest of its json_config kept. */
function inGroup(n: StudioNode, name: string): StudioNode {
  const values = n.values as { json_config?: Record<string, unknown> | null };
  const next: Record<string, unknown> = { ...(values.json_config ?? {}) };
  if (name) next.group = name;
  else delete next.group;
  return {
    ...n,
    values: {
      ...n.values,
      json_config: Object.keys(next).length ? next : null,
    },
  } as StudioNode;
}

/** Every node, nested ones included. */
function allNodes(list: StudioNode[]): StudioNode[] {
  return list.flatMap((n) => [n, ...allNodes(n.children)]);
}
