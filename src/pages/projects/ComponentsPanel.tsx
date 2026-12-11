import { useMemo, useState } from "react";
import { File06, SearchLg } from "@untitledui/icons";
import {
  metaApi,
  type ActionKind,
  type MetaAction,
  type MetaOption,
  type MetaParam,
} from "../../lib/metaApi";
import { Input } from "@/components/base/input/input";
import {
  buttonValues,
  newKey,
  paletteFor,
  uniqueField,
  type ParamValues,
  type PaletteItem,
  type StudioMode,
} from "../studio/tree";
import { t } from "@/i18n";

/** Meta types the project manager adds components to (as the studio's palette offers them). */
const WITH_COMPONENTS: StudioMode[] = ["app", "tabs", "datagrid", "form"];

/** The field kinds that are a structure's column types: string, text, integer, decimal, date, datetime, time, boolean. */
const STRUCTURE_KINDS = [
  "text",
  "long_text",
  "integer",
  "decimal",
  "date",
  "datetime",
  "time",
  "yes_no",
];

/** Types whose params are plain columns, drawn and added as a grid's (no buttons). */
export const COLUMN_TYPES = ["structure", "excel_import"];

/** The studio canvas a meta's parts are drawn on: a structure's or Excel import's columns as a grid's. */
export const canvasMode = (type: string | null | undefined): StudioMode =>
  (COLUMN_TYPES.includes(type ?? "") ? "datagrid" : type) as StudioMode;

/** How many forms the list shows before a search narrows it. */
const FORMS_SHOWN = 30;

/** A component; formId: a form whose drop makes a grid's toolbar. */
export type Component = PaletteItem & { formId?: number };

/** The toolbar a form makes on a grid (as a structure's grid gets it). */
const TOOLBAR: { action: ActionKind; label: string; icon: string }[] = [
  { action: "add", label: "Add", icon: "plus" },
  { action: "edit", label: "Edit", icon: "edit" },
  { action: "delete", label: "Delete", icon: "trash" },
];

/**
 * The studio's components that fit a meta of this type. Left out: ones that also make a new
 * screen (here every drop saves at once) and single buttons (a grid's toolbar comes from a form).
 */
export function componentsFor(type: string | null | undefined): PaletteItem[] {
  if (COLUMN_TYPES.includes(type ?? "")) {
    // A table's (or import's) columns: only the kinds a structure can make (backend Structure::TYPES).
    return paletteFor("form")
      .filter((p) => STRUCTURE_KINDS.includes(p.id))
      .map((p) => ({ ...p, group: t("Columns") }));
  }
  if (!type || !WITH_COMPONENTS.includes(type as StudioMode)) return [];
  return paletteFor(type as StudioMode).filter(
    (p) => !p.id.startsWith("new-") && !p.action,
  );
}

/** Metas a menu item or tab can open (as the studio's). */
const OPENABLE = [
  "datagrid",
  "form",
  "tabs",
  "page",
  "dashboard",
  "chart",
  "calendar",
  "gantt",
  "statement",
  "report",
  "workspace",
  "matrix",
  "query",
  "excel_import",
  "stage_query",
];

/**
 * A meta from the project, dropped on the meta being designed: a menu item or tab that opens
 * it, a grid's toolbar (a form on a grid), a lookup (a grid on a form), detail lines (a form
 * on a form) or a chart on a dashboard (half a row wide). Null when it has no place there.
 */
export function metaComponent(
  target: string | null | undefined,
  o: MetaOption | null | undefined,
): Component | null {
  if (!o || !target) return null;
  if (target === "datagrid") return o.type === "form" ? formComponent(o) : null;
  let values: ParamValues | null = null;
  if (
    (target === "app" || target === "tabs") &&
    OPENABLE.includes(o.type ?? "")
  ) {
    values = {
      label_name: o.name,
      ref_meta_id: o.id,
      data_type: "string",
      icon_cls: target === "app" ? "file" : null,
    };
  } else if (target === "form" && o.type === "datagrid") {
    values = {
      label_name: o.name,
      ref_meta_id: o.id,
      data_type: "integer",
      is_select: true,
    };
  } else if (target === "form" && o.type === "form") {
    values = { label_name: o.name, ref_meta_id: o.id, data_type: "detail" };
  } else if (target === "dashboard" && o.type === "chart") {
    // No label: the card shows the chart's own name.
    values = {
      ref_meta_id: o.id,
      data_type: "chart",
      json_config: { w: 6, h: 2 },
    };
  }
  if (!values) return null;
  const v = values;
  return {
    id: `meta-${o.id}`,
    group: t("Project"),
    label: o.name,
    icon: File06,
    make: ({ taken }) => {
      const field = uniqueField(o.code, taken);
      return {
        node: {
          key: newKey(),
          kind: "param",
          values: { field_path: field, param_name: field, is_show: true, ...v },
          children: [],
        },
      };
    },
  };
}

/**
 * A form as a component: dropped on a grid, it makes the Add, Edit and Delete buttons. On a grid
 * that has them already it adds one more Add, for this form: a grid can add several kinds of record.
 */
const formComponent = (o: MetaOption): Component => ({
  id: `form-${o.id}`,
  group: t("Forms"),
  label: o.name,
  hint: o.code,
  icon: File06,
  formId: o.id,
  make: () => {
    throw new Error("A form makes a toolbar, not a node.");
  },
});

/**
 * Saves a component on the meta: a param (column, field, tab, menu item), or for a form the
 * grid's toolbar. Every form adds an Add button (named after the form when the grid has an Add
 * already); Edit and Delete are made only when the grid has none.
 */
export async function addComponent(
  metaId: number,
  item: Component,
): Promise<
  | { kind: "param"; param: MetaParam }
  | { kind: "toolbar"; actions: MetaAction[] }
> {
  if (item.formId) {
    const have = new Set((await metaApi.actions(metaId)).map((a) => a.action));
    const actions: MetaAction[] = [];
    for (const b of TOOLBAR.filter(
      (x) => x.action === "add" || !have.has(x.action),
    )) {
      const label =
        b.action === "add" && have.has("add")
          ? t("Add {name}", { name: item.label })
          : t(b.label);
      actions.push(
        await metaApi.createAction(metaId, {
          ...buttonValues(b.action, label, item.formId),
          icon_cls: b.icon,
        }),
      );
    }
    return { kind: "toolbar", actions };
  }
  const params = await metaApi.params(metaId);
  const flat = (list: MetaParam[]): MetaParam[] =>
    list.flatMap((p) => [p, ...flat(p.children ?? [])]);
  const made = item.make({
    taken: new Set(flat(params).map((p) => String(p.field_path ?? ""))),
    screen: null,
  });
  // A lookup, detail or subgrid points at nothing yet; its meta is picked on the field later.
  const param = await metaApi.createParam(metaId, {
    ...(made.node.values as Partial<MetaParam>),
    order_number: params.length + 1,
  });
  return { kind: "param", param };
}

/** The components the meta in front can take, to drag onto the canvas or click to add. */
export function ComponentsPanel({
  type,
  metaName,
  options,
  onDragStart,
  onDragEnd,
  onAdd,
}: {
  type: string | null | undefined;
  metaName: string | null;
  /** Every meta, for a grid's forms. */
  options: MetaOption[];
  onDragStart: (item: Component) => void;
  onDragEnd: () => void;
  onAdd: (item: Component) => void;
}) {
  const [search, setSearch] = useState("");
  const items = useMemo(() => componentsFor(type), [type]);
  const q = search.trim().toLowerCase();
  const groups = useMemo(() => {
    const map = new Map<string, Component[]>();
    for (const p of items) {
      if (q && !p.label.toLowerCase().includes(q)) continue;
      map.set(p.group, [...(map.get(p.group) ?? []), p]);
    }
    return [...map];
  }, [items, q]);
  // A dashboard's components: the charts.
  const charts = useMemo(
    () =>
      type === "dashboard"
        ? options.filter(
            (o) =>
              o.type === "chart" &&
              (!q || `${o.name} ${o.code}`.toLowerCase().includes(q)),
          )
        : [],
    [type, options, q],
  );
  const forms = useMemo(
    () =>
      type === "datagrid"
        ? options.filter(
            (o) =>
              o.type === "form" &&
              (!q || `${o.name} ${o.code}`.toLowerCase().includes(q)),
          )
        : [],
    [type, options, q],
  );

  if (!metaName) {
    return (
      <p className="px-3 py-8 text-center text-sm text-tertiary">
        {t("Open a meta in a tab to see what can be added to it.")}
      </p>
    );
  }
  if (!items.length && type !== "dashboard") {
    return (
      <p className="px-3 py-8 text-center text-sm text-tertiary">
        {t("A {type} takes no components here; build it in its own editor.", {
          type: type ?? t("meta"),
        })}
      </p>
    );
  }

  const item = (p: Component) => (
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
  );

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
          <ul className="space-y-1">{list.map(item)}</ul>
        </div>
      ))}
      {type === "datagrid" && (
        <div className="mb-4">
          <p className="mb-0.5 text-xs font-semibold text-quaternary">
            {t("Forms")}
          </p>
          <p className="mb-1.5 text-xs text-tertiary">
            {t(
              "Drop one to make the grid's toolbar: Add, Edit and Delete open it. Drop another for one more Add button.",
            )}
          </p>
          <ul className="space-y-1">
            {forms.slice(0, FORMS_SHOWN).map((o) => item(formComponent(o)))}
          </ul>
          {forms.length > FORMS_SHOWN && (
            <p className="mt-1.5 text-xs text-quaternary">
              {t("{n} more; search to find one.", {
                n: forms.length - FORMS_SHOWN,
              })}
            </p>
          )}
          {!forms.length && (
            <p className="text-sm text-tertiary">
              {q ? t("No form matches.") : t("No forms yet.")}
            </p>
          )}
        </div>
      )}
      {type === "dashboard" && (
        <div className="mb-4">
          <p className="mb-1.5 text-xs font-semibold text-quaternary">
            {t("Charts")}
          </p>
          <ul className="space-y-1">
            {charts.slice(0, FORMS_SHOWN).map((o) =>
              item({
                ...metaComponent("dashboard", o)!,
                group: t("Charts"),
                hint: o.code,
              }),
            )}
          </ul>
          {charts.length > FORMS_SHOWN && (
            <p className="mt-1.5 text-xs text-quaternary">
              {t("{n} more; search to find one.", {
                n: charts.length - FORMS_SHOWN,
              })}
            </p>
          )}
        </div>
      )}
      {!groups.length && !forms.length && !charts.length && (
        <p className="text-sm text-tertiary">{t("Nothing matches.")}</p>
      )}
    </div>
  );
}
