import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  type CSSProperties,
  useMemo,
  useState,
  type FC,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  Fragment,
} from "react";
import { createPortal } from "react-dom";
import { InspectorTabsSlot } from "../studio/StudioInspector";
import { WFM_STATUS_DRAG, WorkflowDesigner } from "../metas/WorkflowDesigner";
import { ChartDesigner } from "../metas/ChartDesigner";
import { clearRenderCache } from "../../render/definitions";
import { DashboardDesigner } from "../metas/DashboardDesigner";
import { DashboardCanvas } from "./DashboardCanvas";
import { changeDashboard, dashboardFields, newCardKey } from "./dashboardDraft";
import { MetaParamsPanel } from "../metas/MetaParamsPanel";
import { QueryDesigner } from "../metas/QueryDesigner";
import { workflowApi, type WfmStatus } from "../../lib/workflowApi";
import { StatusBadge } from "../../render/StatusDialog";
import { palette } from "../../render/palette";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  Briefcase01,
  Dataflow04,
  List,
  Rows01,
  ChevronDown,
  ChevronDownDouble,
  ClockRewind,
  Lock01,
  Translate01,
  ChevronRight,
  ChevronUpDouble,
  ChevronLeftDouble,
  ChevronRightDouble,
  LayersThree01,
  PuzzlePiece01,
  Edit05,
  Eye,
  Settings01,
  Sliders01,
  Folder,
  FolderPlus,
  Plus,
  SearchLg,
  Trash01,
  XClose,
  Check,
  ReverseLeft,
  ReverseRight,
  Scissors01,
  Copy01,
  Clipboard,
  Trash03,
  Repeat04,
  ZoomIn,
  ZoomOut,
  Expand01,
} from "@untitledui/icons";
import { ApiError, quietWrites, saveTogether } from "../../lib/api";
import { libraryApi } from "../../lib/libraryApi";
import { ImportMetasModal } from "../metas/MetaTransferModals";
import {
  metaApi,
  type Meta,
  type MetaInput,
  type MetaOption,
  type MetaParam,
  type MetaType,
  type Tag,
} from "../../lib/metaApi";
import { useAuth } from "../../auth/AuthContext";
import { Alert } from "../../components/ui";
import { ConfirmDialog, Modal } from "../../components/Modal";
import { LogoMark } from "../../components/AppShell";
import { TypeIcon } from "../../components/TypeIcon";
import { Button as AriaButton, SubmenuTrigger } from "react-aria-components";
import { Button } from "@/components/base/buttons/button";
import { Tooltip, TooltipTrigger } from "@/components/base/tooltip/tooltip";
import { Dropdown } from "@/components/base/dropdown/dropdown";
import { ButtonUtility } from "@/components/base/buttons/button-utility";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { DrilldownHost } from "../../render/DrilldownHost";
import { MetaView } from "../../render/MetaView";
import { MetaLookupDialog, metaChoices } from "../metas/MetaLookupField";
import { MetaFormModal, type MetaFormPart } from "../metas/MetaFormModal";
import {
  AppPicturePanel,
  AppLinkPanel,
  AppSettingsPanel,
  CalendarSettingsPanel,
  MatrixDesigner,
  FormSettingsPanel,
  GridColumnsPanel,
  GridDrilldownPanel,
  GridFilterLayoutPanel,
  GridStylesPanel,
  MobileSettingsPanel,
  TabsSettingsPanel,
} from "../metas/MetaSettings";
import { ProcessFlowPanel } from "../metas/ProcessFlowPanel";
import { NarrowSettings } from "../metas/SettingRow";
import {
  PendingSaves,
  usePendingSave,
  type Pending,
  type PendingCounts,
  type PendingRegistry,
} from "../metas/PendingSaves";
import { StructurePanel } from "../metas/StructurePanel";
import { VersionsPanel } from "../metas/VersionsPanel";
import { TranslationsPanel } from "../metas/TranslationsPanel";
import {
  ItemsContextMenu,
  MetaContextMenu,
  menuAt,
  type MenuAt,
} from "../metas/MetaContextMenu";
import { PanelResizer, usePanelWidth } from "./PanelResizer";

/** Side panel widths in px (the right one with its icon strip). */
const LEFT_LIMITS = { initial: 288, min: 200, max: 520 };
const RIGHT_LIMITS = { initial: 384, min: 300, max: 720 };
const FOOTER_LIMITS = { initial: 240, min: 140, max: 640 };
import {
  ComponentsPanel,
  addComponent,
  componentsFor,
  metaComponent,
  type Component,
} from "./ComponentsPanel";
import { DesignCanvas } from "./DesignCanvas";
import { DrawingEditor, type DrawingEmbed } from "../drawing/DrawingEditorPage";
import { WidgetDrawingTab } from "./WidgetDrawingTab";
import type { PaletteItem } from "../studio/tree";
import { EmptyArt } from "../../components/EmptyArt";
import { cx } from "@/utils/cx";
import { t } from "@/i18n";

/** Types the preview can't draw on its own: they open in their own designer instead. */
const NO_PREVIEW = [
  "project",
  "theme",
  "menu_style",
  "structure",
  "query",
  "stage_query",
  "notification",
  "excel_import",
  "get",
  "workflow",
  "website",
  "widget",
  "widget_template",
];

/** Mongolian (and Russian) Cyrillic letters in Latin, for codes made from names. */
const LATIN: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "yo",
  ж: "j",
  з: "z",
  и: "i",
  й: "i",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  ө: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ү: "u",
  ф: "f",
  х: "kh",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "sh",
  ъ: "",
  ы: "y",
  ь: "i",
  э: "e",
  ю: "yu",
  я: "ya",
};

/** A name as snake case letters and digits (Cyrillic written in Latin). */
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[а-яёөү]/g, (c) => LATIN[c] ?? "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

/** Every row of the project, nested ones included. */
function flat(nodes: MetaParam[], out: MetaParam[] = []): MetaParam[] {
  for (const n of nodes) {
    out.push(n);
    if (n.children?.length) flat(n.children, out);
  }
  return out;
}

/**
 * The project manager: a project meta's metas in folders, laid out like the studio. Its params
 * map metas to it (ref_meta_id); a param without one is a folder, and parent_id nests them. The
 * left lists them, the middle shows the picked meta running, the right says what it is.
 * Changes save at once.
 */
export default function ProjectPage() {
  const { id } = useParams();
  const projectId = id ? Number(id) : null;
  const navigate = useNavigate();
  const [project, setProject] = useState<Meta | null>(null);
  const [savedRows, setRows] = useState<MetaParam[]>([]);
  // Folder names typed and not saved yet, shown in the tree at once (optimistic).
  const [labelLooks, setLabelLooks] = useState<Record<number, string>>({});
  const rows = useMemo(
    () => withLabels(savedRows, labelLooks),
    [savedRows, labelLooks],
  );
  const [options, setOptions] = useState<MetaOption[]>([]);
  const [types, setTypes] = useState<MetaType[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  // Metas opened from the tree, each in its own tab over the preview (row ids, in opening order).
  const [tabs, setTabs] = useState<number[]>([]);
  // The tabs as last kept in the project (null: not loaded yet, nothing to keep).
  const tabsSent = useRef<string | null>(null);
  const [dragTab, setDragTab] = useState<number | null>(null);
  const [dragRow, setDragRow] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<DropAt | null>(null);
  const [leftTabPicked, setLeftTab] = useState<
    "project" | "components" | "statuses" | "layers"
  >("project");
  // The workflow in front: its statuses without a transition, listed on the left.
  const [globalStatuses, setGlobalStatuses] = useState<WfmStatus[]>([]);
  const [addStatusSignal, setAddStatusSignal] = useState<{
    n: number;
    id: number;
    name?: string;
    global?: boolean;
    copy?: WfmStatus;
  }>({ n: 0, id: 0 });
  // A global status's right-click menu, and the one being renamed in the list.
  const [statusMenu, setStatusMenu] = useState<{
    status: WfmStatus;
    at: MenuAt;
  } | null>(null);
  // A global status asked about before it is deleted.
  const [deletingStatus, setDeletingStatus] = useState<WfmStatus | null>(null);
  const [statusDeleteBusy, setStatusDeleteBusy] = useState(false);
  const [renamingStatus, setRenamingStatus] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const changeGlobal = (st: WfmStatus, input: Partial<WfmStatus>) =>
    workflowApi
      .updateStatus(st.id, {
        code: st.code,
        name: st.name,
        label_name: st.label_name,
        color: st.color,
        meta_id: st.meta_id,
        ...input,
      })
      .then((x) =>
        setGlobalStatuses((list) =>
          list
            .map((y) => (y.id === x.id ? x : y))
            .sort((a, b) => a.name.localeCompare(b.name)),
        ),
      );
  // A new status's name, typed at the top of the Statuses list; null: not naming one.
  const [newStatus, setNewStatus] = useState<{
    name: string;
    global: boolean;
  } | null>(null);
  // Searching the global statuses listed on the left; null: not searching.
  const [statusSearch, setStatusSearch] = useState<string | null>(null);
  // Minimized side panels shrink to a rail of icons (kept per browser).
  const [leftMin, setLeftMin] = useState(
    () => localStorage.getItem("projectLeftMin") === "1",
  );
  const [leftW, setLeftW] = usePanelWidth("projectLeftWidth", LEFT_LIMITS);
  // The footer panel under the canvas: a query's columns, filters, SQL and results.
  const [footerH, setFooterH] = usePanelWidth(
    "projectFooterHeight",
    FOOTER_LIMITS,
  );
  const [footerHost, setFooterHost] = useState<HTMLElement | null>(null);
  // The Components tab with a query in front: its tables and queries to drag in.
  const [sourcesHost, setSourcesHost] = useState<HTMLElement | null>(null);
  const [layersHost, setLayersHost] = useState<HTMLElement | null>(null);
  // Open metas drawn in the drawing editor (drawn widget templates and widgets).
  const [drawingMetas, setDrawingMetas] = useState<Set<number>>(new Set());
  const [rightW, setRightW] = usePanelWidth("projectRightWidth", RIGHT_LIMITS);
  const [rightMin, setRightMin] = useState(
    () => localStorage.getItem("projectRightMin") === "1",
  );
  useEffect(
    () => localStorage.setItem("projectLeftMin", leftMin ? "1" : "0"),
    [leftMin],
  );
  useEffect(
    () => localStorage.setItem("projectRightMin", rightMin ? "1" : "0"),
    [rightMin],
  );
  // A part picked on the design canvas: its properties show in the left panel.
  const [partPicked, setPartPicked] = useState(false);
  const [propsHost, setPropsHost] = useState<HTMLDivElement | null>(null);
  // Slots above the right panel's scroller for its tab bars.
  const [propsTabs, setPropsTabs] = useState<HTMLDivElement | null>(null);
  // The settings tab shown (kept from meta to meta; falls back to General where it has none).
  const [settingsTab, setSettingsTab] = useState("general");
  const [settingsTabs, setSettingsTabs] = useState<HTMLDivElement | null>(null);
  // Bumped to let go of the picked part (back to the meta's settings).
  const [unpick, setUnpick] = useState(0);
  // The right panel: the meta's settings, or the picked part's properties.
  const [rightView, setRightView] = useState<"settings" | "properties">(
    "settings",
  );
  // The picked part's name, for the breadcrumb.
  const [partName, setPartName] = useState<string | null>(null);
  // Another tab or row in front: let go of the picked part.
  useEffect(() => {
    setPartPicked(false);
    setPartName(null);
    setUnpick((n) => n + 1);
  }, [selected]);
  const [compDrag, setCompDragState] = useState<PaletteItem | null>(null);
  // The drag as it starts, read by the canvas before React has drawn it (a quick drop comes first).
  const dragNow = useRef<{ comp: PaletteItem | null; row: number | null }>({
    comp: null,
    row: null,
  });
  const setCompDrag = (item: PaletteItem | null) => {
    dragNow.current.comp = item;
    setCompDragState(item);
  };
  // Counts components dropped on the canvas, so the right panel loads the meta's parts again.
  const [placedKey, setPlacedKey] = useState(0);
  // A component clicked on the left for the design canvas in front (added there, each n once).
  const [addSignal, setAddSignal] = useState<{
    n: number;
    item: Component;
  } | null>(null);
  const [canvasOver, setCanvasOver] = useState(false);
  // Per open tab: its parts on the design canvas, or the meta running. Design where it can be.
  const [design, setDesign] = useState<Record<number, boolean>>({});
  const [flowOn, setFlowOn] = useState<Record<number, boolean>>({});
  const flowOf = (tid: number, type: string | null | undefined) =>
    isAdmin && type === "form" && !!flowOn[tid];
  const designOf = (tid: number, type: string | null | undefined) =>
    design[tid] ?? componentsFor(type).length > 0;
  const [closed, setClosed] = useState<Set<number>>(new Set());
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const [view, setView] = useState<ProjectView>(() =>
    VIEWS.some((v) => v.id === localStorage.getItem("projectView"))
      ? (localStorage.getItem("projectView") as ProjectView)
      : "folders",
  );
  const [dialog, setDialog] = useState<
    | "new-project"
    | "open"
    | "add"
    | "new-meta"
    | "remove"
    | "rename-project"
    | "versions"
    | "import"
    | "bin"
    | "delete-meta"
    | "replace"
    | null
  >(null);
  // The explorer's undo and redo: the rows as they were before each change, and as they were before each undo.
  const [undoStack, setUndoStack] = useState<MetaParam[][]>([]);
  const [redoStack, setRedoStack] = useState<MetaParam[][]>([]);
  // A row cut or copied, waiting for Paste.
  const [clip, setClip] = useState<{ mode: "cut" | "copy"; id: number } | null>(
    null,
  );
  const [findText, setFindText] = useState("");
  // The centre's zoom (kept in this browser), and whether the page fills the screen.
  const [zoom, setZoomNow] = useState(() => {
    const kept = Number(localStorage.getItem("projectZoom"));
    return ZOOMS.includes(kept) ? kept : 1;
  });
  const setZoom = (z: number) => {
    setZoomNow(z);
    localStorage.setItem("projectZoom", String(z));
  };
  const zoomBy = (step: 1 | -1) => {
    const at = ZOOMS.indexOf(zoom);
    const next = ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, at + step))];
    if (next !== undefined) setZoom(next);
  };
  const [fullScreen, setFullScreen] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const onChange = () => setFullScreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggleFullScreen = () =>
    void (
      document.fullscreenElement
        ? document.exitFullscreen()
        : document.documentElement.requestFullscreen()
    ).catch(() => undefined);
  const [replaceText, setReplaceText] = useState("");
  // Whether the open project is in my Starred list.
  const [starred, setStarred] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [error, setError] = useState<string | null>(null);
  // The type picked on the toolbar's New meta menu (none: picked in the dialog).
  const [newType, setNewType] = useState<string | null>(null);
  // A meta's right-click menu in the explorer (the Metas page's, plus the project's own items).
  const [menu, setMenu] = useState<{ meta: Meta; at: MenuAt } | null>(null);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [menuRow, setMenuRow] = useState<number | null>(null);
  const [folderMenu, setFolderMenu] = useState<MenuAt | null>(null);
  // A new meta or folder being named in the tree: its type ("folder" for a folder) and the folder it goes in.
  const [adding, setAdding] = useState<{
    type: string;
    parent: number | null;
  } | null>(null);
  const codes = useMemo(() => new Set(options.map((o) => o.code)), [options]);
  // A meta just made: known to the page, and added to the project in parent, right after the
  // row after (the rows below it move down one), or at its end.
  async function placeNewMeta(m: Meta, parent: number | null, after?: number) {
    setOptions((o) => [
      ...o,
      { id: m.id, code: m.code, name: m.name, type: m.type?.code ?? null },
    ]);
    const list = parent
      ? (all.find((r) => r.id === parent)?.children ?? [])
      : rows;
    const at = after === undefined ? -1 : list.findIndex((r) => r.id === after);
    const index = at < 0 ? list.length : at + 1;
    const row = await metaApi.createParam(projectId!, {
      label_name: m.name,
      param_name: m.code,
      field_path: m.code,
      data_type: "string",
      ref_meta_id: m.id,
      parent_id: parent,
      order_number: index + 1,
      is_show: true,
    });
    for (const [i, r] of list.slice(index).entries())
      if (r.order_number !== index + i + 2)
        await metaApi.updateParam(r.id, { order_number: index + i + 2 });
    setSelected(row.id);
    // Opened at once, ready to build (it shows once the rows are read again).
    setTabs((open) => (open.includes(row.id) ? open : [...open, row.id]));
    setLeftMin(false);
  }
  // A new row named in the tree, in the picked folder (opened, in the folders view).
  function startAdding(type: string) {
    setLeftMin(false);
    setLeftTab("project");
    setView("folders");
    setSearch("");
    if (target !== null)
      setClosed((c) => {
        const next = new Set(c);
        next.delete(target);
        return next;
      });
    setAdding({ type, parent: target });
  }
  // The inline row's name: a folder, or a meta made (code from the name), put in its folder.
  function finishAdding(name: string | null) {
    const a = adding;
    setAdding(null);
    if (a?.type === "folder" && name) {
      const inFolder = a.parent
        ? (all.find((r) => r.id === a.parent)?.children?.length ?? 0)
        : rows.length;
      void change(async () => {
        const row = await metaApi.createParam(projectId!, {
          label_name: name,
          param_name: slug(name) || "folder",
          field_path: slug(name) || "folder",
          data_type: "string",
          parent_id: a.parent,
          order_number: inFolder + 1,
          is_show: true,
        });
        setSelected(row.id);
      });
      return;
    }
    const type = a && types.find((x) => x.code === a.type);
    if (!a || !name || !type) return;
    void change(async () => {
      const made = await metaApi.create({
        code: metaCode(name, a.type, codes),
        name,
        type_id: type.id,
        is_active: true,
      });
      await placeNewMeta({ ...made, type: made.type ?? type }, a.parent);
    });
  }
  // A new name: the meta's own name and its row's label, kept the same.
  function finishRename(rowId: number, name: string | null) {
    setRenaming(null);
    const row = all.find((r) => r.id === rowId);
    if (!name || !row) return;
    void change(async () => {
      if (row.ref_meta_id) {
        await metaApi.update(row.ref_meta_id, { name });
        setOptions((o) =>
          o.map((x) => (x.id === row.ref_meta_id ? { ...x, name } : x)),
        );
      }
      await metaApi.updateParam(rowId, { label_name: name });
    });
  }
  const [menuTags, setMenuTags] = useState<Tag[]>([]);
  const { isAdmin } = useAuth();
  async function openMenu(e: ReactMouseEvent<HTMLElement>) {
    const li = (e.target as HTMLElement).closest<HTMLElement>("[data-row]");
    if (!li) return;
    e.preventDefault();
    if (!li.dataset.meta) {
      const id = Number(li.dataset.row);
      setSelected(id);
      setMenuRow(id);
      setFolderMenu(
        menuAt({ clientX: e.clientX, clientY: e.clientY, currentTarget: li }),
      );
      return;
    }
    const at = menuAt({
      clientX: e.clientX,
      clientY: e.clientY,
      currentTarget: li,
    });
    setSelected(Number(li.dataset.row));
    setMenuRow(Number(li.dataset.row));
    try {
      const [meta, tags] = await Promise.all([
        metaApi.get(Number(li.dataset.meta)),
        menuTags.length ? menuTags : metaApi.tags(),
      ]);
      setMenuTags(tags);
      setMenu({ meta, at });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : t("It could not be loaded."),
      );
    }
  }
  const [busy, setBusy] = useState(false);

  // The right panel's changes wait here for the Save button (PendingSaves), each saved to its own place.
  const heldSaves = useRef(new Map<string, Pending>());
  const [heldCount, setHeldCount] = useState(0);
  const [saveRound, setSaveRound] = useState(0);
  const [savingAll, setSavingAll] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Moves whenever what is held changes (also its counts), to draw the status bar again.
  const [, setHeldVersion] = useState(0);
  // The last save that worked: when, and what it did.
  const [lastSaved, setLastSaved] = useState<{
    at: Date;
    counts: Required<PendingCounts>;
  } | null>(null);
  const saving = useRef(false);
  // The status bar tells how saves went: no toasts on this page.
  useEffect(() => quietWrites(), []);
  // Moves on every change; a save that failed is tried again by itself only once it moved.
  const changeTick = useRef(0);
  const failedAt = useRef(-1);
  const pendingSaves = useMemo<PendingRegistry>(
    () => ({
      put(key, entry) {
        const before = heldSaves.current.get(key);
        if (entry) {
          heldSaves.current.set(key, entry);
          if (
            !before ||
            JSON.stringify(before.draft ?? null) !==
              JSON.stringify(entry.draft ?? null)
          )
            changeTick.current++;
        } else if (!heldSaves.current.delete(key)) return;
        setHeldCount(heldSaves.current.size);
        setHeldVersion((v) => v + 1);
      },
      draft: <T,>(key: string) =>
        heldSaves.current.get(key)?.draft as T | undefined,
    }),
    // A new registry after each Save: the panels hold again what is still not saved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [saveRound],
  );
  /**
   * Saves what is held. by itself: the 30-second save or leaving (no toast or error dialog, and
   * not again after failing until something changed). The changes already show as made, so
   * nothing waits for it: what is changed meanwhile is held for the next one.
   */
  async function saveAll(byItself = false) {
    const list = [...heldSaves.current.entries()];
    if (saving.current || !list.length) return;
    if (byItself && failedAt.current === changeTick.current) return;
    saving.current = true;
    const tick = changeTick.current;
    heldSaves.current.clear();
    setHeldCount(0);
    setSavingAll(true);
    // Every write the panels make goes in one transaction: all saved, or none.
    const { failed } = await saveTogether(
      list.map(([, entry]) => entry.save),
      { quiet: true },
    );
    saving.current = false;
    failedAt.current = failed ? tick : -1;
    if (failed) {
      // Nothing was saved: all of it waits for the next Save, unless changed again meanwhile.
      for (const [key, entry] of list)
        if (!heldSaves.current.has(key)) heldSaves.current.set(key, entry);
    }
    setHeldCount(heldSaves.current.size);
    setSaveError(
      failed
        ? failed instanceof ApiError
          ? failed.message
          : t("Something went wrong. Try again.")
        : null,
    );
    setSavingAll(false);
    // Nothing is drawn again: the changes already show as made. Only what is read next is fresh.
    clearRenderCache();
    setSaveRound((r) => r + 1);
    if (!failed) {
      const done = countsOf(list.map(([, e]) => e));
      setLastSaved({ at: new Date(), counts: done });
      // Something made (a dashboard's new card: a chart and its project row): lists catch up.
      if (done.added) {
        void loadRows();
        void metaApi.options().then(setOptions, () => undefined);
      }
    }
  }
  const saveAllRef = useRef(saveAll);
  saveAllRef.current = saveAll;
  // By itself: every 30 seconds while something is held, when the browser tab is left, and on
  // leaving the page (the save still goes, as the panels' saves keep their last values).
  useEffect(() => {
    const every = window.setInterval(
      () => void saveAllRef.current(true),
      30_000,
    );
    const onHide = () => {
      if (document.visibilityState === "hidden") void saveAllRef.current(true);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.clearInterval(every);
      document.removeEventListener("visibilitychange", onHide);
      void saveAllRef.current(true);
    };
  }, []);
  // Ctrl+S saves; leaving the page with changes not saved asks first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveAllRef.current();
      }
    };
    const onLeave = (e: BeforeUnloadEvent) => {
      if (heldSaves.current.size) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, []);

  const loadRows = useCallback(async () => {
    if (!projectId) return;
    setRows(await metaApi.params(projectId));
  }, [projectId]);

  useEffect(() => {
    let live = true;
    setError(null);
    Promise.all([metaApi.options(), metaApi.types()]).then(
      ([o, ty]) => {
        if (!live) return;
        setOptions(o);
        setTypes(ty);
      },
      () => undefined,
    );
    if (projectId) {
      setProject(null);
      setSelected(null);
      tabsSent.current = null;
      setStarred(false);
      libraryApi.get().then(
        (l) =>
          live && setStarred(l.starred.some((e) => e.meta_id === projectId)),
        () => undefined,
      );
      Promise.all([metaApi.get(projectId), metaApi.params(projectId)]).then(
        ([m, p]) => {
          if (!live) return;
          setProject(m);
          setRows(p);
          // Opens as it was left: its tabs and the row in front (json_config.tabs).
          const kept = m.json_config?.tabs as
            { open?: number[]; active?: number | null } | undefined;
          const open = Array.isArray(kept?.open) ? kept.open : [];
          setTabs(open);
          setSelected(kept?.active ?? null);
          tabsSent.current = JSON.stringify({
            open,
            active: kept?.active ?? null,
          });
        },
        (err) =>
          live &&
          setError(
            err instanceof ApiError
              ? err.message
              : t("This project could not be loaded."),
          ),
      );
    }
    return () => {
      live = false;
    };
  }, [projectId]);

  const byId = useMemo(() => new Map(options.map((o) => [o.id, o])), [options]);
  const all = useMemo(() => flat(rows), [rows]);
  const folderIds = all.flatMap((r) => (r.ref_meta_id ? [] : [r.id]));
  const current = all.find((r) => r.id === selected) ?? null;
  // Settings of metas opened here stay mounted (hidden): what is typed in them waits for Save.
  const [settingsIds, setSettingsIds] = useState<number[]>([]);
  const currentMeta = current?.ref_meta_id
    ? (byId.get(current.ref_meta_id) ?? null)
    : null;
  if (currentMeta && !settingsIds.includes(currentMeta.id))
    setSettingsIds([...settingsIds, currentMeta.id]);
  const siblings = current
    ? current.parent_id
      ? (all.find((r) => r.id === current.parent_id)?.children ?? [])
      : rows
    : [];
  const position = current
    ? siblings.findIndex((s) => s.id === current.id)
    : -1;
  const mapped = new Set(
    all.flatMap((r) => (r.ref_meta_id ? [r.ref_meta_id] : [])),
  );
  // New rows go into the picked folder, or the picked row's folder.
  const target = current
    ? current.ref_meta_id
      ? (current.parent_id ?? null)
      : current.id
    : null;

  const openTabs = tabs.filter((tid) =>
    all.some((r) => r.id === tid && r.ref_meta_id),
  );

  // Open tabs and the row in front are kept in the project shortly after they change.
  const tabsNow = JSON.stringify({ open: openTabs, active: selected });
  useEffect(() => {
    if (!projectId || tabsSent.current === null || tabsSent.current === tabsNow)
      return;
    const timer = window.setTimeout(() => {
      tabsSent.current = tabsNow;
      void metaApi
        .saveTabs(projectId, JSON.parse(tabsNow))
        .catch(() => (tabsSent.current = ""));
    }, 800);
    return () => window.clearTimeout(timer);
  }, [projectId, tabsNow]);

  /** Picks a row; a meta also opens in a tab, or its tab comes to the front. */
  function pick(rid: number) {
    setSelected(rid);
    if (all.find((r) => r.id === rid)?.ref_meta_id)
      setTabs((open) => (open.includes(rid) ? open : [...open, rid]));
  }

  /**
   * Puts a dragged row before or after another, into a folder, or at the end of the top level
   * (target null), then renumbers that folder's rows. A folder never goes inside itself.
   */
  function dropRow(dragId: number, at: DropAt) {
    const drag = all.find((r) => r.id === dragId);
    const target = at.id === null ? null : all.find((r) => r.id === at.id);
    if (!drag || (at.id !== null && !target) || at.id === dragId) return;
    if (target && flat(drag.children ?? []).some((r) => r.id === target.id))
      return;
    const parent = !target
      ? null
      : at.zone === "into"
        ? target.id
        : (target.parent_id ?? null);
    const list = (
      parent ? (all.find((r) => r.id === parent)?.children ?? []) : rows
    ).filter((r) => r.id !== dragId);
    const index =
      !target || at.zone === "into"
        ? list.length
        : list.findIndex((r) => r.id === target.id) +
          (at.zone === "after" ? 1 : 0);
    list.splice(index, 0, drag);
    if (parent) setClosed((c) => new Set([...c].filter((x) => x !== parent)));
    void change(async () => {
      for (const [i, r] of list.entries()) {
        if (r.id === dragId)
          await metaApi.updateParam(r.id, {
            parent_id: parent,
            order_number: i + 1,
          });
        else if (r.order_number !== i + 1)
          await metaApi.updateParam(r.id, { order_number: i + 1 });
      }
    });
  }

  const treeDrag: TreeDrag = {
    dragId: dragRow,
    dropAt,
    start: (id) => {
      dragNow.current.row = id;
      setDragRow(id);
    },
    hover: setDropAt,
    drop: () => {
      if (dragRow !== null && dropAt) dropRow(dragRow, dropAt);
      dragNow.current.row = null;
      setDragRow(null);
      setDropAt(null);
    },
    end: () => {
      dragNow.current.row = null;
      setDragRow(null);
      setDropAt(null);
    },
  };

  // The meta in the front tab: components go to it.
  const frontMeta =
    current?.ref_meta_id && openTabs.includes(current.id) ? currentMeta : null;
  const workflowInFront = frontMeta?.type === "workflow";
  // The Components tab shows only while the meta in front has things to add from it.
  const componentsInFront =
    !!frontMeta &&
    (componentsFor(frontMeta.type).length > 0 ||
      frontMeta.type === "dashboard" ||
      (frontMeta.type === "query" && isAdmin));
  useEffect(() => {
    if (!workflowInFront) return;
    let live = true;
    workflowApi.globalStatuses().then(
      (list) => live && setGlobalStatuses(list),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [workflowInFront]);
  // A drawing in front: its layers in the left panel, as the Layers tab. Its tab says once loaded.
  const drawingInFront = !!frontMeta && drawingMetas.has(frontMeta.id);
  // Coming to the front, a drawing shows its layers (back to them each time, as the canvas needs them).
  useEffect(() => {
    if (drawingInFront) setLeftTab("layers");
  }, [drawingInFront, frontMeta?.id]);
  const leftTab =
    (leftTabPicked === "layers" && !drawingInFront) ||
    (leftTabPicked === "statuses" && !workflowInFront) ||
    (leftTabPicked === "components" && !componentsInFront)
      ? "project"
      : leftTabPicked;
  const showProps = rightView === "properties" && partPicked && !!frontMeta;
  // Which rail icon is lit: Properties, a rail settings tab, or Settings for the rest.
  const on = (id: string) =>
    id === "properties"
      ? showProps
      : id === "settings"
        ? !showProps && !RAIL_TABS.includes(settingsTab)
        : !showProps && settingsTab === id;
  const allOpen = folderIds.every((id) => !closed.has(id));
  // What the canvas takes while dragging: a component, or a meta of the project from the tree.
  const dragMetaId =
    dragRow !== null
      ? (all.find((r) => r.id === dragRow)?.ref_meta_id ?? null)
      : null;
  const itemFor = (comp: PaletteItem | null, metaId: number | null) =>
    comp ??
    (frontMeta && metaId && metaId !== frontMeta.id
      ? metaComponent(frontMeta.type, byId.get(metaId))
      : null);
  const canvasItem = itemFor(compDrag, dragMetaId);
  /** The meta of the explorer row being dragged now, even before the drag has been drawn. */
  const draggedMetaId = () => {
    const row = dragNow.current.row ?? dragRow;
    return row !== null ? (all.find((r) => r.id === row)?.ref_meta_id ?? null) : null;
  };
  // A form whose process flow is in front takes forms, stage queries and gets as steps.
  const flowStep =
    frontMeta && selected !== null && flowOf(selected, frontMeta.type) && dragMetaId && dragMetaId !== frontMeta.id
      ? byId.get(dragMetaId)
      : undefined;
  const flowStepOk = !!flowStep && ["form", "stage_query", "get"].includes(flowStep.type ?? "");
  /** What is being dragged now, even before the drag has been drawn. */
  const draggedNow = () =>
    canvasItem ??
    itemFor(
      dragNow.current.comp,
      dragNow.current.row !== null
        ? (all.find((r) => r.id === dragNow.current.row)?.ref_meta_id ?? null)
        : null,
    );

  /** Saves a component on a meta, then reloads the open previews to show it. */
  function placeComponent(metaId: number, item: PaletteItem) {
    void change(async () => {
      await addComponent(metaId, item);
      clearRenderCache();
      setPreviewKey((k) => k + 1);
      setPlacedKey((k) => k + 1);
    });
  }

  /**
   * A new card (a figure chart) on a dashboard, shown at once; with the next save its chart is
   * made and put in the project beside the dashboard, to be opened to pick its data.
   */
  function addCard(dashboard: MetaOption, row: MetaParam) {
    const chartType = types.find((x) => x.code === "chart");
    if (!chartType || !projectId) return;
    const taken = new Set([
      ...options.map((o) => o.code),
      ...dashboardFields(dashboard.id),
    ]);
    let n = 1;
    while (taken.has(`${dashboard.code}_card_${n}`)) n++;
    const code = `${dashboard.code}_card_${n}`;
    const name = t("Card {n}", { n });
    const beside = row.parent_id
      ? (all.find((x) => x.id === row.parent_id)?.children ?? [])
      : rows;
    changeDashboard(dashboard.id, (cards) => [
      ...cards,
      {
        key: newCardKey(),
        chart: null,
        label: name,
        field: code,
        w: 3,
        h: 1,
        config: {},
        newChart: {
          code,
          name,
          typeId: chartType.id,
          projectId,
          parentId: row.parent_id ?? null,
          projectOrder: beside.length + 1,
        },
      },
    ]);
  }

  /**
   * A component clicked or dropped on the canvas in front: the design canvas and a dashboard
   * take it as a change shown at once (saved with the rest); others get it straight away.
   */
  function addToFront(item: Component) {
    if (!frontMeta || selected === null) return;
    if (designOf(selected, frontMeta.type) && !item.formId) {
      setAddSignal((s) => ({ n: (s?.n ?? 0) + 1, item }));
      return;
    }
    if (frontMeta.type === "dashboard") {
      const values = item.make({
        taken: dashboardFields(frontMeta.id),
        screen: null,
      }).node.values as Partial<MetaParam>;
      if (!values.ref_meta_id) return;
      const dashboardId = frontMeta.id;
      const config = (values.json_config ?? {}) as Record<string, unknown>;
      changeDashboard(dashboardId, (cards) => [
        ...cards,
        {
          key: newCardKey(),
          chart: values.ref_meta_id!,
          label: values.label_name ?? null,
          field: values.field_path ?? `chart_${values.ref_meta_id}`,
          w: Number(config.w) || 6,
          h: Number(config.h) || 2,
          config: {},
        },
      ]);
      return;
    }
    placeComponent(frontMeta.id, item);
  }

  /** Closes a tab; closing the one in front brings up its neighbour. */
  function closeTab(rid: number) {
    const at = openTabs.indexOf(rid);
    const rest = openTabs.filter((x) => x !== rid);
    setTabs(rest);
    if (selected === rid)
      setSelected(rest[Math.min(at, rest.length - 1)] ?? null);
  }

  /** Runs a change, then reloads the rows; errors show above the panels. */
  async function change(work: () => Promise<unknown>, record = true) {
    setBusy(true);
    setError(null);
    if (record) {
      setUndoStack((u) => [...u.slice(-49), plainRows(all)]);
      setRedoStack([]);
    }
    try {
      await work();
      await loadRows();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : t("Something went wrong. Try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  /** Maps metas to the project, after the rows of the target folder; ones already in it are left out. */
  function addMetas(
    ids: number[],
    named?: Map<number, { code: string; name: string }>,
  ) {
    const fresh = ids.filter((m) => !mapped.has(m) && m !== projectId);
    if (!projectId || !fresh.length) return;
    const inFolder = target
      ? (all.find((r) => r.id === target)?.children?.length ?? 0)
      : rows.length;
    void change(async () => {
      for (const [i, metaId] of fresh.entries()) {
        const m = named?.get(metaId) ?? byId.get(metaId);
        await metaApi.createParam(projectId, {
          label_name: m?.name ?? null,
          param_name: m?.code ?? `meta_${metaId}`,
          field_path: m?.code ?? `meta_${metaId}`,
          data_type: "string",
          ref_meta_id: metaId,
          parent_id: target,
          order_number: inFolder + i + 1,
          is_show: true,
        });
      }
    });
  }

  /** Puts the project's rows back as they were in a snapshot: made again, taken out or changed. Ids made again are mapped in both stacks. */
  async function restoreRows(snapshot: MetaParam[]) {
    if (!projectId) return;
    const now = plainRows(flat(await metaApi.params(projectId)));
    const nowIds = new Set(now.map((r) => r.id));
    const keep = new Set(snapshot.map((r) => r.id));
    const depth = (r: MetaParam, list: MetaParam[]): number => {
      let d = 0;
      for (let p = r.parent_id; p !== null; d++)
        p = list.find((x) => x.id === p)?.parent_id ?? null;
      return d;
    };
    // Out: the deepest first.
    for (const r of now
      .filter((r) => !keep.has(r.id))
      .sort((a, b) => depth(b, now) - depth(a, now)))
      await metaApi.removeParam(r.id).catch(() => undefined);
    // Back in: parents first, under their new ids.
    const made = new Map<number, number>();
    for (const r of snapshot
      .filter((r) => !nowIds.has(r.id))
      .sort((a, b) => depth(a, snapshot) - depth(b, snapshot))) {
      const row = await metaApi.createParam(projectId, {
        label_name: r.label_name,
        param_name: r.param_name,
        field_path: r.field_path,
        data_type: r.data_type,
        ref_meta_id: r.ref_meta_id,
        parent_id:
          r.parent_id === null ? null : (made.get(r.parent_id) ?? r.parent_id),
        order_number: r.order_number,
        is_show: true,
      });
      made.set(r.id, row.id);
    }
    // Changed: name, folder, place.
    for (const r of snapshot) {
      const was = now.find((x) => x.id === r.id);
      if (!was) continue;
      const parent =
        r.parent_id === null ? null : (made.get(r.parent_id) ?? r.parent_id);
      if (
        was.label_name !== r.label_name ||
        was.parent_id !== parent ||
        was.order_number !== r.order_number
      )
        await metaApi.updateParam(r.id, {
          label_name: r.label_name,
          parent_id: parent,
          order_number: r.order_number,
        });
    }
    if (made.size) {
      const remap = (list: MetaParam[][]) =>
        list.map((snap) =>
          snap.map((r) => ({
            ...r,
            id: made.get(r.id) ?? r.id,
            parent_id:
              r.parent_id === null
                ? null
                : (made.get(r.parent_id) ?? r.parent_id),
          })),
        );
      setUndoStack(remap);
      setRedoStack(remap);
    }
  }
  function undo() {
    const snap = undoStack.at(-1);
    if (!snap) return;
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, plainRows(all)]);
    void change(() => restoreRows(snap), false);
  }
  function redo() {
    const snap = redoStack.at(-1);
    if (!snap) return;
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, plainRows(all)]);
    void change(() => restoreRows(snap), false);
  }
  // Paste goes into the folder picked, or the folder of the meta picked.
  const clipRow = clip ? (all.find((r) => r.id === clip.id) ?? null) : null;
  const pasteBlocked =
    !clipRow ||
    (clip?.mode === "cut" &&
      (target === clipRow.id ||
        flat(clipRow.children ?? []).some((r) => r.id === target)));
  function paste() {
    if (!clip || !clipRow || pasteBlocked) return;
    const list = target
      ? (all.find((r) => r.id === target)?.children ?? [])
      : rows;
    if (clip.mode === "cut") {
      setClip(null);
      void change(() =>
        metaApi.updateParam(clipRow.id, {
          parent_id: target,
          order_number: list.length + 1,
        }),
      );
      return;
    }
    const meta = clipRow.ref_meta_id ? byId.get(clipRow.ref_meta_id) : null;
    if (!meta) return;
    void change(async () => placeNewMeta(await metaApi.copy(meta.id), target));
  }
  function startFind() {
    setLeftMin(false);
    setLeftTab("project");
    setView("folders");
    setSearching(true);
    window.setTimeout(
      () =>
        document
          .querySelector<HTMLInputElement>(
            `input[aria-label="${t("Search the project")}"]`,
          )
          ?.focus(),
      50,
    );
  }
  /** The name a row shows: its label, else its meta's. */
  const shownName = (r: MetaParam) =>
    r.label_name || (r.ref_meta_id ? byId.get(r.ref_meta_id)?.name : "") || "";
  const replaceHits = findText
    ? all.filter((r) =>
        shownName(r).toLowerCase().includes(findText.toLowerCase()),
      )
    : [];
  function replaceAll() {
    const find = findText;
    // Every match, any case, as plain text.
    const swap = (name: string) => {
      const low = name.toLowerCase();
      const what = find.toLowerCase();
      let out = "";
      let i = 0;
      for (let j = low.indexOf(what); j >= 0; j = low.indexOf(what, i)) {
        out += name.slice(i, j) + replaceText;
        i = j + what.length;
      }
      return out + name.slice(i);
    };
    const hits = replaceHits;
    setDialog(null);
    void change(async () => {
      await Promise.all(
        hits.map(async (r) => {
          const name = swap(shownName(r));
          await metaApi.updateParam(r.id, { label_name: name });
          if (r.ref_meta_id) await metaApi.update(r.ref_meta_id, { name });
        }),
      );
      await metaApi.options().then(setOptions);
    });
  }

  /** Puts metas just made by another (a structure's grid and form) right after its row, in its folder. */
  function addAfterMeta(sourceId: number, made: number[]) {
    const row = all.find((r) => r.ref_meta_id === sourceId);
    const fresh = made.filter((m) => !mapped.has(m));
    if (!projectId || !row || !fresh.length) return;
    const list = row.parent_id
      ? (all.find((r) => r.id === row.parent_id)?.children ?? [])
      : rows;
    const at = list.findIndex((r) => r.id === row.id);
    void change(async () => {
      const metas = await Promise.all(fresh.map((m) => metaApi.get(m)));
      setOptions((o) => [
        ...o,
        ...metas.map((m) => ({
          id: m.id,
          code: m.code,
          name: m.name,
          type: m.type?.code ?? null,
        })),
      ]);
      // Later rows move down to make room.
      await Promise.all(
        list.slice(at + 1).map((r, i) =>
          metaApi.updateParam(r.id, {
            order_number: at + 2 + metas.length + i,
          }),
        ),
      );
      await Promise.all(
        metas.map((m, i) =>
          metaApi.createParam(projectId, {
            label_name: m.name,
            param_name: m.code,
            field_path: m.code,
            data_type: "string",
            ref_meta_id: m.id,
            parent_id: row.parent_id,
            order_number: at + 2 + i,
            is_show: true,
          }),
        ),
      );
    });
  }

  function move(step: -1 | 1) {
    if (!current) return;
    const other = siblings[position + step];
    if (!other) return;
    void change(async () => {
      await metaApi.updateParam(current.id, {
        order_number: other.order_number,
      });
      await metaApi.updateParam(other.id, {
        order_number: current.order_number,
      });
    });
  }

  const visible = (n: MetaParam): boolean => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const m = n.ref_meta_id ? byId.get(n.ref_meta_id) : null;
    return (
      `${n.label_name ?? ""} ${m?.name ?? ""} ${m?.code ?? ""}`
        .toLowerCase()
        .includes(q) || !!n.children?.some(visible)
    );
  };

  // The toolbar: each button with its short name, and a key that does the same (see onToolKey).
  const tools: ToolDef[] = [
    {
      id: "new-project",
      group: 1,
      icon: Plus,
      label: t("New project…"),
      short: t("New"),
      keys: "Alt+N",
      run: () => setDialog("new-project"),
    },
    {
      id: "open",
      group: 1,
      icon: Folder,
      label: t("Open project…"),
      short: t("Open"),
      keys: "Ctrl+O",
      run: () => setDialog("open"),
    },
    {
      id: "add",
      group: 2,
      icon: Briefcase01,
      label: t("Add metas…"),
      short: t("Add metas"),
      keys: "Alt+A",
      run: () => setDialog("add"),
      disabled: !project,
    },
    {
      id: "new-meta",
      group: 2,
      icon: Edit05,
      label: t("New meta…"),
      short: t("New meta"),
      keys: "Alt+M",
      run: () => {
        setNewType(null);
        setDialog("new-meta");
      },
      disabled: !project,
    },
    {
      id: "folder",
      group: 2,
      icon: FolderPlus,
      label: t("New folder…"),
      short: t("Folder"),
      keys: "Alt+Shift+N",
      run: () => startAdding("folder"),
      disabled: !project,
    },
    {
      id: "up",
      group: 3,
      icon: ArrowUp,
      label: t("Move earlier"),
      short: t("Up"),
      keys: "Alt+ArrowUp",
      run: () => move(-1),
      disabled: !current || position <= 0 || busy,
    },
    {
      id: "down",
      group: 3,
      icon: ArrowDown,
      label: t("Move later"),
      short: t("Down"),
      keys: "Alt+ArrowDown",
      run: () => move(1),
      disabled:
        !current || position < 0 || position >= siblings.length - 1 || busy,
    },
    {
      id: "remove",
      group: 3,
      icon: Trash01,
      label: t("Remove from project"),
      short: t("Remove"),
      keys: "Shift+Delete",
      run: () => setDialog("remove"),
      disabled: !current,
      danger: true,
    },
    // In the menus only.
    {
      id: "rename",
      group: 3,
      icon: Edit05,
      label: t("Rename"),
      short: t("Rename"),
      keys: "F2",
      run: () => {
        if (!current) return;
        setView("folders");
        setRenaming(current.id);
      },
      disabled: !current,
      hidden: true,
    },
    {
      id: "undo",
      group: 5,
      icon: ReverseLeft,
      label: t("Undo"),
      short: t("Undo"),
      keys: "Ctrl+Z",
      run: undo,
      disabled: !undoStack.length || busy,
      hidden: true,
      textKeys: true,
    },
    {
      id: "redo",
      group: 5,
      icon: ReverseRight,
      label: t("Redo"),
      short: t("Redo"),
      keys: "Ctrl+Y",
      run: redo,
      disabled: !redoStack.length || busy,
      hidden: true,
      textKeys: true,
    },
    {
      id: "cut",
      group: 5,
      icon: Scissors01,
      label: t("Cut"),
      short: t("Cut"),
      keys: "Ctrl+X",
      run: () => current && setClip({ mode: "cut", id: current.id }),
      disabled: !current,
      hidden: true,
      textKeys: true,
    },
    {
      id: "copy",
      group: 5,
      icon: Copy01,
      label: t("Copy"),
      short: t("Copy"),
      keys: "Ctrl+C",
      run: () => current && setClip({ mode: "copy", id: current.id }),
      // A folder isn't copied: a meta is, as a new meta.
      disabled: !current?.ref_meta_id,
      hidden: true,
      textKeys: true,
    },
    {
      id: "paste",
      group: 5,
      icon: Clipboard,
      label: clip?.mode === "copy" ? t("Paste a copy") : t("Paste"),
      short: t("Paste"),
      keys: "Ctrl+V",
      run: paste,
      disabled: pasteBlocked || busy,
      hidden: true,
      textKeys: true,
    },
    {
      id: "delete-meta",
      group: 5,
      icon: Trash03,
      label: t("Delete meta…"),
      short: t("Delete"),
      keys: "",
      run: () => setDialog("delete-meta"),
      disabled: !currentMeta,
      hidden: true,
      danger: true,
    },
    {
      id: "find",
      group: 5,
      icon: SearchLg,
      label: t("Find"),
      short: t("Find"),
      keys: "Ctrl+F",
      run: startFind,
      disabled: !project,
      hidden: true,
    },
    {
      id: "replace",
      group: 5,
      icon: Repeat04,
      label: t("Replace…"),
      short: t("Replace"),
      keys: "Ctrl+H",
      run: () => {
        setFindText("");
        setReplaceText("");
        setDialog("replace");
      },
      disabled: !project,
      hidden: true,
    },
    {
      id: "zoom-in",
      group: 6,
      icon: ZoomIn,
      label: t("Zoom in"),
      short: t("Zoom in"),
      keys: "Ctrl+=",
      run: () => zoomBy(1),
      disabled: zoom >= ZOOMS[ZOOMS.length - 1],
      hidden: true,
    },
    {
      id: "zoom-out",
      group: 6,
      icon: ZoomOut,
      label: t("Zoom out"),
      short: t("Zoom out"),
      keys: "Ctrl+-",
      run: () => zoomBy(-1),
      disabled: zoom <= ZOOMS[0],
      hidden: true,
    },
    {
      id: "zoom-reset",
      group: 6,
      icon: SearchLg,
      label: t("Actual size ({n}%)", { n: Math.round(zoom * 100) }),
      short: t("Actual size"),
      keys: "Ctrl+0",
      run: () => setZoom(1),
      disabled: zoom === 1,
      hidden: true,
    },
    {
      id: "full-screen",
      group: 6,
      icon: Expand01,
      label: t("Full screen"),
      short: t("Full screen"),
      keys: "F11",
      run: toggleFullScreen,
      hidden: true,
    },
    {
      id: "close-tab",
      group: 4,
      icon: XClose,
      label: t("Close tab"),
      short: t("Close tab"),
      keys: "Alt+W",
      run: () =>
        selected !== null && openTabs.includes(selected) && closeTab(selected),
      disabled: selected === null || !openTabs.includes(selected),
      hidden: true,
    },
  ];
  const tool = (id: string) => tools.find((x) => x.id === id)!;
  async function toggleStar() {
    if (!projectId) return;
    const was = starred;
    setStarred(!was);
    try {
      await (was ? libraryApi.unstar(projectId) : libraryApi.star(projectId));
    } catch (err) {
      setStarred(was);
      setError(errorText(err, t("The star could not be changed.")));
    }
  }
  // The project and every meta in it, as one .metas.json file.
  async function exportProject() {
    if (!projectId) return;
    try {
      await metaApi.exportFile([projectId, ...mapped], false);
    } catch (err) {
      setError(errorText(err, t("The project could not be exported.")));
    }
  }
  const setViewKept = (v: ProjectView) => {
    setView(v);
    localStorage.setItem("projectView", v);
  };
  // The menu bar: the toolbar's actions and more, by what they act on.
  const menus: MenuDef[] = [
    {
      label: t("File"),
      items: [
        tool("new-project"),
        tool("open"),
        "separator",
        {
          id: "save",
          label: t("Save"),
          keys: "Ctrl+S",
          run: () => void saveAll(),
          disabled: heldCount === 0 || savingAll,
        },
        "separator",
        {
          id: "rename-project",
          label: t("Rename project…"),
          run: () => {
            setProjectName(project?.name ?? "");
            setDialog("rename-project");
          },
          disabled: !project,
        },
        {
          id: "star",
          label: starred ? t("Unstar") : t("Star"),
          run: () => void toggleStar(),
          disabled: !project,
        },
        {
          id: "versions",
          label: t("Versions…"),
          run: () => setDialog("versions"),
          disabled: !project || !isAdmin,
        },
        "separator",
        {
          id: "import",
          label: t("Import…"),
          run: () => setDialog("import"),
          disabled: !project,
        },
        {
          id: "export",
          label: t("Export"),
          run: () => void exportProject(),
          disabled: !project,
        },
        "separator",
        tool("close-tab"),
        {
          id: "close-all",
          label: t("Close all tabs"),
          run: () => setTabs([]),
          disabled: !openTabs.length,
        },
        "separator",
        {
          id: "bin",
          label: t("Move to bin…"),
          run: () => setDialog("bin"),
          disabled: !project,
          danger: true,
        },
        {
          id: "back",
          label: t("Back to metas"),
          run: () => navigate("/metas"),
        },
      ],
    },
    {
      label: t("Edit"),
      items: [
        tool("undo"),
        tool("redo"),
        "separator",
        tool("cut"),
        tool("copy"),
        tool("paste"),
        tool("delete-meta"),
        "separator",
        tool("find"),
        tool("replace"),
        "separator",
        tool("add"),
        tool("new-meta"),
        tool("folder"),
        "separator",
        tool("rename"),
        tool("up"),
        tool("down"),
        "separator",
        tool("remove"),
      ],
    },
    {
      label: t("View"),
      items: [
        ...VIEWS.map((v) => ({
          id: `view-${v.id}`,
          label: t(v.label),
          checked: view === v.id,
          run: () => setViewKept(v.id),
        })),
        "separator",
        {
          id: "fold",
          label: allOpen ? t("Collapse all") : t("Expand all"),
          run: () => setClosed(allOpen ? new Set(folderIds) : new Set()),
          disabled: !folderIds.length || view !== "folders",
        },
        {
          id: "search",
          label: t("Search the project"),
          run: () => setSearching(true),
          disabled: !project,
        },
        "separator",
        {
          id: "left",
          label: t("Left panel"),
          checked: !leftMin,
          run: () => setLeftMin((v) => !v),
        },
        {
          id: "right",
          label: t("Right panel"),
          checked: !rightMin,
          run: () => setRightMin((v) => !v),
        },
        "separator",
        tool("zoom-in"),
        tool("zoom-out"),
        tool("zoom-reset"),
        "separator",
        { ...tool("full-screen"), checked: fullScreen },
      ],
    },
  ];
  const toolsRef = useRef(tools);
  toolsRef.current = tools;
  const dialogRef = useRef(dialog);
  dialogRef.current = dialog;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Not while a dialog is open, nor (but Ctrl+O) while typing in a box.
      if (dialogRef.current || e.repeat) return;
      const el = e.target as HTMLElement | null;
      const typing =
        !!el &&
        (el.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
      const tool = toolsRef.current.find((x) => matchesKeys(e, x.keys));
      if (!tool || tool.disabled || (typing && !e.ctrlKey && !e.metaKey))
        return;
      if (tool.textKeys && (typing || !!window.getSelection()?.toString()))
        return;
      e.preventDefault();
      tool.run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <InspectorTabsSlot.Provider value={propsTabs}>
      <PendingSaves.Provider value={pendingSaves}>
        <div className="flex h-dvh flex-col overflow-hidden bg-primary text-primary">
          <header className="flex h-11 shrink-0 items-center gap-3 border-b border-secondary px-3">
            <Link
              to="/metas"
              aria-label={t("Back to metas")}
              className="flex items-center rounded-md outline-focus-ring focus-visible:outline-2"
            >
              <LogoMark />
            </Link>
            <span className="text-sm font-semibold text-primary">
              {t("Project manager")}
            </span>
            {project && (
              <>
                <span
                  className="h-5 w-px shrink-0 bg-border-secondary"
                  aria-hidden="true"
                />
                <span
                  className={cx(
                    "truncate text-sm",
                    current ? "text-tertiary" : "text-secondary",
                  )}
                >
                  {project.name}
                </span>
              </>
            )}
            {current && (
              <>
                <ChevronRight className="size-4 shrink-0 text-fg-quaternary" />
                <span
                  className={cx(
                    "flex min-w-0 items-center gap-1.5 text-sm",
                    partPicked && partName
                      ? "text-tertiary"
                      : "font-medium text-secondary",
                  )}
                >
                  {currentMeta ? (
                    <span className="size-4 shrink-0 [&>span]:size-4 [&>span]:rounded [&_svg]:size-2.5">
                      <TypeIcon code={currentMeta.type} size="sm" />
                    </span>
                  ) : (
                    <Folder className="size-4 shrink-0 text-fg-quaternary" />
                  )}
                  <span className="truncate">
                    {current.label_name || currentMeta?.name || t("Folder")}
                  </span>
                </span>
              </>
            )}
            {current && partPicked && partName && (
              <>
                <ChevronRight className="size-4 shrink-0 text-fg-quaternary" />
                <span className="truncate text-sm font-medium text-secondary">
                  {partName}
                </span>
              </>
            )}
          </header>

          <div className="flex h-9 shrink-0 items-center border-b border-secondary px-1.5">
            <MenuBar menus={menus} />
          </div>

          <div
            className="flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-b border-secondary bg-secondary_alt px-2"
            role="toolbar"
            aria-label={t("Toolbar")}
          >
            {tools
              .filter((x) => !x.hidden)
              .map((tool, i) => (
                <Fragment key={tool.id}>
                  {i > 0 && tools[i - 1].group !== tool.group && <Sep />}
                  <Tool tool={tool} />
                </Fragment>
              ))}
          </div>

          {error && (
            <div className="shrink-0 px-3 pt-3">
              <Alert>{error}</Alert>
            </div>
          )}

          {!projectId ? (
            <StartScreen
              options={options}
              onNew={() => setDialog("new-project")}
              onOpen={(pid) => navigate(`/projects/${pid}`)}
            />
          ) : !project ? (
            !error && (
              <div className="m-6 h-80 animate-pulse rounded-xl bg-secondary motion-reduce:animate-none" />
            )
          ) : (
            <div className="flex min-h-0 flex-1">
              {leftMin && (
                <nav
                  className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-secondary py-3"
                  aria-label={t("Left panel")}
                >
                  <ButtonUtility
                    size="sm"
                    color="tertiary"
                    icon={ChevronRightDouble}
                    tooltip={t("Show panel")}
                    tooltipPlacement="right"
                    aria-label={t("Show panel")}
                    onPress={() => setLeftMin(false)}
                  />
                  {(
                    [
                      { id: "project", label: t("Explorer"), icon: Folder },
                      ...(componentsInFront
                        ? [
                            {
                              id: "components" as const,
                              label: t("Components"),
                              icon: PuzzlePiece01,
                            },
                          ]
                        : []),
                      ...(workflowInFront
                        ? [
                            {
                              id: "statuses" as const,
                              label: t("Statuses"),
                              icon: Dataflow04,
                            },
                          ]
                        : []),
                      ...(drawingInFront
                        ? [
                            {
                              id: "layers" as const,
                              label: t("Layers"),
                              icon: LayersThree01,
                            },
                          ]
                        : []),
                    ] as const
                  ).map((b) => (
                    <ButtonUtility
                      key={b.id}
                      size="sm"
                      color="tertiary"
                      icon={b.icon}
                      tooltip={b.label}
                      tooltipPlacement="right"
                      aria-label={b.label}
                      onPress={() => {
                        setLeftTab(b.id);
                        setLeftMin(false);
                      }}
                    />
                  ))}
                </nav>
              )}
              <aside
                hidden={leftMin}
                className="relative flex shrink-0 flex-col border-r border-secondary"
                style={{ width: leftW }}
                aria-label={t("Explorer")}
              >
                <PanelResizer
                  side="right"
                  width={leftW}
                  limits={LEFT_LIMITS}
                  onResize={setLeftW}
                  label={t("Resize left panel")}
                />
                <div
                  className="flex h-11 shrink-0 border-b border-secondary text-sm font-medium"
                  role="tablist"
                  aria-label={t("Left panel")}
                  data-no-rubber-band
                >
                  {(
                    [
                      "project",
                      ...(componentsInFront ? (["components"] as const) : []),
                      ...(workflowInFront ? (["statuses"] as const) : []),
                      ...(drawingInFront ? (["layers"] as const) : []),
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={leftTab === tab}
                      onClick={() => setLeftTab(tab)}
                      className={cx(
                        "flex-1 border-b-2 py-2.5 outline-focus-ring focus-visible:outline-2",
                        leftTab === tab
                          ? "border-fg-brand-primary_alt text-brand-secondary"
                          : "border-transparent text-tertiary hover:text-secondary",
                      )}
                    >
                      {tab === "project"
                        ? t("Explorer")
                        : tab === "components"
                          ? t("Components")
                          : tab === "layers"
                            ? t("Layers")
                            : t("Statuses")}
                    </button>
                  ))}
                  <div className="flex items-center px-1.5">
                    <ButtonUtility
                      size="xs"
                      color="tertiary"
                      icon={ChevronLeftDouble}
                      tooltip={t("Minimize panel")}
                      aria-label={t("Minimize panel")}
                      onPress={() => setLeftMin(true)}
                    />
                  </div>
                </div>
                {leftTab === "layers" ? (
                  <div ref={setLayersHost} className="flex min-h-0 flex-1 flex-col" />
                ) : leftTab === "statuses" ? (
                  <div className="min-h-0 flex-1 overflow-y-auto p-2">
                    {(() => {
                      const q = (statusSearch ?? "").trim().toLowerCase();
                      const list = globalStatuses.filter(
                        (st) =>
                          !q ||
                          st.name.toLowerCase().includes(q) ||
                          st.code.toLowerCase().includes(q),
                      );
                      return (
                        <>
                          <div className="flex items-center gap-1 px-1 pb-2">
                            {statusSearch !== null ? (
                              <Input
                                size="sm"
                                icon={SearchLg}
                                autoFocus
                                aria-label={t("Search statuses")}
                                placeholder={t("Search statuses")}
                                value={statusSearch}
                                onChange={setStatusSearch}
                                onBlur={() =>
                                  !statusSearch.trim() && setStatusSearch(null)
                                }
                                onKeyDown={(e) =>
                                  e.key === "Escape" && setStatusSearch(null)
                                }
                              />
                            ) : (
                              <>
                                <span className="flex-1" />
                                <ButtonUtility
                                  size="xs"
                                  color="tertiary"
                                  icon={SearchLg}
                                  tooltip={t("Search statuses")}
                                  aria-label={t("Search statuses")}
                                  onPress={() => setStatusSearch("")}
                                />
                              </>
                            )}
                            <ButtonUtility
                              size="xs"
                              color="tertiary"
                              icon={Plus}
                              tooltip={t("Add a global status")}
                              aria-label={t("Add a global status")}
                              onPress={() =>
                                setNewStatus({ name: "", global: true })
                              }
                            />
                          </div>
                          {newStatus && (
                            <div className="px-1 pb-2">
                              <Input
                                size="sm"
                                autoFocus
                                aria-label={t("New global status name")}
                                placeholder={t("New global status name")}
                                value={newStatus.name}
                                onChange={(name) =>
                                  setNewStatus({ name, global: true })
                                }
                                onBlur={() =>
                                  !newStatus.name.trim() && setNewStatus(null)
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Escape")
                                    return setNewStatus(null);
                                  if (
                                    e.key !== "Enter" ||
                                    !newStatus.name.trim()
                                  )
                                    return;
                                  const name = newStatus.name.trim();
                                  // Its code from its name, apart from the other global ones.
                                  const base =
                                    name
                                      .toLowerCase()
                                      .replace(/[^a-z0-9]+/g, "_")
                                      .replace(/^_+|_+$/g, "") || "status";
                                  const taken = new Set(
                                    globalStatuses.map((x) => x.code),
                                  );
                                  let code = base;
                                  for (let i = 2; taken.has(code); i++)
                                    code = `${base}_${i}`;
                                  // Stays open for the next one.
                                  setNewStatus({ name: "", global: true });
                                  void workflowApi
                                    .createGlobalStatus({
                                      code,
                                      name,
                                      label_name: null,
                                      color: null,
                                      meta_id: null,
                                    })
                                    .then((st) =>
                                      setGlobalStatuses((list) =>
                                        [...list, st].sort((a, b) =>
                                          a.name.localeCompare(b.name),
                                        ),
                                      ),
                                    );
                                }}
                              />
                            </div>
                          )}
                          {list.length ? (
                            <ul className="flex flex-wrap gap-1.5 px-1">
                              {list.map((st) =>
                                renamingStatus?.id === st.id ? (
                                  <li key={st.id} className="w-full">
                                    <Input
                                      size="sm"
                                      autoFocus
                                      aria-label={t("Rename")}
                                      value={renamingStatus.name}
                                      onChange={(name) =>
                                        setRenamingStatus({ id: st.id, name })
                                      }
                                      onBlur={() => setRenamingStatus(null)}
                                      onKeyDown={(e) => {
                                        if (e.key === "Escape")
                                          return setRenamingStatus(null);
                                        if (e.key !== "Enter") return;
                                        const name = renamingStatus.name.trim();
                                        setRenamingStatus(null);
                                        if (name && name !== st.name)
                                          void changeGlobal(st, { name });
                                      }}
                                    />
                                  </li>
                                ) : (
                                  <li
                                    key={st.id}
                                    tabIndex={0}
                                    onContextMenu={(e) => {
                                      e.preventDefault();
                                      setStatusMenu({
                                        status: st,
                                        at: menuAt(e),
                                      });
                                    }}
                                    onKeyDown={(e) => {
                                      if (
                                        e.key === "Delete" ||
                                        e.key === "Backspace"
                                      ) {
                                        e.preventDefault();
                                        setDeletingStatus(st);
                                      } else if (e.key === "F2") {
                                        setRenamingStatus({
                                          id: st.id,
                                          name: st.name,
                                        });
                                      }
                                    }}
                                    draggable
                                    onDragStart={(e) => {
                                      e.dataTransfer.setData(
                                        WFM_STATUS_DRAG,
                                        JSON.stringify(st),
                                      );
                                      e.dataTransfer.effectAllowed = "copy";
                                    }}
                                    title={t(
                                      "Drag onto the canvas to add it to this workflow; onto a box to also move there from it",
                                    )}
                                    className="max-w-full cursor-grab truncate rounded-full outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2 active:cursor-grabbing"
                                  >
                                    <StatusBadge status={st} />
                                  </li>
                                ),
                              )}
                            </ul>
                          ) : (
                            <p className="px-1 py-6 text-center text-sm text-tertiary">
                              {t("No status yet")}
                            </p>
                          )}
                        </>
                      );
                    })()}
                  </div>
                ) : leftTab === "components" &&
                  frontMeta?.type === "query" &&
                  isAdmin ? (
                  <div ref={setSourcesHost} className="min-h-0 flex-1" />
                ) : leftTab === "components" ? (
                  <div className="min-h-0 flex-1 overflow-y-auto p-2">
                    <ComponentsPanel
                      type={frontMeta?.type}
                      metaName={frontMeta?.name ?? null}
                      options={options}
                      onDragStart={setCompDrag}
                      onDragEnd={() => {
                        setCompDrag(null);
                        setCanvasOver(false);
                      }}
                      onAdd={(item) => addToFront(item)}
                    />
                  </div>
                ) : (
                  <>
                    <div className="flex h-12 shrink-0 items-center gap-0.5 border-b border-secondary px-3">
                      {searching ? (
                        <Input
                          size="sm"
                          icon={SearchLg}
                          placeholder={t("Search the project")}
                          value={search}
                          onChange={setSearch}
                          aria-label={t("Search the project")}
                          autoFocus
                          onBlur={() => !search.trim() && setSearching(false)}
                          onKeyDown={(e) => {
                            if (e.key !== "Escape") return;
                            setSearch("");
                            setSearching(false);
                          }}
                        />
                      ) : (
                        <>
                          <ButtonUtility
                            size="sm"
                            color="tertiary"
                            icon={SearchLg}
                            tooltip={t("Search the project")}
                            aria-label={t("Search the project")}
                            onPress={() => setSearching(true)}
                          />
                          <ButtonUtility
                            size="sm"
                            color="tertiary"
                            icon={allOpen ? ChevronUpDouble : ChevronDownDouble}
                            tooltip={
                              allOpen ? t("Collapse all") : t("Expand all")
                            }
                            aria-label={
                              allOpen ? t("Collapse all") : t("Expand all")
                            }
                            isDisabled={!folderIds.length || view !== "folders"}
                            onPress={() =>
                              setClosed(
                                allOpen ? new Set(folderIds) : new Set(),
                              )
                            }
                          />
                          <ViewMenu
                            view={view}
                            onChange={(v) => {
                              setView(v);
                              localStorage.setItem("projectView", v);
                            }}
                          />
                          <span className="flex-1" />
                          <Dropdown.Root>
                            <AriaButton
                              aria-label={t("Add metas…")}
                              className={MENU_BUTTON}
                            >
                              <Plus className="size-4" />
                            </AriaButton>
                            <Dropdown.Popover
                              placement="bottom end"
                              className="w-52"
                            >
                              <Dropdown.Menu
                                onAction={(key) => {
                                  if (key === "folder")
                                    return startAdding("folder");
                                  setNewType(null);
                                  setDialog(key === "new" ? "new-meta" : "add");
                                }}
                              >
                                <SubmenuTrigger>
                                  <Dropdown.Item
                                    id="new"
                                    label={t("New meta")}
                                    icon={Edit05}
                                  />
                                  <Dropdown.Popover
                                    placement="end top"
                                    className="max-h-96 w-56"
                                  >
                                    <Dropdown.Menu
                                      aria-label={t("New meta")}
                                      onAction={(key) =>
                                        startAdding(String(key))
                                      }
                                    >
                                      {types
                                        .filter((x) => x.code !== "project")
                                        .map((x) => (
                                          <Dropdown.Item
                                            key={x.code}
                                            id={x.code}
                                            label={x.name}
                                            icon={typeGlyph(x.code)}
                                          />
                                        ))}
                                    </Dropdown.Menu>
                                  </Dropdown.Popover>
                                </SubmenuTrigger>
                                <Dropdown.Item
                                  id="add"
                                  label={t("Add existing metas…")}
                                  icon={Briefcase01}
                                />
                                <Dropdown.Item
                                  id="folder"
                                  label={t("New folder…")}
                                  icon={FolderPlus}
                                />
                              </Dropdown.Menu>
                            </Dropdown.Popover>
                          </Dropdown.Root>
                        </>
                      )}
                    </div>
                    <div
                      onContextMenu={(e) => void openMenu(e)}
                      onKeyDown={(e) => {
                        if (
                          e.key === "F2" &&
                          selected !== null &&
                          view === "folders"
                        ) {
                          e.preventDefault();
                          setRenaming(selected);
                        }
                      }}
                      className={cx(
                        "min-h-0 flex-1 overflow-y-auto p-2",
                        dropAt?.id === null &&
                          "shadow-[inset_0_-2px_0_var(--color-bg-brand-solid)]",
                      )}
                      onDragOver={(e) => {
                        if (dragRow === null || view !== "folders") return;
                        e.preventDefault();
                        setDropAt({ id: null, zone: "after" });
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragRow !== null)
                          dropRow(dragRow, { id: null, zone: "after" });
                        treeDrag.end();
                      }}
                    >
                      {rows.length && view !== "folders" ? (
                        <MetaList
                          view={view}
                          rows={all.filter((r) => r.ref_meta_id && visible(r))}
                          byId={byId}
                          selected={selected}
                          onSelect={pick}
                        />
                      ) : rows.length || adding ? (
                        <Tree
                          nodes={rows.filter(visible)}
                          byId={byId}
                          selected={selected}
                          closed={closed}
                          visible={visible}
                          onSelect={pick}
                          drag={search.trim() ? undefined : treeDrag}
                          rename={{ id: renaming, onDone: finishRename }}
                          adding={adding && { ...adding, onDone: finishAdding }}
                          onToggle={(rid) =>
                            setClosed((c) => {
                              const next = new Set(c);
                              if (next.has(rid)) next.delete(rid);
                              else next.add(rid);
                              return next;
                            })
                          }
                        />
                      ) : (
                        <div className="px-3 py-10 text-center">
                          <EmptyArt
                            kind="listPlus"
                            size="sm"
                            className="mb-3"
                          />
                          <p className="text-sm font-semibold text-primary">
                            {t("No metas in this project yet")}
                          </p>
                          <p className="mt-1 text-sm text-tertiary">
                            {t(
                              "Add metas you have, make new ones, or make folders to sort them.",
                            )}
                          </p>
                          <Button
                            size="sm"
                            color="secondary"
                            iconLeading={Plus}
                            className="mt-4"
                            onPress={() => setDialog("add")}
                          >
                            {t("Add metas")}
                          </Button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </aside>

              <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-secondary_alt">
                {openTabs.length > 0 && (
                  <div
                    className="flex h-11 shrink-0 items-end overflow-x-auto scrollbar-hide border-b border-secondary bg-primary px-1"
                    role="tablist"
                    aria-label={t("Open metas")}
                    data-no-rubber-band
                  >
                    {openTabs.map((tid) => {
                      const r = all.find((x) => x.id === tid)!;
                      const m = byId.get(r.ref_meta_id!);
                      const on = selected === tid;
                      const name =
                        r.label_name || m?.name || `#${r.ref_meta_id}`;
                      return (
                        <div
                          key={tid}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData("text/plain", String(tid));
                            setDragTab(tid);
                          }}
                          // Over another tab, the dragged one moves to its left or right half at once.
                          onDragOver={(e) => {
                            if (dragTab === null) return;
                            e.preventDefault();
                            if (dragTab === tid) return;
                            const box = e.currentTarget.getBoundingClientRect();
                            const after = e.clientX > box.left + box.width / 2;
                            setTabs(() => {
                              const list = openTabs.filter(
                                (x) => x !== dragTab,
                              );
                              const at = list.indexOf(tid) + (after ? 1 : 0);
                              list.splice(at, 0, dragTab);
                              return list;
                            });
                          }}
                          onDrop={(e) => e.preventDefault()}
                          onDragEnd={() => setDragTab(null)}
                          className={cx(
                            "group flex h-9 max-w-52 shrink-0 cursor-grab items-center gap-1.5 rounded-t-lg border-x border-t pr-1 pl-2.5 text-sm active:cursor-grabbing",
                            dragTab === tid && "opacity-50",
                            on
                              ? "border-secondary bg-secondary_alt font-semibold text-primary"
                              : "border-transparent text-tertiary hover:bg-primary_hover hover:text-secondary",
                          )}
                        >
                          <button
                            type="button"
                            role="tab"
                            aria-selected={on}
                            onClick={() => setSelected(tid)}
                            onAuxClick={(e) => e.button === 1 && closeTab(tid)}
                            className="flex min-w-0 items-center gap-1.5 rounded outline-focus-ring focus-visible:outline-2"
                          >
                            <span className="size-5 shrink-0">
                              <TypeIcon code={m?.type} size="fill" />
                            </span>
                            <span className="truncate">{name}</span>
                          </button>
                          <button
                            type="button"
                            aria-label={t("Close {name}", { name })}
                            onClick={() => closeTab(tid)}
                            className={cx(
                              "rounded p-0.5 text-fg-quaternary outline-focus-ring hover:bg-primary_hover hover:text-fg-quaternary_hover focus-visible:outline-2",
                              !on &&
                                "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
                            )}
                          >
                            <XClose className="size-3.5" />
                          </button>
                        </div>
                      );
                    })}
                    {frontMeta && componentsFor(frontMeta.type).length > 0 && (
                      <div
                        className="sticky right-0 ml-auto flex shrink-0 self-center rounded-lg bg-primary p-0.5 ring-1 ring-secondary"
                        role="group"
                        aria-label={t("Mode")}
                      >
                        {[
                          {
                            on:
                              !flowOf(selected!, frontMeta.type) &&
                              designOf(selected!, frontMeta.type),
                            label: t("Design"),
                            icon: Edit05,
                            value: true as boolean | "flow",
                          },
                          {
                            on:
                              !flowOf(selected!, frontMeta.type) &&
                              !designOf(selected!, frontMeta.type),
                            label: t("Preview"),
                            icon: Eye,
                            value: false as boolean | "flow",
                          },
                          ...(isAdmin && frontMeta.type === "form"
                            ? [
                                {
                                  on: flowOf(selected!, frontMeta.type),
                                  label: t("Process flow"),
                                  icon: Dataflow04,
                                  value: "flow" as boolean | "flow",
                                },
                              ]
                            : []),
                        ].map((b) => (
                          <ButtonUtility
                            key={b.label}
                            size="xs"
                            color="tertiary"
                            icon={b.icon}
                            tooltip={b.label}
                            tooltipPlacement="bottom"
                            aria-label={b.label}
                            aria-pressed={b.on}
                            onPress={() => {
                              setFlowOn((d) => ({
                                ...d,
                                [selected!]: b.value === "flow",
                              }));
                              if (b.value !== "flow")
                                setDesign((d) => ({
                                  ...d,
                                  [selected!]: b.value === true,
                                }));
                            }}
                            className={cx(
                              b.on && "bg-secondary text-fg-secondary",
                            )}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}
                <div
                  className={cx(
                    "relative min-h-0 flex-1",
                    // A query's canvas scrolls itself: one scrollbar, not two.
                    frontMeta?.type === "query" || frontMeta?.type === "widget_template" || frontMeta?.type === "widget"
                      ? "overflow-hidden"
                      : "overflow-auto",
                    canvasOver && "ring-2 ring-brand ring-inset",
                  )}
                  // A drawing zooms itself (and CSS zoom would put its pointer off).
                  style={zoom === 1 || drawingInFront ? undefined : { zoom }}
                  // Components drop only on the meta in front, and only ones it can take.
                  onDragOver={(e) => {
                    if (!draggedNow() || !frontMeta) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "copy";
                    if (!canvasOver) setCanvasOver(true);
                  }}
                  onDragLeave={(e) => {
                    if (
                      !e.currentTarget.contains(e.relatedTarget as Node | null)
                    )
                      setCanvasOver(false);
                  }}
                  onDrop={(e) => {
                    // The design canvas places a component where it was dropped itself.
                    const handled = e.defaultPrevented;
                    e.preventDefault();
                    const item = draggedNow();
                    if (!handled && item && frontMeta) addToFront(item);
                    setCompDrag(null);
                    treeDrag.end();
                    setCanvasOver(false);
                  }}
                >
                  {(flowStepOk || (canvasItem && !flowStep)) && frontMeta && (
                    <div className="pointer-events-none sticky top-0 z-10 flex justify-center pt-3">
                      <span className="rounded-full bg-brand-solid px-3 py-1 text-xs font-semibold text-white shadow-md">
                        {flowStepOk
                          ? t("Drop to add {item} as a step", { item: flowStep!.name })
                          : t("Drop to add {item} to {name}", {
                              item: canvasItem!.label,
                              name: frontMeta.name,
                            })}
                      </span>
                    </div>
                  )}
                  {current && !current.ref_meta_id ? (
                    <Preview
                      row={current}
                      meta={null}
                      folderSize={current.children?.length ?? 0}
                    />
                  ) : openTabs.length && current ? (
                    // Open tabs stay mounted, so each keeps its place, filters and scroll.
                    openTabs.map((tid) => {
                      const r = all.find((x) => x.id === tid)!;
                      const m = byId.get(r.ref_meta_id!) ?? null;
                      return (
                        <div
                          key={tid}
                          hidden={tid !== selected}
                          className={m?.type === "widget_template" || m?.type === "widget" ? "h-full" : undefined}
                        >
                          {m && m.type === "workflow" ? (
                            <WorkflowCanvas
                              metaId={m.id}
                              options={options}
                              onLoose={
                                tid === selected ? keepStatuses : undefined
                              }
                              addSignal={addStatusSignal}
                              propsHost={tid === selected ? propsHost : null}
                              unpick={unpick}
                              onPartName={setPartName}
                              onPick={(on) => {
                                setPartPicked(on);
                                setRightView(on ? "properties" : "settings");
                              }}
                            />
                          ) : m && m.type === "query" && isAdmin ? (
                            <QueryCanvas
                              metaId={m.id}
                              footerHost={tid === selected ? footerHost : null}
                              sourcesHost={
                                tid === selected ? sourcesHost : null
                              }
                              footerH={footerH}
                              zoom={zoom}
                            />
                          ) : m && (m.type === "widget_template" || m.type === "widget") ? (
                            // A drawn widget: drawn right here; anything else shows as before.
                            (() => {
                              const embed: DrawingEmbed = {
                                active: tid === selected,
                                propsHost: tid === selected ? propsHost : null,
                                layersHost: tid === selected ? layersHost : null,
                                unpick,
                                onPartName: setPartName,
                                onPick: (on) => {
                                  setPartPicked(on);
                                  setRightView(on ? "properties" : "settings");
                                },
                                onDrawing: (on) =>
                                  setDrawingMetas((set) => {
                                    if (set.has(m.id) === on) return set;
                                    const next = new Set(set);
                                    if (on) next.add(m.id);
                                    else next.delete(m.id);
                                    return next;
                                  }),
                              };
                              const fallback = (
                                <div className="h-full overflow-auto">
                                  <Preview key={previewKey} row={r} meta={m} folderSize={0} />
                                </div>
                              );
                              return m.type === "widget" ? (
                                <WidgetDrawingTab metaId={m.id} embed={embed} fallback={fallback} />
                              ) : (
                                <DrawingEditor templateId={m.id} embed={{ ...embed, fallback }} />
                              );
                            })()
                          ) : m && m.type === "dashboard" ? (
                            <DashboardCanvas
                              meta={m}
                              reloadKey={previewKey}
                              onAddCard={() => addCard(m, r)}
                            />
                          ) : m && flowOf(tid, m.type) ? (
                            <div className="p-6">
                              <ProcessFlowPanel
                                meta={{ ...m } as unknown as Meta}
                                options={options}
                                embedded
                                dragMetaId={tid === selected ? draggedMetaId : undefined}
                              />
                            </div>
                          ) : m && designOf(tid, m.type) ? (
                            <DesignCanvas
                              meta={m}
                              byId={byId}
                              paletteItem={tid === selected ? canvasItem : null}
                              onPaletteDone={() => {
                                setCompDrag(null);
                                treeDrag.end();
                                setCanvasOver(false);
                              }}
                              onChanged={() => undefined}
                              reloadKey={placedKey}
                              addSignal={tid === selected ? addSignal : null}
                              propsHost={tid === selected ? propsHost : null}
                              unpick={unpick}
                              onPartName={setPartName}
                              onPick={(on) => {
                                setPartPicked(on);
                                setRightView(on ? "properties" : "settings");
                              }}
                            />
                          ) : (
                            <Preview
                              key={previewKey}
                              row={r}
                              meta={m}
                              folderSize={0}
                            />
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <Preview row={null} meta={null} folderSize={0} />
                  )}
                </div>
                {frontMeta?.type === "query" && isAdmin && (
                  <section
                    aria-label={t("Footer panel")}
                    className="relative shrink-0 border-t border-secondary bg-primary"
                    style={{ height: footerH }}
                  >
                    <PanelResizer
                      side="top"
                      width={footerH}
                      limits={FOOTER_LIMITS}
                      onResize={setFooterH}
                      label={t("Resize footer panel")}
                    />
                    <div ref={setFooterHost} className="h-full" />
                  </section>
                )}
              </main>

              <aside
                className={cx(
                  "relative flex shrink-0 flex-row-reverse border-l border-secondary",
                  rightMin && "w-12",
                )}
                style={rightMin ? undefined : { width: rightW }}
                aria-label={t("Properties")}
              >
                {!rightMin && (
                  <PanelResizer
                    side="left"
                    width={rightW}
                    limits={RIGHT_LIMITS}
                    onResize={setRightW}
                    label={t("Resize right panel")}
                  />
                )}
                {
                  <div
                    className={cx(
                      "flex w-12 shrink-0 flex-col items-center gap-1 py-3",
                      !rightMin && "border-l border-secondary",
                    )}
                    role="tablist"
                    aria-label={t("Right panel")}
                  >
                    <ButtonUtility
                      size="sm"
                      color="tertiary"
                      icon={rightMin ? ChevronLeftDouble : ChevronRightDouble}
                      tooltip={rightMin ? t("Show panel") : t("Minimize panel")}
                      tooltipPlacement="left"
                      aria-label={
                        rightMin ? t("Show panel") : t("Minimize panel")
                      }
                      onPress={() => setRightMin((v) => !v)}
                    />
                    {frontMeta &&
                      [
                        {
                          id: "settings" as const,
                          label: t("Settings"),
                          icon: Settings01,
                          disabled: false,
                        },
                        {
                          id: "properties" as const,
                          label: t("Properties"),
                          icon: Sliders01,
                          disabled: !partPicked,
                        },
                      ].map((b) => (
                        <ButtonUtility
                          key={b.id}
                          size="sm"
                          color="tertiary"
                          icon={b.icon}
                          tooltip={
                            b.disabled
                              ? t("Pick a part on the canvas")
                              : b.label
                          }
                          tooltipPlacement="left"
                          aria-label={b.label}
                          aria-pressed={on(b.id)}
                          isDisabled={b.disabled}
                          onPress={() => {
                            setRightView(b.id);
                            setRightMin(false);
                            if (
                              b.id === "settings" &&
                              RAIL_TABS.includes(settingsTab)
                            )
                              setSettingsTab("general");
                          }}
                          className={cx(
                            !rightMin &&
                              on(b.id) &&
                              "bg-brand-primary_alt text-fg-brand-primary",
                          )}
                        />
                      ))}
                    {currentMeta &&
                      [
                        { id: "access", label: t("Access"), icon: Lock01 },
                        ...(!isAdmin ||
                        ["theme", "menu_style"].includes(currentMeta.type ?? "")
                          ? []
                          : [
                              {
                                id: "translations",
                                label: t("Translations"),
                                icon: Translate01,
                              },
                            ]),
                        ...(isAdmin
                          ? [
                              {
                                id: "versions",
                                label: t("Versions"),
                                icon: ClockRewind,
                              },
                            ]
                          : []),
                      ].map((b) => (
                        <ButtonUtility
                          key={b.id}
                          size="sm"
                          color="tertiary"
                          icon={b.icon}
                          tooltip={b.label}
                          tooltipPlacement="left"
                          aria-label={b.label}
                          aria-pressed={on(b.id)}
                          onPress={() => {
                            setRightView("settings");
                            setRightMin(false);
                            setSettingsTab(b.id);
                          }}
                          className={cx(
                            !rightMin &&
                              on(b.id) &&
                              "bg-brand-primary_alt text-fg-brand-primary",
                          )}
                        />
                      ))}
                  </div>
                }
                <div hidden={rightMin} className="flex min-w-0 flex-1 flex-col">
                  {/* The tabs sit above the scrolling part: they never scroll or band. */}
                  <div
                    ref={setPropsTabs}
                    hidden={!showProps}
                    className="shrink-0 empty:hidden"
                    data-no-rubber-band
                  />
                  <div
                    ref={setSettingsTabs}
                    hidden={showProps}
                    className="shrink-0 empty:hidden"
                    data-no-rubber-band
                  />
                  <div className="min-h-0 flex-1 overflow-y-auto p-4">
                    <div
                      ref={setPropsHost}
                      hidden={!showProps}
                      className="space-y-6"
                    />
                    {settingsIds.map((id) => {
                      const shown = !showProps && id === currentMeta?.id;
                      return (
                        <div key={id} hidden={!shown}>
                          <MetaSettings
                            active={shown}
                            tabsSlot={shown ? settingsTabs : null}
                            reloadKey={placedKey}
                            tab={settingsTab}
                            setTab={setSettingsTab}
                            metaId={id}
                            types={types}
                            options={options}
                            onDraft={(input) =>
                              setOptions((o) =>
                                o.map((x) =>
                                  x.id === id
                                    ? {
                                        ...x,
                                        name: input.name || x.name,
                                        code: input.code || x.code,
                                      }
                                    : x,
                                ),
                              )
                            }
                            onSaved={(m) => {
                              setOptions((o) =>
                                o.map((x) =>
                                  x.id === m.id
                                    ? { ...x, name: m.name, code: m.code }
                                    : x,
                                ),
                              );
                              setPreviewKey((k) => k + 1);
                            }}
                            onMetasMade={(made) => addAfterMeta(id, made)}
                          />
                        </div>
                      );
                    })}
                    {showProps ? null : current ? (
                      !current.ref_meta_id && (
                        <Inspector
                          key={current.id}
                          row={current}
                          saved={
                            flat(savedRows).find((r) => r.id === current.id)
                              ?.label_name ?? ""
                          }
                          save={(input) =>
                            metaApi.updateParam(current.id, input)
                          }
                          run={change}
                          reload={loadRows}
                          onLook={(label) => {
                            const id = current.id;
                            setLabelLooks((m) => {
                              const next = { ...m };
                              if (label === null) delete next[id];
                              else next[id] = label;
                              return next;
                            });
                          }}
                        />
                      )
                    ) : (
                      <div className="space-y-3 text-sm">
                        <p className="font-semibold text-primary">
                          {project.name}
                        </p>
                        {project.description && (
                          <p className="text-tertiary">{project.description}</p>
                        )}
                        <p className="text-tertiary">
                          {t("{n} metas in {f} folders.", {
                            n: all.filter((r) => r.ref_meta_id).length,
                            f: all.filter((r) => !r.ref_meta_id).length,
                          })}
                        </p>
                        <p className="text-xs text-quaternary">
                          {t(
                            "Pick a meta or folder on the left to see it here.",
                          )}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </aside>
            </div>
          )}

          {project && (
            <SaveStatusBar
              held={
                heldCount > 0 ? countsOf([...heldSaves.current.values()]) : null
              }
              saving={savingAll || busy}
              error={saveError ?? error}
              lastSaved={lastSaved}
            />
          )}

          {dialog === "new-project" && (
            <NewMetaDialog
              title={t("New project")}
              description={t("A set of metas worked on together, in folders.")}
              types={types}
              taken={codes}
              fixedType="project"
              onClose={() => setDialog(null)}
              onCreated={(m) => {
                setDialog(null);
                setOptions((o) => [
                  ...o,
                  { id: m.id, code: m.code, name: m.name, type: "project" },
                ]);
                navigate(`/projects/${m.id}`);
              }}
            />
          )}
          {dialog === "rename-project" && project && (
            <Modal
              title={t("Rename project")}
              onClose={() => setDialog(null)}
              size="sm"
            >
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  const name = projectName.trim();
                  if (!name || name === project.name) return setDialog(null);
                  setDialog(null);
                  setProject({ ...project, name });
                  setOptions((o) =>
                    o.map((x) => (x.id === project.id ? { ...x, name } : x)),
                  );
                  metaApi.update(project.id, { name }).catch((err) => {
                    setProject(project);
                    setError(
                      errorText(err, t("The project could not be renamed.")),
                    );
                  });
                }}
              >
                <Input
                  label={t("Name")}
                  value={projectName}
                  onChange={setProjectName}
                  autoFocus
                  isRequired
                />
                <div className="flex justify-end gap-3">
                  <Button
                    color="secondary"
                    size="sm"
                    onClick={() => setDialog(null)}
                  >
                    {t("Cancel")}
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    isDisabled={!projectName.trim()}
                  >
                    {t("Rename")}
                  </Button>
                </div>
              </form>
            </Modal>
          )}
          {dialog === "versions" && project && (
            <Modal
              title={t("Versions of {name}", { name: project.name })}
              onClose={() => setDialog(null)}
              size="lg"
            >
              <VersionsPanel
                meta={project}
                onRestored={() => {
                  setDialog(null);
                  void Promise.all([
                    metaApi.get(project.id).then(setProject),
                    loadRows(),
                  ]);
                }}
              />
            </Modal>
          )}
          {dialog === "import" && project && (
            <ImportMetasModal
              title={t("Import metas into {name}", { name: project.name })}
              onClose={() => setDialog(null)}
              onDone={() => setDialog(null)}
              onResult={(result) => {
                const named = new Map(
                  result.metas.flatMap((m) =>
                    m.id && m.action !== "skip" && m.action !== "left out"
                      ? [[m.id, { code: m.code, name: m.name }] as const]
                      : [],
                  ),
                );
                void metaApi.options().then(setOptions, () => undefined);
                addMetas([...named.keys()], named);
              }}
            />
          )}
          {dialog === "delete-meta" && currentMeta && current && (
            <ConfirmDialog
              title={t("Move {name} to the bin?", { name: currentMeta.name })}
              message={t(
                "The meta is deleted, and leaves this project and every other place it is used. It can be brought back from Deleted metas.",
              )}
              confirmLabel={t("Move to bin")}
              busy={busy}
              onConfirm={() => {
                const rid = current.id;
                const id = currentMeta.id;
                setDialog(null);
                closeTab(rid);
                void change(async () => {
                  await metaApi.removeParam(rid);
                  await metaApi.remove(id);
                  setOptions((o) => o.filter((x) => x.id !== id));
                });
              }}
              onCancel={() => setDialog(null)}
            />
          )}
          {dialog === "replace" && project && (
            <Modal
              title={t("Find and replace")}
              description={t(
                "In the names of the metas and folders of this project.",
              )}
              onClose={() => setDialog(null)}
              size="sm"
            >
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (replaceHits.length) replaceAll();
                }}
              >
                <Input
                  label={t("Find")}
                  value={findText}
                  onChange={setFindText}
                  autoFocus
                />
                <Input
                  label={t("Replace with")}
                  value={replaceText}
                  onChange={setReplaceText}
                />
                <p className="text-sm text-tertiary">
                  {findText
                    ? t("{n} names match.", { n: replaceHits.length })
                    : t("Type what to find.")}
                </p>
                <div className="flex justify-end gap-3">
                  <Button
                    color="secondary"
                    size="sm"
                    onClick={() => setDialog(null)}
                  >
                    {t("Cancel")}
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    isDisabled={!replaceHits.length || busy}
                  >
                    {t("Replace all")}
                  </Button>
                </div>
              </form>
            </Modal>
          )}
          {dialog === "bin" && project && (
            <ConfirmDialog
              title={t("Move {name} to the bin?", { name: project.name })}
              message={t(
                "The metas in it stay. The project can be brought back from Deleted metas.",
              )}
              confirmLabel={t("Move to bin")}
              busy={busy}
              onConfirm={() => {
                const id = project.id;
                setDialog(null);
                metaApi.remove(id).then(
                  () => {
                    setOptions((o) => o.filter((x) => x.id !== id));
                    navigate("/projects");
                  },
                  (err) =>
                    setError(
                      errorText(
                        err,
                        t("The project could not be moved to the bin."),
                      ),
                    ),
                );
              }}
              onCancel={() => setDialog(null)}
            />
          )}
          {dialog === "open" && (
            <MetaLookupDialog
              title={t("project")}
              heading={t("Open project")}
              items={metaChoices(options.filter((o) => o.type === "project"))}
              onPick={(v) => {
                setDialog(null);
                navigate(`/projects/${v}`);
              }}
              onClose={() => setDialog(null)}
            />
          )}
          {dialog === "add" && (
            <MetaLookupDialog
              title={t("project")}
              heading={t("Add metas to {name}", { name: project?.name ?? "" })}
              items={metaChoices(
                options.filter((o) => o.id !== projectId && !mapped.has(o.id)),
              )}
              onPickMany={(values) => {
                setDialog(null);
                addMetas(values.map(Number));
              }}
              pickManyLabel={(n) => t("Add {n} metas", { n })}
              onClose={() => setDialog(null)}
            />
          )}
          {menu && (
            <MetaContextMenu
              key={`${menu.meta.id}-${menu.at.x}-${menu.at.y}`}
              meta={menu.meta}
              at={menu.at}
              tags={menuTags}
              full={isAdmin}
              onClose={() => setMenu(null)}
              onOpen={() => {
                if (menuRow === null) return;
                pick(menuRow);
                // A type with no components has only its preview.
                setDesign((d) => ({
                  ...d,
                  [menuRow]: componentsFor(menu.meta.type?.code).length > 0,
                }));
              }}
              noTagsOrUsage
              onMade={(made) => {
                // A copy, or a meta made based on it: in this project, right after the original.
                const parent =
                  all.find((r) => r.id === menuRow)?.parent_id ?? null;
                void change(() =>
                  placeNewMeta(made, parent, menuRow ?? undefined),
                );
              }}
              onView={() => {
                if (menuRow === null) return;
                pick(menuRow);
                setDesign((d) => ({ ...d, [menuRow]: false }));
              }}
              extra={[
                {
                  id: "rename",
                  icon: Edit05,
                  label: t("Rename"),
                  onSelect: () => {
                    setView("folders");
                    setRenaming(menuRow);
                  },
                },
                {
                  id: "earlier",
                  icon: ArrowUp,
                  label: t("Move earlier"),
                  onSelect: () => move(-1),
                  disabled: position <= 0,
                },
                {
                  id: "later",
                  icon: ArrowDown,
                  label: t("Move later"),
                  onSelect: () => move(1),
                  disabled: position < 0 || position >= siblings.length - 1,
                },
                {
                  id: "remove",
                  icon: Trash01,
                  label: t("Remove from project"),
                  onSelect: () => setDialog("remove"),
                  danger: true,
                },
              ]}
              onChanged={() => {
                setMenuTags([]);
                void metaApi.options().then(setOptions);
              }}
              onError={setError}
            />
          )}
          {deletingStatus && (
            <ConfirmDialog
              title={t("Delete {name}?", { name: deletingStatus.name })}
              message={t(
                "It leaves the Statuses list. Workflows that already have a copy of it keep theirs.",
              )}
              confirmLabel={t("Delete status")}
              busy={statusDeleteBusy}
              onCancel={() => setDeletingStatus(null)}
              onConfirm={() => {
                const id = deletingStatus.id;
                setStatusDeleteBusy(true);
                workflowApi
                  .removeStatus(id)
                  .then(() =>
                    setGlobalStatuses((list) =>
                      list.filter((x) => x.id !== id),
                    ),
                  )
                  .catch(() => undefined)
                  .finally(() => {
                    setStatusDeleteBusy(false);
                    setDeletingStatus(null);
                  });
              }}
            />
          )}
          {statusMenu && (
            <ItemsContextMenu
              title={statusMenu.status.name}
              at={statusMenu.at}
              onClose={() => setStatusMenu(null)}
              items={[
                {
                  id: "rename",
                  icon: Edit05,
                  label: t("Rename"),
                  onSelect: () =>
                    setRenamingStatus({
                      id: statusMenu.status.id,
                      name: statusMenu.status.name,
                    }),
                },
                {
                  id: "add",
                  icon: Plus,
                  label: t("Add to canvas"),
                  disabled: frontMeta?.type !== "workflow",
                  onSelect: () =>
                    frontMeta &&
                    setAddStatusSignal((x) => ({
                      n: x.n + 1,
                      id: frontMeta.id,
                      copy: statusMenu.status,
                    })),
                },
                "separator",
                {
                  id: "delete",
                  icon: Trash01,
                  label: t("Delete"),
                  danger: true,
                  onSelect: () => setDeletingStatus(statusMenu.status),
                },
              ]}
            >
              <div className="border-t border-secondary px-3 pt-2 pb-1.5">
                <p className="pb-1.5 text-xs font-semibold text-tertiary">
                  {t("Colour")}
                </p>
                <div
                  role="radiogroup"
                  aria-label={t("Colour")}
                  className="flex flex-wrap gap-1.5"
                >
                  {Object.keys(palette).map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={(statusMenu.status.color ?? "gray") === c}
                      aria-label={c}
                      onClick={() => {
                        const st = statusMenu.status;
                        setStatusMenu(null);
                        if ((st.color ?? "gray") !== c)
                          void changeGlobal(st, { color: c });
                      }}
                      className={cx(
                        "size-5 rounded-full outline-focus-ring ring-offset-2 ring-offset-bg-primary focus-visible:outline-2",
                        palette[c as keyof typeof palette].dot,
                        (statusMenu.status.color ?? "gray") === c &&
                          "ring-2 ring-fg-primary",
                      )}
                    />
                  ))}
                </div>
              </div>
            </ItemsContextMenu>
          )}
          {folderMenu && current && !current.ref_meta_id && (
            <ItemsContextMenu
              title={current.label_name || t("Folder")}
              at={folderMenu}
              onClose={() => setFolderMenu(null)}
              items={[
                {
                  id: "rename",
                  icon: Edit05,
                  label: t("Rename"),
                  onSelect: () => {
                    setView("folders");
                    setRenaming(current.id);
                  },
                },
                "separator",
                {
                  id: "new",
                  icon: Plus,
                  label: t("New meta…"),
                  onSelect: () => {
                    setNewType(null);
                    setDialog("new-meta");
                  },
                },
                {
                  id: "add",
                  icon: Briefcase01,
                  label: t("Add existing metas…"),
                  onSelect: () => setDialog("add"),
                },
                {
                  id: "folder",
                  icon: FolderPlus,
                  label: t("New folder…"),
                  onSelect: () => startAdding("folder"),
                },
                "separator",
                {
                  id: "earlier",
                  icon: ArrowUp,
                  label: t("Move earlier"),
                  onSelect: () => move(-1),
                  disabled: position <= 0,
                },
                {
                  id: "later",
                  icon: ArrowDown,
                  label: t("Move later"),
                  onSelect: () => move(1),
                  disabled: position < 0 || position >= siblings.length - 1,
                },
                "separator",
                {
                  id: "remove",
                  icon: Trash01,
                  label: t("Remove folder"),
                  onSelect: () => setDialog("remove"),
                  danger: true,
                },
              ]}
            />
          )}
          {dialog === "new-meta" && (
            <NewMetaDialog
              title={
                newType
                  ? t("New {type}", {
                      type:
                        types.find((x) => x.code === newType)?.name ?? newType,
                    })
                  : t("New meta")
              }
              fixedType={newType ?? undefined}
              description={t(
                "Made here and added to the project; build it in its own editor.",
              )}
              types={types.filter((x) => x.code !== "project")}
              taken={codes}
              onClose={() => setDialog(null)}
              onCreated={(m) => {
                setDialog(null);
                void change(() => placeNewMeta(m, target));
              }}
            />
          )}
          {dialog === "remove" && current && (
            <ConfirmDialog
              title={t("Remove {name} from the project?", {
                name: current.label_name || currentMeta?.name || t("Folder"),
              })}
              message={
                current.ref_meta_id
                  ? t(
                      "The meta itself stays; only its place in this project goes.",
                    )
                  : t(
                      "The folder and everything in it leave the project. The metas themselves stay.",
                    )
              }
              confirmLabel={t("Remove")}
              busy={busy}
              onConfirm={() => {
                const rid = current.id;
                setDialog(null);
                if (current.ref_meta_id) closeTab(rid);
                else setSelected(null);
                void change(() => metaApi.removeParam(rid));
              }}
              onCancel={() => setDialog(null)}
            />
          )}
        </div>
      </PendingSaves.Provider>
    </InspectorTabsSlot.Provider>
  );
}

/** What held changes do, added up (one with no counts given is one change). */
function countsOf(list: Pending[]): Required<PendingCounts> {
  const sum = { added: 0, changed: 0, deleted: 0 };
  for (const e of list) {
    const c = e.counts ?? { changed: 1 };
    sum.added += c.added ?? 0;
    sum.changed += c.changed ?? 0;
    sum.deleted += c.deleted ?? 0;
  }
  // Held, yet nothing to tell apart (a panel's edit undone to as it was): still one change.
  if (!sum.added && !sum.changed && !sum.deleted && list.length)
    sum.changed = list.length;
  return sum;
}

/** "2 added · 1 changed · 1 deleted", leaving out the kinds with none. */
function countsText(c: Required<PendingCounts>): string {
  return [
    c.added && t("{n} added", { n: c.added }),
    c.changed && t("{n} changed", { n: c.changed }),
    c.deleted && t("{n} deleted", { n: c.deleted }),
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * The page's status bar: whether everything is saved, what waits for Save (parts added,
 * changed, deleted), saving, and what went wrong; in place of toasts.
 */
function SaveStatusBar({
  held,
  saving,
  error,
  lastSaved,
}: {
  held: Required<PendingCounts> | null;
  saving: boolean;
  error: string | null;
  lastSaved: { at: Date; counts: Required<PendingCounts> } | null;
}) {
  const time = (d: Date) =>
    d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const dot = (className: string) => (
    <span
      aria-hidden="true"
      className={cx("size-2 shrink-0 rounded-full", className)}
    />
  );
  return (
    <footer
      role="status"
      aria-live="polite"
      className="flex h-7 shrink-0 items-center gap-2 border-t border-secondary bg-secondary_alt px-3 text-xs text-tertiary"
    >
      {saving ? (
        <>
          {dot("animate-pulse bg-fg-brand-primary motion-reduce:animate-none")}
          <span>{t("Saving…")}</span>
        </>
      ) : error ? (
        <>
          {dot("bg-fg-error-primary")}
          <span className="truncate text-error-primary" title={error}>
            {t("Not saved: {message}", { message: error })}
          </span>
        </>
      ) : held ? (
        <>
          {dot("bg-fg-warning-primary")}
          <span className="font-medium text-secondary">{t("Not saved")}</span>
          <span className="truncate">{countsText(held)}</span>
        </>
      ) : (
        <>
          {dot("bg-fg-success-primary")}
          <span className="font-medium text-secondary">{t("Saved")}</span>
          {lastSaved && (
            <span className="truncate">
              {[countsText(lastSaved.counts), time(lastSaved.at)]
                .filter(Boolean)
                .join(" · ")}
            </span>
          )}
        </>
      )}
      {held && (saving || error) && (
        <span className="ml-auto shrink-0">
          {t("Waiting: {what}", { what: countsText(held) })}
        </span>
      )}
    </footer>
  );
}

/** A meta type's coloured icon, sized for a menu item. */
const typeGlyph = (code: string): FC<{ className?: string }> =>
  function TypeGlyph() {
    return (
      <span className="flex size-5 shrink-0 [&>span]:size-5 [&>span]:rounded-md [&_svg]:size-3">
        <TypeIcon code={code} size="sm" />
      </span>
    );
  };

/** A new meta's code, made from its name: its slug ending in the type (grid for a datagrid), unique among taken. */
function metaCode(name: string, typeCode: string, taken: Set<string>) {
  const suffix = typeCode === "datagrid" ? "grid" : typeCode;
  if (!name.trim()) return "";
  // A name with no letters that make a code (Chinese, emoji…): the type alone, numbered.
  const base = slug(name) || suffix;
  const code =
    base.endsWith(`_${suffix}`) || base === suffix ? base : `${base}_${suffix}`;
  let unique = code;
  for (let n = 2; taken.has(unique); n++) unique = `${code}_${n}`;
  return unique;
}

/** A tree row's name as a text box: Enter or leaving it saves, Esc leaves it as it was. */
function RenameBox({
  initial,
  onDone,
}: {
  initial: string;
  onDone: (name: string | null) => void;
}) {
  const [value, setValue] = useState(initial);
  const [done, setDone] = useState(false);
  const finish = (name: string | null) => {
    if (done) return;
    setDone(true);
    onDone(name && name.trim() && name.trim() !== initial ? name.trim() : null);
  };
  return (
    <div className="min-w-0 flex-1 py-0.5">
      <Input
        size="sm"
        value={value}
        onChange={setValue}
        aria-label={t("New name")}
        autoFocus
        onFocus={(e) => (e.target as HTMLInputElement).select()}
        onBlur={() => finish(value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") finish(value);
          else if (e.key === "Escape") finish(null);
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      />
    </div>
  );
}

const MENU_BUTTON =
  "flex size-8 shrink-0 items-center justify-center rounded-md text-fg-quaternary outline-focus-ring hover:bg-primary_hover hover:text-fg-quaternary_hover focus-visible:outline-2 pressed:bg-primary_hover";

type DropZone = "before" | "after" | "into";
/** Where a dragged tree row would land; id null is the end of the top level. */
type DropAt = { id: number | null; zone: DropZone };
type TreeDrag = {
  dragId: number | null;
  dropAt: DropAt | null;
  start: (id: number) => void;
  hover: (at: DropAt) => void;
  drop: () => void;
  end: () => void;
};

type ProjectView = "folders" | "type" | "list";

const VIEWS: {
  id: ProjectView;
  label: string;
  icon: FC<{ className?: string }>;
}[] = [
  { id: "folders", label: "Folders", icon: Dataflow04 },
  { id: "type", label: "By type", icon: Rows01 },
  { id: "list", label: "List", icon: List },
];

/** How the left panel lists the project: its folders, grouped by meta type, or one list A–Z. */
function ViewMenu({
  view,
  onChange,
}: {
  view: ProjectView;
  onChange: (v: ProjectView) => void;
}) {
  const Icon = VIEWS.find((v) => v.id === view)?.icon ?? Dataflow04;
  return (
    <Dropdown.Root>
      <AriaButton aria-label={t("View")} className={MENU_BUTTON}>
        <Icon className="size-4" />
      </AriaButton>
      <Dropdown.Popover placement="bottom end" className="w-44">
        <Dropdown.Menu
          selectionMode="single"
          selectedKeys={[view]}
          disallowEmptySelection
          onAction={(key) => onChange(String(key) as ProjectView)}
        >
          {VIEWS.map((v) => (
            <Dropdown.Item
              key={v.id}
              id={v.id}
              label={t(v.label)}
              icon={v.icon}
            />
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown.Root>
  );
}

/** The project's metas without folders: grouped by type, or in one list, A–Z. */
function MetaList({
  view,
  rows,
  byId,
  selected,
  onSelect,
}: {
  view: ProjectView;
  rows: MetaParam[];
  byId: Map<number, MetaOption>;
  selected: number | null;
  onSelect: (id: number) => void;
}) {
  const name = (r: MetaParam) =>
    r.label_name || byId.get(r.ref_meta_id!)?.name || "";
  const sorted = [...rows].sort((a, b) => name(a).localeCompare(name(b)));
  const tree = (nodes: MetaParam[]) => (
    <Tree
      nodes={nodes}
      byId={byId}
      selected={selected}
      closed={new Set()}
      visible={() => true}
      onSelect={onSelect}
      onToggle={() => undefined}
    />
  );
  if (!sorted.length)
    return (
      <p className="px-3 py-6 text-center text-sm text-tertiary">
        {t("Nothing matches.")}
      </p>
    );
  if (view === "list") return tree(sorted);
  const groups = new Map<string, MetaParam[]>();
  for (const r of sorted) {
    const type = byId.get(r.ref_meta_id!)?.type ?? t("no type");
    groups.set(type, [...(groups.get(type) ?? []), r]);
  }
  return (
    <div className="space-y-3">
      {[...groups]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([type, items]) => (
          <section key={type} aria-label={type}>
            <p className="mb-1 flex items-center gap-1.5 px-2 text-xs font-semibold text-quaternary">
              {type}
              <span className="font-normal">{items.length}</span>
            </p>
            {tree(items)}
          </section>
        ))}
    </div>
  );
}

/** A toolbar button: what it does, and the key that does it too. */
type ToolDef = {
  id: string;
  /** Buttons of one group sit together, a line between groups. */
  group: number;
  icon: FC<{ className?: string }>;
  label: string;
  /** Its name on the button (the label shows on hover). */
  short: string;
  /** e.g. "Alt+N", "Ctrl+O", "Alt+ArrowUp", "Shift+Delete" (Ctrl is Cmd on a Mac). */
  keys: string;
  run: () => void;
  disabled?: boolean;
  danger?: boolean;
  /** In the menus (and its keys) only, not on the toolbar. */
  hidden?: boolean;
  /** Its keys are a text box's own (Ctrl+Z, C, X, V…): left to the box while typing or with text selected. */
  textKeys?: boolean;
};

/** One entry of a menu: an action (keys shown beside it, a tick when checked), or a line. */
type MenuItemDef =
  | {
      id: string;
      label: string;
      keys?: string;
      run: () => void;
      disabled?: boolean;
      checked?: boolean;
      danger?: boolean;
    }
  | "separator";
type MenuDef = { label: string; items: MenuItemDef[] };

const NoTick: FC<{ className?: string }> = ({ className }) => (
  <span className={className} aria-hidden="true" />
);

/** File, Edit and View: each opens its list of actions, with their keys. */
function MenuBar({ menus }: { menus: MenuDef[] }) {
  return (
    <nav aria-label={t("Menu")} className="flex items-center gap-0.5">
      {menus.map((menu) => {
        const ticks = menu.items.some(
          (x) => x !== "separator" && x.checked !== undefined,
        );
        return (
          <Dropdown.Root key={menu.label}>
            <AriaButton className="h-7 rounded-md px-2 text-sm font-medium text-secondary outline-focus-ring hover:bg-primary_hover focus-visible:outline-2 pressed:bg-primary_hover">
              {menu.label}
            </AriaButton>
            <Dropdown.Popover placement="bottom start" className="w-64">
              <Dropdown.Menu
                aria-label={menu.label}
                disabledKeys={menu.items.flatMap((x) =>
                  x !== "separator" && x.disabled ? [x.id] : [],
                )}
                onAction={(key) => {
                  const item = menu.items.find(
                    (x) => x !== "separator" && x.id === key,
                  );
                  if (item && item !== "separator") item.run();
                }}
              >
                {menu.items.map((item, i) =>
                  item === "separator" ? (
                    <Dropdown.Separator key={`sep${i}`} />
                  ) : (
                    <Dropdown.Item
                      key={item.id}
                      id={item.id}
                      label={item.label}
                      icon={ticks ? (item.checked ? Check : NoTick) : undefined}
                      addon={item.keys ? keysText(item.keys) : undefined}
                      className={
                        item.danger ? "[&_span]:text-error-primary" : undefined
                      }
                    />
                  ),
                )}
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown.Root>
        );
      })}
    </nav>
  );
}

const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.platform);

/** Whether a key press is the given keys, with no other modifier held. */
function matchesKeys(e: KeyboardEvent, keys: string): boolean {
  if (!keys) return false;
  if (keys === "Ctrl+=" || keys === "Ctrl+-") {
    const ctrl = isMac ? e.metaKey : e.ctrlKey;
    if (!ctrl || e.altKey) return false;
    return keys === "Ctrl+="
      ? ["=", "+"].includes(e.key) || e.code === "NumpadAdd"
      : ["-", "_"].includes(e.key) || e.code === "NumpadSubtract";
  }
  const parts = keys.split("+");
  const key = parts.pop()!;
  const ctrl = parts.includes("Ctrl");
  if ((isMac ? e.metaKey : e.ctrlKey) !== ctrl) return false;
  if (
    e.altKey !== parts.includes("Alt") ||
    e.shiftKey !== parts.includes("Shift")
  )
    return false;
  // Alt changes the character on a Mac: the key's place (code) is read for letters.
  if (/^[0-9]$/.test(key))
    return e.code === `Digit${key}` || e.code === `Numpad${key}`;
  if (key.length === 1) return e.code === `Key${key.toUpperCase()}`;
  return e.key === key;
}

/** Keys as people read them: Ctrl+O, ⌥↑, Shift+Del… */
function keysText(keys: string): string {
  const names: Record<string, string> = isMac
    ? {
        Ctrl: "⌘",
        Alt: "⌥",
        Shift: "⇧",
        ArrowUp: "↑",
        ArrowDown: "↓",
        Delete: "⌦",
      }
    : { ArrowUp: "↑", ArrowDown: "↓", Delete: "Del" };
  return keys
    .split("+")
    .map((k) => names[k] ?? k)
    .join(isMac ? "" : "+");
}

function Tool({ tool }: { tool: ToolDef }) {
  const Icon = tool.icon;
  return (
    <Tooltip
      title={tool.label}
      description={keysText(tool.keys)}
      placement="bottom"
    >
      <TooltipTrigger
        aria-label={tool.label}
        aria-keyshortcuts={tool.keys.replace(
          "Ctrl",
          isMac ? "Meta" : "Control",
        )}
        isDisabled={tool.disabled}
        onPress={tool.run}
        className={cx(
          "flex size-8 shrink-0 items-center justify-center rounded-md text-sm font-medium text-tertiary outline-focus-ring focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50",
          tool.danger
            ? "hover:bg-error-primary hover:text-fg-error-primary"
            : "hover:bg-primary_hover hover:text-secondary",
        )}
      >
        <Icon className="size-4 shrink-0" />
      </TooltipTrigger>
    </Tooltip>
  );
}

/** The centre's zoom steps. */
const ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];

/** Rows without their children: what Undo keeps. */
const plainRows = (list: MetaParam[]): MetaParam[] =>
  list.map(({ children: _children, ...r }) => r as MetaParam);

/** A failed request's own words, else the fallback. */
const errorText = (err: unknown, fallback: string) =>
  err instanceof ApiError ? err.message : fallback;

const Sep = () => (
  <span
    className="mx-1 h-5 w-px shrink-0 bg-border-secondary"
    aria-hidden="true"
  />
);

function Tree({
  nodes,
  byId,
  selected,
  closed,
  visible,
  onSelect,
  onToggle,
  drag,
  depth = 0,
  rename,
  adding,
  parentId = null,
}: {
  drag?: TreeDrag;
  nodes: MetaParam[];
  byId: Map<number, MetaOption>;
  selected: number | null;
  closed: Set<number>;
  visible: (n: MetaParam) => boolean;
  onSelect: (id: number) => void;
  onToggle: (id: number) => void;
  depth?: number;
  /** The row being renamed, and its end (null name: left as it was). */
  rename?: {
    id: number | null;
    onDone: (id: number, name: string | null) => void;
  };
  /** A new meta being named: its folder (null: the top), type, and its end. */
  adding?: {
    parent: number | null;
    type: string;
    onDone: (name: string | null) => void;
  } | null;
  /** The folder these rows are in (null: the top). */
  parentId?: number | null;
}) {
  return (
    <ul
      role={depth ? "group" : "tree"}
      aria-label={depth ? undefined : t("Project")}
      className="space-y-0.5"
    >
      {nodes.map((n) => {
        const m = n.ref_meta_id ? byId.get(n.ref_meta_id) : null;
        const folder = !n.ref_meta_id;
        const open = folder && !closed.has(n.id);
        return (
          <li
            key={n.id}
            data-row={n.id}
            data-meta={n.ref_meta_id ?? undefined}
            role="treeitem"
            aria-selected={selected === n.id}
            aria-expanded={folder ? open : undefined}
          >
            <div
              draggable={!!drag}
              onDragStart={(e) => {
                e.stopPropagation();
                e.dataTransfer.effectAllowed = "copyMove";
                e.dataTransfer.setData("text/plain", String(n.id));
                drag?.start(n.id);
              }}
              // Top or bottom edge: before or after it; the middle of a folder: into it.
              onDragOver={(e) => {
                if (!drag || drag.dragId === null) return;
                e.preventDefault();
                e.stopPropagation();
                const box = e.currentTarget.getBoundingClientRect();
                const y = (e.clientY - box.top) / box.height;
                const zone: DropZone = folder
                  ? y < 0.25
                    ? "before"
                    : y > 0.75
                      ? "after"
                      : "into"
                  : y < 0.5
                    ? "before"
                    : "after";
                if (drag.dropAt?.id !== n.id || drag.dropAt.zone !== zone)
                  drag.hover({ id: n.id, zone });
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                drag?.drop();
              }}
              onDragEnd={() => drag?.end()}
              className={cx(
                "relative flex items-center gap-1 rounded-lg pr-2",
                selected === n.id
                  ? "bg-brand-primary_alt"
                  : "hover:bg-primary_hover",
                drag?.dragId === n.id && "opacity-50",
                drag?.dropAt?.id === n.id &&
                  drag.dropAt.zone === "into" &&
                  "ring-2 ring-brand ring-inset",
              )}
              style={{ paddingLeft: depth * 16 + 4 }}
            >
              {drag?.dropAt?.id === n.id && drag.dropAt.zone !== "into" && (
                <span
                  className={cx(
                    "pointer-events-none absolute right-1 h-0.5 rounded-full bg-brand-solid",
                    drag.dropAt.zone === "before" ? "-top-px" : "-bottom-px",
                  )}
                  style={{ left: depth * 16 + 4 }}
                />
              )}
              {folder ? (
                <button
                  type="button"
                  aria-label={
                    open
                      ? t("Close {name}", { name: n.label_name ?? "" })
                      : t("Open {name}", { name: n.label_name ?? "" })
                  }
                  onClick={() => onToggle(n.id)}
                  className="rounded p-0.5 text-fg-quaternary outline-focus-ring focus-visible:outline-2"
                >
                  {open ? (
                    <ChevronDown className="size-4" />
                  ) : (
                    <ChevronRight className="size-4" />
                  )}
                </button>
              ) : (
                <span className="w-5 shrink-0" />
              )}
              {rename?.id === n.id ? (
                <RenameBox
                  initial={n.label_name || m?.name || ""}
                  onDone={(name) => rename.onDone(n.id, name)}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => onSelect(n.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left text-sm outline-focus-ring focus-visible:outline-2"
                >
                  {folder ? (
                    <span className="flex size-7 shrink-0 items-center justify-center">
                      <Folder className="size-5 text-fg-quaternary" />
                    </span>
                  ) : (
                    <span className="size-7 shrink-0">
                      <TypeIcon code={m?.type} size="fill" />
                    </span>
                  )}
                  <span
                    className={cx(
                      "min-w-0 flex-1 truncate",
                      selected === n.id
                        ? "font-semibold text-brand-secondary"
                        : "font-medium text-secondary",
                    )}
                  >
                    {n.label_name ||
                      m?.name ||
                      (folder ? t("Folder") : `#${n.ref_meta_id}`)}
                  </span>
                  {folder ? (
                    <span className="text-xs text-quaternary">
                      {n.children?.length ?? 0}
                    </span>
                  ) : (
                    !m && (
                      <span className="text-xs text-error-primary">
                        {t("gone")}
                      </span>
                    )
                  )}
                </button>
              )}
            </div>
            {open && (!!n.children?.length || adding?.parent === n.id) && (
              <Tree
                nodes={(n.children ?? []).filter(visible)}
                byId={byId}
                selected={selected}
                closed={closed}
                visible={visible}
                onSelect={onSelect}
                onToggle={onToggle}
                drag={drag}
                depth={depth + 1}
                rename={rename}
                adding={adding}
                parentId={n.id}
              />
            )}
          </li>
        );
      })}
      {adding && adding.parent === parentId && (
        <li
          role="treeitem"
          aria-selected
          className="flex items-center gap-1 rounded-lg bg-brand-primary_alt pr-2"
          style={{ paddingLeft: depth * 16 + 4 }}
        >
          <span className="w-5 shrink-0" />
          {adding.type === "folder" ? (
            <span className="flex size-7 shrink-0 items-center justify-center">
              <Folder className="size-5 text-fg-quaternary" />
            </span>
          ) : (
            <span className="size-7 shrink-0">
              <TypeIcon code={adding.type} size="fill" />
            </span>
          )}
          <RenameBox initial="" onDone={adding.onDone} />
        </li>
      )}
    </ul>
  );
}

/** The picked meta running, as in the studio; a folder or a meta with no preview says so. */
function Preview({
  row,
  meta,
  folderSize,
}: {
  row: MetaParam | null;
  meta: MetaOption | null;
  folderSize: number;
}) {
  if (!row) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
        <p className="text-md font-semibold text-primary">
          {t("Pick a meta on the left")}
        </p>
        <p className="text-sm text-tertiary">
          {t("It shows here as people see it.")}
        </p>
      </div>
    );
  }
  if (!row.ref_meta_id) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
        <Folder className="size-8 text-fg-quaternary" />
        <p className="text-md font-semibold text-primary">
          {row.label_name || t("Folder")}
        </p>
        <p className="text-sm text-tertiary">
          {t(
            "{n} items. New metas and folders go in here while it is picked.",
            { n: folderSize },
          )}
        </p>
      </div>
    );
  }
  if (!meta || NO_PREVIEW.includes(meta.type ?? "")) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
        <p className="text-md font-semibold text-primary">
          {meta ? meta.name : t("This meta is gone.")}
        </p>
        <p className="text-sm text-tertiary">
          {meta
            ? t("A {type} has no preview here; open it in its editor.", {
                type: meta.type ?? t("meta"),
              })
            : t(
                "Remove it from the project, or restore it under Deleted metas.",
              )}
        </p>
      </div>
    );
  }
  return (
    <div className="p-6">
      <DrilldownHost>
        <MetaView key={meta.id} metaId={meta.id} />
      </DrilldownHost>
    </div>
  );
}

/** The picked row: its label in the project and its folder; for a meta, what it is. */
/** The rows with some labels as typed (held for Save). */
function withLabels(
  list: MetaParam[],
  looks: Record<number, string>,
): MetaParam[] {
  if (!Object.keys(looks).length) return list;
  return list.map((r) => ({
    ...r,
    label_name: looks[r.id] ?? r.label_name,
    children: r.children && withLabels(r.children, looks),
  }));
}

function Inspector({
  row,
  saved,
  save,
  run,
  reload,
  onLook,
}: {
  row: MetaParam;
  /** Its name as the server has it. */
  saved: string;
  save: (input: { label_name?: string | null }) => Promise<unknown>;
  /** Runs a save now (no Save button): errors show on the page. */
  run: (work: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
  /** The name as typed while it waits for Save (null: as saved). */
  onLook: (label: string | null) => void;
}) {
  const pendingKey = `folder:${row.id}`;
  const draft = useContext(PendingSaves)?.draft<string>(pendingKey);
  const [label, setLabel] = useState(draft ?? saved);
  const changed = label.trim() !== saved;
  const held = usePendingSave(
    pendingKey,
    changed,
    async () => {
      await save({ label_name: label.trim() || null });
      await reload();
      onLook(null);
    },
    label,
  );
  const onLookRef = useRef(onLook);
  onLookRef.current = onLook;
  useEffect(() => {
    if (held) onLookRef.current(changed ? label.trim() : null);
  }, [held, changed, label]);
  return (
    <Input
      size="sm"
      label={t("Folder name")}
      value={label}
      onChange={setLabel}
      onBlur={() =>
        !held &&
        changed &&
        void run(() => save({ label_name: label.trim() || null }))
      }
      onKeyDown={(e) =>
        e.key === "Enter" && (e.target as HTMLInputElement).blur()
      }
    />
  );
}

/** Types with no table, query or service of their own (as on the meta's page). */
const NO_DATA_SOURCE = [
  "app",
  "tabs",
  "theme",
  "menu_style",
  "website",
  "screen",
  "project",
  "dashboard",
];

/** The designer's onLoose: given, it is the project canvas (the Statuses list loads its own). */
const keepStatuses = () => undefined;

/** A workflow meta on the canvas: its statuses and moves, designed in place. */
/** A query meta on the canvas: the query builder, as on its own page. */
function QueryCanvas({
  metaId,
  footerHost,
  sourcesHost,
  footerH,
  zoom,
}: {
  metaId: number;
  /** The Components tab its tables and queries go to (null while hidden). */
  sourcesHost: HTMLElement | null;
  /** The footer panel its tabs go to (null while another tab is in front). */
  footerHost: HTMLElement | null;
  footerH: number;
  /** The centre's zoom: lengths inside it are scaled by it, so the space left is divided by it. */
  zoom: number;
}) {
  const [meta, setMeta] = useState<Meta | null>(null);
  useEffect(() => {
    let live = true;
    void metaApi.get(metaId).then((m) => live && setMeta(m));
    return () => {
      live = false;
    };
  }, [metaId]);
  return (
    <div
      className="p-4"
      // The canvas fills what the page header, menu bar, toolbar, tabs, footer panel and status bar leave.
      style={
        {
          "--qb-h": `calc((100dvh - ${footerH}px - 13.75rem) / ${zoom})`,
        } as CSSProperties
      }
    >
      {meta ? (
        <QueryDesigner
          meta={meta}
          tall
          footerHost={footerHost}
          sourcesHost={sourcesHost}
        />
      ) : (
        <div className="h-96 animate-pulse rounded-xl bg-secondary motion-reduce:animate-none" />
      )}
    </div>
  );
}

function WorkflowCanvas({
  metaId,
  options,
  onLoose,
  addSignal,
  onAddRequest,
  propsHost,
  unpick,
  onPick,
  onPartName,
}: {
  metaId: number;
  options: MetaOption[];
  onLoose?: (statuses: WfmStatus[]) => void;
  addSignal: { n: number; id: number; name?: string };
  onAddRequest?: () => void;
  propsHost: HTMLElement | null;
  unpick: number;
  onPick: (on: boolean) => void;
  onPartName: (name: string | null) => void;
}) {
  const [meta, setMeta] = useState<Meta | null>(null);
  useEffect(() => {
    let live = true;
    void metaApi.get(metaId).then((m) => live && setMeta(m));
    return () => {
      live = false;
    };
  }, [metaId]);
  return (
    <div className="p-4">
      {meta ? (
        <WorkflowDesigner
          meta={meta}
          options={options}
          fill
          tipped
          onLoose={onLoose}
          addSignal={addSignal}
          onAddRequest={onAddRequest}
          propsHost={propsHost}
          unpick={unpick}
          onPick={onPick}
          onPartName={onPartName}
        />
      ) : (
        <div className="h-96 animate-pulse rounded-xl bg-secondary motion-reduce:animate-none" />
      )}
    </div>
  );
}

/** Settings shown from the right rail's icons instead of the tab bar. */
const RAIL_TABS = ["access", "translations", "versions"];

/** The meta's own settings, as on its page: its name and tags, data source, and links and access. */
function MetaSettings({
  metaId,
  types,
  options,
  onSaved,
  tabsSlot,
  tab,
  setTab,
  reloadKey,
  active,
  onDraft,
  onMetasMade,
}: {
  /** In front (others stay mounted, hidden, keeping what was typed in them for Save). */
  active: boolean;
  /** Bumped when the canvas changed the meta (a component dropped on it). */
  reloadKey?: number;
  /** The tab shown; the page's rail can pick Translations or Versions. */
  tab: string;
  setTab: (tab: string) => void;
  /** Where its tab bar is drawn (above the scroller); inline when null. */
  tabsSlot: HTMLElement | null;
  metaId: number;
  types: MetaType[];
  options: MetaOption[];
  onSaved: (m: Meta) => void;
  /** Its general settings as typed, held for Save: shown at once. */
  onDraft?: (input: MetaInput) => void;
  /** Metas it made (a structure's grid and form): the project adds them after it. */
  onMetasMade?: (metaIds: number[]) => void;
}) {
  const { isAdmin } = useAuth();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(0);
  // Tabs opened while in front: they stay mounted, hidden, so changes not saved stay in them.
  const [seen, setSeen] = useState<string[]>([]);

  useEffect(() => {
    let live = true;
    metaApi.get(metaId).then(
      (m) => live && setMeta(m),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [metaId]);

  if (failed)
    return (
      <p className="text-sm text-tertiary">
        {t("Its settings could not be loaded.")}
      </p>
    );
  if (!meta)
    return (
      <div className="h-40 animate-pulse rounded-lg bg-secondary motion-reduce:animate-none" />
    );

  const code = meta.type?.code ?? "";
  const reload = () =>
    metaApi.get(metaId).then((m) => {
      setMeta(m);
      setSaved((n) => n + 1);
    });
  // A section: options of the meta form (parts), or a panel of its own (node).
  const panel = (id: string, label: string, node: ReactNode) => ({
    id,
    label,
    node,
  });
  const more: { id: string; label: string; node: ReactNode }[] = [
    ...(code === "datagrid"
      ? [
          panel(
            "drilldown",
            t("Drilldown"),
            <GridDrilldownPanel meta={meta} options={options} />,
          ),
          panel("filters", t("Filters"), <GridFilterLayoutPanel meta={meta} />),
          panel("layout", t("Layout"), <GridColumnsPanel meta={meta} />),
          panel("styles", t("Styles"), <GridStylesPanel meta={meta} />),
        ]
      : []),
    ...(code === "calendar"
      ? [
          panel(
            "calendar",
            t("Calendar"),
            <CalendarSettingsPanel meta={meta} />,
          ),
          panel("filters", t("Filters"), <GridFilterLayoutPanel meta={meta} />),
        ]
      : []),
    ...(code === "form"
      ? [
          panel(
            "form",
            t("Layout and buttons"),
            <FormSettingsPanel meta={meta} options={options} />,
          ),
        ]
      : []),
    ...(code === "tabs"
      ? [panel("tab-style", t("Tab style"), <TabsSettingsPanel meta={meta} />)]
      : []),
    ...(code === "matrix"
      ? [
          panel(
            "matrix",
            t("Matrix"),
            <MatrixDesigner meta={meta} options={options} />,
          ),
        ]
      : []),
    ...(code === "query" || code === "get"
      ? [
          panel(
            "parameters",
            t("Parameters"),
            <MetaParamsPanel meta={meta} options={options} />,
          ),
        ]
      : []),
    ...(code === "dashboard"
      ? [
          panel(
            "dashboard",
            t("Layout"),
            <DashboardDesigner
              meta={meta}
              options={options}
              onSaved={() => onSaved(meta)}
              reloadKey={reloadKey}
            />,
          ),
        ]
      : []),
    ...(code === "chart"
      ? [
          panel(
            "chart",
            t("Chart"),
            <ChartDesigner
              key={`${meta.table_name}-${meta.query_string}`}
              meta={meta}
              options={options}
              onSaved={() => onSaved(meta)}
            />,
          ),
        ]
      : []),
    ...(code === "app"
      ? [
          panel("link", t("Opens"), <AppLinkPanel meta={meta} />),
          panel("menu", t("App menu"), <AppSettingsPanel meta={meta} />),
          panel("picture", t("Pictures"), <AppPicturePanel meta={meta} />),
          panel("phone", t("Phone app"), <MobileSettingsPanel meta={meta} />),
        ]
      : []),
    ...(isAdmin && code === "structure"
      ? [
          panel(
            "table",
            t("Table"),
            <StructurePanel
              key={meta.table_name ?? ""}
              meta={meta}
              onTableChanged={reload}
              onScreensMade={onMetasMade}
            />,
          ),
        ]
      : []),
    ...(isAdmin && code !== "theme" && code !== "menu_style"
      ? [
          panel(
            "translations",
            t("Translations"),
            <TranslationsPanel meta={meta} />,
          ),
        ]
      : []),
    ...(isAdmin
      ? [
          panel(
            "versions",
            t("Versions"),
            <VersionsPanel meta={meta} onRestored={reload} />,
          ),
        ]
      : []),
  ];
  const tabs: {
    id: string;
    label: string;
    parts: MetaFormPart[];
    description: string;
  }[] = [
    {
      id: "general",
      label: t("General"),
      parts: ["name"],
      description: t("Its name, code, description and tags."),
    },
    ...(NO_DATA_SOURCE.includes(code)
      ? []
      : [
          {
            id: "data" as const,
            label: t("Data source"),
            parts: ["table", "query", "service"] as MetaFormPart[],
            description: isAdmin
              ? t("Its table, query or outside service.")
              : t("The table its records are kept in."),
          },
        ]),
    {
      id: "access",
      label: t("Access"),
      parts: ["links"],
      description: t("What it refers to, and who may open it."),
    },
    ...(isAdmin && code === "form"
      ? [
          {
            id: "scripts",
            label: t("Scripts"),
            parts: ["scripts"] as MetaFormPart[],
            description: t("JavaScript run on load, change and save."),
          },
        ]
      : []),
  ];
  // Every section is a tab; the bar scrolls sideways (no scrollbar, no band).
  const barItems = [
    ...tabs
      .filter((x) => !RAIL_TABS.includes(x.id))
      .map((x) => ({ id: x.id, label: x.label })),
    ...more.filter((x) => !RAIL_TABS.includes(x.id)),
  ];
  const shown =
    tabs.find((x) => x.id === tab) ??
    (more.some((x) => x.id === tab) || RAIL_TABS.includes(tab)
      ? null
      : tabs[0]);
  const shownPanel = more.find((x) => x.id === tab);
  const activeId = shownPanel?.id ?? shown?.id;
  if (active && activeId && !seen.includes(activeId))
    setSeen([...seen, activeId]);
  const mounted = (id: string) =>
    seen.includes(id) || (active && id === activeId);

  const bar = (
    <div
      className={cx(
        "flex h-11 overflow-x-auto scrollbar-hide border-b border-secondary bg-primary text-sm font-medium",
        !tabsSlot && "sticky -top-4 z-10 -mx-4 -mt-4 mb-4",
      )}
      role="tablist"
      aria-label={t("Settings")}
      data-no-rubber-band
      // A mouse wheel scrolls the bar sideways.
      onWheel={(e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX))
          e.currentTarget.scrollLeft += e.deltaY;
      }}
    >
      {barItems.map((x) => (
        <button
          key={x.id}
          type="button"
          role="tab"
          aria-selected={activeId === x.id}
          onClick={(e) => {
            setTab(x.id);
            e.currentTarget.scrollIntoView({
              block: "nearest",
              inline: "nearest",
              behavior: "smooth",
            });
          }}
          className={cx(
            "shrink-0 grow border-b-2 px-3 py-2.5 whitespace-nowrap outline-focus-ring focus-visible:outline-2 focus-visible:-outline-offset-2",
            activeId === x.id
              ? "border-fg-brand-primary_alt text-brand-secondary"
              : "border-transparent text-tertiary hover:text-secondary",
          )}
        >
          {x.label}
        </button>
      ))}
    </div>
  );
  return (
    <div>
      {tabsSlot ? createPortal(bar, tabsSlot) : bar}
      {/* The meta page's panels, fitted to the side panel: rows stacked, no card or side padding. */}
      <NarrowSettings.Provider value>
        {more
          .filter((x) => mounted(x.id))
          .map((x) => (
            <div
              key={`${x.id}-${saved}`}
              hidden={x.id !== activeId}
              className="[&>section]:rounded-none [&>section]:bg-transparent [&>section]:shadow-none [&>section>div]:px-0! [&>section>div:first-child]:flex-col! [&>section>div:first-child]:items-stretch! [&>section>div:first-child]:pt-0! [&_select]:max-w-full [&_select]:min-w-0"
            >
              {x.node}
            </div>
          ))}
      </NarrowSettings.Provider>
      {tabs
        .filter((x) => mounted(x.id))
        .map((x) => (
          <div key={x.id} hidden={x.id !== activeId}>
            <MetaFormModal
              key={`${x.id}-${saved}`}
              inline
              compact
              parts={x.parts}
              title={x.label}
              description={x.description}
              meta={meta}
              types={types}
              options={options}
              onClose={() => {}}
              autoSave
              onDraft={onDraft}
              onSaved={(m) => {
                // Not remounted: the box being typed in keeps its place.
                setMeta(m);
                onSaved(m);
              }}
            />
          </div>
        ))}
    </div>
  );
}

/** With no project open: make one or open one. */
function StartScreen({
  options,
  onNew,
  onOpen,
}: {
  options: MetaOption[];
  onNew: () => void;
  onOpen: (id: number) => void;
}) {
  const { designs } = useAuth();
  const projects = options.filter((o) => o.type === "project" && designs(o));
  return (
    <div className="min-h-0 flex-1 overflow-auto bg-secondary_alt">
      <div className="mx-auto max-w-3xl px-6 py-12">
        <h1 className="text-display-xs font-semibold text-primary">
          {t("Project manager")}
        </h1>
        <p className="mt-1 text-md text-tertiary">
          {t(
            "Keep the metas of one piece of work together, in folders, and see each one running as you go.",
          )}
        </p>
        <button
          type="button"
          onClick={onNew}
          className="mt-8 flex w-full items-center gap-4 rounded-xl bg-primary px-5 py-5 text-left shadow-xs ring-1 ring-secondary outline-focus-ring hover:ring-brand focus-visible:outline-2"
        >
          <span className="flex size-10 items-center justify-center rounded-lg bg-brand-primary_alt">
            <Plus className="size-5 text-fg-brand-primary" />
          </span>
          <span>
            <span className="block text-md font-semibold text-primary">
              {t("New project")}
            </span>
            <span className="block text-sm text-tertiary">
              {t("Start empty, then add metas.")}
            </span>
          </span>
        </button>
        <h2 className="mt-10 mb-3 text-sm font-semibold text-secondary">
          {t("Open a project")}
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {projects.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                onClick={() => onOpen(o.id)}
                className="flex w-full items-center gap-3 rounded-xl bg-primary px-4 py-3.5 text-left text-sm shadow-xs ring-1 ring-secondary outline-focus-ring hover:ring-brand focus-visible:outline-2"
              >
                <span className="size-6 shrink-0">
                  <TypeIcon code="project" size="fill" />
                </span>
                <span className="min-w-0 flex-1 truncate font-medium text-primary">
                  {o.name}
                </span>
                <span className="truncate text-xs text-quaternary">
                  {o.code}
                </span>
              </button>
            </li>
          ))}
          {!projects.length && (
            <li className="text-sm text-tertiary">{t("No projects yet.")}</li>
          )}
        </ul>
      </div>
    </div>
  );
}

/** Makes a meta: of a fixed type (a new project), or of a type picked here. */
function NewMetaDialog({
  title,
  description,
  types,
  fixedType,
  taken,
  onClose,
  onCreated,
}: {
  title: string;
  description: string;
  types: MetaType[];
  fixedType?: string;
  /** Codes already in use. */
  taken: Set<string>;
  onClose: () => void;
  onCreated: (m: Meta) => void;
}) {
  const [name, setName] = useState("");
  const [typeCode, setTypeCode] = useState(fixedType ?? "datagrid");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shownCode = metaCode(name, typeCode, taken);

  async function create() {
    const type = types.find((x) => x.code === typeCode);
    if (!type || !name.trim() || !shownCode) return;
    setBusy(true);
    setError(null);
    try {
      const made = await metaApi.create({
        code: shownCode,
        name: name.trim(),
        type_id: type.id,
        is_active: true,
      });
      onCreated({ ...made, type: made.type ?? type });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : t("It could not be made."),
      );
      setBusy(false);
    }
  }

  return (
    <Modal title={title} description={description} onClose={onClose} size="md">
      <div className="modal-split space-y-4">
        <div className="modal-scroll space-y-4">
          {error && <Alert>{error}</Alert>}
          <Input
            label={t("Name")}
            value={name}
            onChange={setName}
            isRequired
            autoFocus
            hint={
              shownCode ? t("Code: {code}", { code: shownCode }) : undefined
            }
          />
          {!fixedType && (
            <NativeSelect
              label={t("Type")}
              value={typeCode}
              onChange={(e) => setTypeCode(e.target.value)}
              // A widget made here is drawn (see WidgetDrawingTab); templates come with their widgets.
              options={types.filter((x) => x.code !== "widget_template").map((x) => ({ label: x.name, value: x.code }))}
            />
          )}
        </div>
        <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
          <Button size="sm" color="secondary" onPress={onClose}>
            {t("Cancel")}
          </Button>
          <Button
            size="sm"
            isDisabled={!name.trim() || !shownCode}
            isLoading={busy}
            showTextWhileLoading
            onPress={create}
          >
            {t("Create")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
