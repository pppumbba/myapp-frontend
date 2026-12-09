import { useMemo, useState } from "react";
import { SearchLg } from "@untitledui/icons";
import { ApiError } from "../../lib/api";
import { metaApi, type MetaAction, type MetaParam } from "../../lib/metaApi";
import { Input } from "@/components/base/input/input";
import { paletteFor, type PaletteItem, type StudioMode } from "../studio/tree";
import { t } from "@/i18n";

/** Meta types the project manager adds components to (as the studio's palette offers them). */
const WITH_COMPONENTS: StudioMode[] = ["app", "tabs", "datagrid", "form"];

/**
 * The studio's components that fit a meta of this type. Ones that also make a new screen
 * (New datagrid…, New form from these columns) are left out: here every drop saves at once.
 */
export function componentsFor(type: string | null | undefined): PaletteItem[] {
  if (!type || !WITH_COMPONENTS.includes(type as StudioMode)) return [];
  return paletteFor(type as StudioMode).filter((p) => !p.id.startsWith("new-"));
}

/** Saves a component on the meta: a param (column, field, tab, menu item) or a grid button. */
export async function addComponent(
  metaId: number,
  item: PaletteItem,
): Promise<
  { kind: "param"; param: MetaParam } | { kind: "action"; action: MetaAction }
> {
  const params = await metaApi.params(metaId);
  const flat = (list: typeof params): typeof params =>
    list.flatMap((p) => [p, ...flat(p.children ?? [])]);
  const all = flat(params);
  const made = item.make({
    taken: new Set(all.map((p) => String(p.field_path ?? ""))),
    screen: null,
  });
  if (made.node.kind === "action") {
    const values = { ...made.node.values };
    // A new button opens the form the grid's other buttons open.
    if (!values.form_meta_id && values.action !== "custom") {
      values.form_meta_id =
        (await metaApi.actions(metaId)).find((a) => a.form_meta_id)
          ?.form_meta_id ?? null;
      if (!values.form_meta_id)
        throw new ApiError(
          422,
          t(
            "This grid has no form for its buttons yet. Pick one on an Add button in its editor first.",
          ),
        );
    }
    return {
      kind: "action",
      action: await metaApi.createAction(metaId, values),
    };
  }
  // A lookup, detail or subgrid points at nothing yet; its meta is picked on the field later.
  const param = await metaApi.createParam(metaId, {
    ...made.node.values,
    order_number: params.length + 1,
  });
  return { kind: "param", param };
}

/** The components the meta in front can take, to drag onto the canvas or click to add. */
export function ComponentsPanel({
  type,
  metaName,
  onDragStart,
  onDragEnd,
  onAdd,
}: {
  type: string | null | undefined;
  metaName: string | null;
  onDragStart: (item: PaletteItem) => void;
  onDragEnd: () => void;
  onAdd: (item: PaletteItem) => void;
}) {
  const [search, setSearch] = useState("");
  const items = useMemo(() => componentsFor(type), [type]);
  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, PaletteItem[]>();
    for (const p of items) {
      if (q && !p.label.toLowerCase().includes(q)) continue;
      map.set(p.group, [...(map.get(p.group) ?? []), p]);
    }
    return [...map];
  }, [items, search]);

  if (!metaName) {
    return (
      <p className="px-3 py-8 text-center text-sm text-tertiary">
        {t("Open a meta in a tab to see what can be added to it.")}
      </p>
    );
  }
  if (!items.length) {
    return (
      <p className="px-3 py-8 text-center text-sm text-tertiary">
        {t("A {type} takes no components here; build it in its own editor.", {
          type: type ?? t("meta"),
        })}
      </p>
    );
  }
  return (
    <div className="p-1">
      <Input
        size="sm"
        icon={SearchLg}
        placeholder={t("Search components")}
        value={search}
        onChange={setSearch}
        aria-label={t("Search components")}
      />
      <p className="mt-2 mb-3 text-xs text-tertiary">
        {t("Drag onto {name}, or click to add it at the end.", {
          name: metaName,
        })}
      </p>
      {groups.map(([group, list]) => (
        <div key={group} className="mb-4">
          <p className="mb-1.5 text-xs font-semibold text-quaternary">
            {group}
          </p>
          <ul className="space-y-1">
            {list.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "copy";
                    e.dataTransfer.setData("text/plain", p.id);
                    onDragStart(p);
                  }}
                  onDragEnd={onDragEnd}
                  onClick={() => onAdd(p)}
                  title={p.hint}
                  className="flex w-full cursor-grab items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-secondary ring-1 ring-secondary outline-focus-ring ring-inset hover:bg-primary_hover focus-visible:outline-2 active:cursor-grabbing"
                >
                  <p.icon className="size-4 shrink-0 text-fg-quaternary" />
                  <span className="min-w-0 flex-1 truncate">{p.label}</span>
                  {p.hint && (
                    <span className="max-w-[40%] truncate text-xs font-normal text-quaternary">
                      {p.hint}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {!groups.length && (
        <p className="text-sm text-tertiary">{t("Nothing matches.")}</p>
      )}
    </div>
  );
}
