import { currentLocale, setLocale, t } from "../i18n";
import { showError, toast } from "./notices";

const BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api";
const TOKEN_KEY = "auth_token";

/** A page of the backend itself (not its API), e.g. where Google sign-in starts. */
export const backendUrl = (path: string) =>
  BASE_URL.replace(/\/api\/?$/, "") + path;

export class ApiError extends Error {
  status: number;
  errors?: Record<string, string[]>;
  /** The whole answer, for errors that carry more than a message (e.g. the issues a publish was refused for). */
  body?: Record<string, unknown> | null;

  constructor(
    status: number,
    message: string,
    errors?: Record<string, string[]>,
    body?: Record<string, unknown> | null,
  ) {
    super(message);
    this.status = status;
    this.errors = errors;
    this.body = body;
  }
}

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => {
    localStorage.setItem(TOKEN_KEY, token);
    forgetReads();
  },
  clear: () => {
    localStorage.removeItem(TOKEN_KEY);
    forgetReads();
  },
};

/**
 * What a screen is built from (a meta, its params and actions, a page, themes, the user's access and
 * session values): kept once loaded, until anything is changed, someone signs in or out, or the
 * language changes. Records, charts and the rest are always asked for afresh.
 */
const SETUP = [
  /^\/metas\/\d+(\?translated=1)?$/,
  /^\/metas\/\d+\/(params|actions)(\?[^/]*)?$/,
  /^\/metas\/\d+\/page$/,
  /^\/workflows\/\d+(\?translated=1)?$/,
  /^\/(themes|menu-styles|meta-tree|meta-types|metas\/options|user|user\/access|user\/session)$/,
];
const kept = new Map<string, Promise<unknown>>();
// Reads on their way: the same one asked for again meanwhile (e.g. by two widgets) waits for it.
const pending = new Map<string, Promise<unknown>>();
// Bumped by every change, so a read sent before it isn't kept afterwards.
let round = 0;

/** Forgets every kept read: after a change, signing in or out, or another language. */
export function forgetReads(): void {
  round++;
  kept.clear();
  pending.clear();
}

/**
 * Writes that change nothing worth announcing (signing in, previews, checks, marking read) or
 * that say how they went on the screen already; every other write that works shows a toast.
 */
const QUIET = [
  /^\/(login|logout|register|forgot-password|auth\/|user\/(locale|theme)|user\/session\/refresh|session-values\/test)/,
  /^\/notifications\//,
  /\/(preview|check)(\?|$)/,
  /^\/excel-structure(\/[^/?]+(\/columns)?)?(\?|$)/,
  /^\/metas\/\d+\/document-assets$/,
  /^\/chats(\/|\?|$)/,
  // A read sent as POST (many ids): it saves nothing.
  /^\/metas\/\d+\/consolidate\//,
  // A form script's fill(): rows read by code.
  /^\/run\/rows$/,
];

/**
 * Writes that change nothing a screen is built from, so the kept setup reads stay (the messenger
 * writes every few seconds; opening or starring a meta notes it for the Meta studio lists).
 */
const KEEPS_SETUP = /^\/(chats(\/|\?|$)|metas\/\d+\/(viewed|star)$|run\/rows$)/;

/** What the toast says for a write that worked. */
const DONE: [RegExp, string][] = [
  [/\/publish$/, "Published"],
  [/\/unpublish$/, "Taken down"],
  [/\/(send|run)$/, "Done"],
  [/\/(restore|rollback)$/, "Restored"],
  [/\/import$/, "Imported"],
  [/\/(copy|derive)$/, "Copied"],
  [/\/release$/, "Released"],
];

/**
 * How a failure is told: field errors (422 with errors) stay next to the fields and an ended
 * session asks to sign in again. A failed write or an unexpected failure of a read (server error,
 * no connection) opens the error dialog; other read errors are left to the screen.
 */
function tell(err: unknown, path: string, write: boolean): void {
  if (!(err instanceof ApiError)) return;
  if (customerLost(err)) return;
  if (err.status === 401) {
    if (!/^\/(login|register|auth\/)/.test(path) && tokenStore.get()) {
      showError(t("Your session has ended. Sign in again to carry on."), {
        title: "Signed out",
        session: true,
      });
    }
    return;
  }
  if (err.status === 422 && err.errors && Object.keys(err.errors).length > 0)
    return;
  if (write || err.status === 0 || err.status >= 500) {
    showError(err.message, {
      title: write ? "Not saved" : "Something went wrong",
    });
  }
}

export interface ApiOptions extends RequestInit {
  /** false: no toast or error dialog; the screen tells the user itself. */
  notify?: boolean;
  /**
   * Inside saveTogether: names what this write makes, so a later write of the same batch can
   * give "@ref:name" for its id (e.g. a field put inside a group made just before).
   */
  batchRef?: string;
}

type CustomersHandler = (
  customers: { id: number; code: string; name: string; is_admin: boolean }[],
) => void;
let onCustomerLost: CustomersHandler | null = null;

/** Called when the login no longer has a customer to work in (none picked, or taken out of it). */
export function whenCustomerLost(handler: CustomersHandler | null): void {
  onCustomerLost = handler;
}

type WriteListener = (ok: boolean) => void;
const writeListeners = new Set<WriteListener>();

/** Hears how every write ends (ok or not), e.g. for a Save button to play its check. Returns the unsubscribe. */
export function onWrite(listener: WriteListener): () => void {
  writeListeners.add(listener);
  return () => void writeListeners.delete(listener);
}

/** 409 "Pick a customer." and 403 "You are no longer in this customer." carry the person's customers: off to pick one. */
function customerLost(err: ApiError): boolean {
  const customers = err.body?.customers;
  if ((err.status !== 409 && err.status !== 403) || !Array.isArray(customers))
    return false;
  onCustomerLost?.(customers);
  return true;
}

let toastsOff = 0;
/**
 * Writes that work show no toast until the returned function is called (a page that shows
 * how its saves went itself, e.g. the project manager's status bar). Errors still tell.
 */
export function quietWrites(): () => void {
  toastsOff++;
  return () => void toastsOff--;
}

/** Single place that adds the token and turns errors into ApiError; reads are shared and setup kept (see SETUP). */
export function api<T>(
  path: string,
  { notify = true, batchRef, ...options }: ApiOptions = {},
): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  // Inside saveTogether: held, to go in its one transaction (files are sent as they are).
  if (method !== "GET" && held && !(options.body instanceof FormData)) {
    const ops = held;
    return new Promise<T>((resolve, reject) => {
      ops.push({
        method,
        path,
        body:
          typeof options.body === "string" && options.body
            ? JSON.parse(options.body)
            : null,
        ref: batchRef,
        resolve: resolve as (value: unknown) => void,
        reject,
      });
    });
  }
  if (method !== "GET") {
    const forget = KEEPS_SETUP.test(path) ? () => {} : forgetReads;
    forget();
    return send<T>(path, options)
      .then(
        (data) => {
          if (notify && !toastsOff && !QUIET.some((re) => re.test(path))) {
            toast(
              t(
                method === "DELETE"
                  ? "Deleted"
                  : // A form with Remove duplicates updated the record already there.
                    (data as { _existing?: boolean } | null)?._existing
                    ? "Saved over the existing record"
                    : (DONE.find(([re]) => re.test(path.split("?")[0]))?.[1] ??
                      "Saved"),
              ),
            );
          }
          writeListeners.forEach((l) => l(true));
          return data;
        },
        (err) => {
          writeListeners.forEach((l) => l(false));
          if (notify) tell(err, path, true);
          throw err;
        },
      )
      .finally(forget);
  }
  const key = `${tokenStore.get() ?? ""} ${currentLocale()} ${path}`;
  const known = kept.get(key) ?? pending.get(key);
  // Each caller gets its own copy: one changing what it got must not change it for the others.
  if (known) return known.then(copy) as Promise<T>;

  const at = round;
  const read = send<T>(path, options);
  if (held) {
    readsWaited++;
    void read.then(
      () => readsWaited--,
      () => readsWaited--,
    );
  }
  if (notify) read.catch((err) => tell(err, path, false));
  pending.set(key, read);
  const keep = SETUP.some((re) => re.test(path));
  read.then(
    () => {
      if (pending.get(key) === read) pending.delete(key);
      if (keep && at === round) kept.set(key, read);
    },
    () => {
      if (pending.get(key) === read) pending.delete(key);
    },
  );
  return read.then(copy);
}

/** A write held by saveTogether, answered once its transaction is done. */
type HeldWrite = {
  method: string;
  path: string;
  body: unknown;
  ref?: string;
  resolve: (value: unknown) => void;
  reject: (err: unknown) => void;
};
let held: HeldWrite[] | null = null;
// Reads started while writes are held: their answers may lead to more writes.
let readsWaited = 0;

/**
 * Runs the tasks with their writes held, then sends those writes together (POST /batch): the
 * server saves them in one transaction, so all of them are saved or none. Each held write is then
 * answered with its own result, or with the batch's error when it failed.
 * A task must make its writes without waiting for one before the next: a write made after the
 * batch went (a task still running) is sent on its own.
 * Returns the error when the batch failed (nothing was saved), else null, once every task ended.
 * quiet: no toast or error dialog (a save made by itself; the caller shows what went wrong).
 */
export async function saveTogether(
  tasks: (() => unknown)[],
  { quiet = false }: { quiet?: boolean } = {},
): Promise<{ failed: unknown }> {
  const ops: HeldWrite[] = [];
  held = ops;
  let ended = false;
  const all = Promise.allSettled(
    tasks.map((task) => Promise.resolve().then(task)),
  ).then(() => {
    ended = true;
  });
  // Until every task ended or waits on a held write: no read under way and nothing new held for a few turns.
  let still = 0;
  let count = -1;
  while (!ended && still < 3) {
    await new Promise((r) => setTimeout(r, 0));
    if (readsWaited === 0 && ops.length === count) still++;
    else {
      still = 0;
      count = ops.length;
    }
  }
  held = null;
  let failed: unknown = null;
  if (ops.length) {
    try {
      const done = await api<{ results: { status: number; body: unknown }[] }>(
        "/batch",
        {
          notify: !quiet,
          method: "POST",
          body: JSON.stringify({
            ops: ops.map(({ method, path, body, ref }) => ({
              method,
              path,
              body,
              ...(ref ? { ref } : {}),
            })),
          }),
        },
      );
      ops.forEach((op, i) => op.resolve(done.results[i]?.body ?? null));
    } catch (err) {
      failed = err;
      ops.forEach((op) => op.reject(err));
    }
  }
  await all;
  return { failed };
}

const copy = <T>(data: T): T =>
  data === null || typeof data !== "object" ? data : structuredClone(data);

/**
 * Guests on a customer's public page (/c/{code}/portal/… or /c/{code}/site/…) ask that customer:
 * without a token, the address is all the server has to go by.
 */
export function guestCustomerCode(): string | null {
  // A phone app is built for one customer (VITE_MOBILE_CUSTOMER, see mobileApi).
  return (
    window.location.pathname.match(/^\/c\/([^/]+)\//)?.[1] ??
    import.meta.env.VITE_MOBILE_CUSTOMER ??
    null
  );
}

// What the server answers per address (routes/api.php: the public group, also under /c/{code}).
const PUBLIC = /^\/((metas|workflows|mobile)\/\d+|site(\?|$)|user\/access$)/;

/** On another customer's public page even a signed-in person is a guest there (the server drops the token). */
function withCustomer(path: string): string {
  const code = PUBLIC.test(path) ? guestCustomerCode() : null;
  return code ? `/c/${encodeURIComponent(code)}${path}` : path;
}

async function send<T>(path: string, options: RequestInit): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  // FormData sets its own multipart Content-Type, with the boundary.
  if (options.body && !(options.body instanceof FormData))
    headers.set("Content-Type", "application/json");

  const token = tokenStore.get();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const res = await fetch(`${BASE_URL}${withCustomer(path)}`, {
    ...options,
    headers,
  }).catch((err: unknown) => {
    // Aborted on purpose: not a failure to tell anyone about.
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError(
      0,
      t(
        "The server could not be reached. Check your connection and try again.",
      ),
    );
  });
  // The server says which language it picked (the user's, the browser's or the default).
  const language = res.headers.get("Content-Language");
  if (language && language !== currentLocale()) void setLocale(language);
  const data = res.status === 204 ? null : await res.json().catch(() => null);

  if (!res.ok) {
    throw new ApiError(
      res.status,
      data?.message ?? t("Request failed."),
      data?.errors,
      data,
    );
  }
  return data as T;
}

/** Downloads a file the API sends (e.g. an Excel export) under the name it gives. */
export async function downloadFile(
  path: string,
  fallbackName: string,
): Promise<void> {
  const headers = new Headers({ Accept: "application/json" });
  const token = tokenStore.get();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const res = await fetch(`${BASE_URL}${path}`, { headers });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(
      res.status,
      data?.message ?? t("The file could not be downloaded."),
      data?.errors,
    );
  }

  // filename* carries the UTF-8 name (e.g. Cyrillic); plain filename only an ASCII stand-in.
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  const name =
    (encoded && decodeURIComponent(encoded)) ||
    /filename="?([^";]+)"?/.exec(disposition)?.[1] ||
    fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
