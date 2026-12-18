// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import Logger from "js-logger";
import { castArray, isBoolean, isPlainObject, isString } from "lodash";
import { isRunning, type PluginManager } from "@opencop/contributions/host";
import type { PluginModule } from "@opencop/contributions/plugin";
import { importPluginEntry } from "./import-plugin-entry";
import {
    pluginIndexStateRegistry,
    pluginOrderRegistry,
    refusedPluginRegistry,
    type RefusedPlugin,
} from "./plugin-records";

const logger = Logger.get("plugin-host");

/** Where the plugin index is served, in every way the app runs. */
export const PLUGIN_INDEX_URL = "/plugins/index.json";

/**
 * One plugin in the plugin index. A loadable entry has an `entryUrl` the loader imports; a
 * refused one carries the `reason` the index's producer (the build, the dev server or the
 * container entrypoint) refused it for, and is shown on `/admin/plugins`.
 */
export interface PluginIndexEntry {
    id: string;
    /** The plugin's own version, from its `package.json`. */
    version?: string;
    /** The OpenCOP release the plugin was built against: its `@opencop/*` peer version. */
    builtAgainst?: string;
    /** `bundled` (built with this app) or `external` (from an operator's plugin folder). */
    source?: string;
    entryUrl?: string;
    refused?: boolean;
    reason?: string;
}

/**
 * The plugin index — the host's one document about its plugins, produced where the app is
 * served (`/plugins/index.json`): loadable plugins in their resolved order, then refused
 * ones. `warnings` are the producer's notes an operator should see (a malformed plugin-order
 * file, say).
 */
export interface PluginIndexDocument {
    /** The index format; see {@link PLUGIN_INDEX_VERSION}. */
    version?: number;
    plugins: PluginIndexEntry[];
    hostVersion?: string;
    warnings?: string[];
}

/** Why a plugin index fetch did not produce a usable document. */
export type PluginIndexFailureReason =
    /** The request never completed — offline, DNS, TLS, CORS. */
    | "network"
    /** The server answered, but not with the document (5xx, 403, a proxy error page). */
    | "http"
    /** The document was served but is not valid JSON, or not the shape we require. */
    | "schema";

/**
 * The outcome of one plugin index fetch.
 *
 * `absent` is the **only** case `/admin/plugins` does not report (the loader still logs it): a
 * 404 is the "this install serves no plugins" state, indistinguishable from a vanilla build.
 * Every other non-success is a `failed` an operator must be able to see, because it is a
 * misconfiguration or an outage, not a decision.
 * Collapsing the two would make a transient outage look like a plugin-free install, and whole
 * features ship as plugins.
 */
export type PluginIndexResult =
    | { readonly status: "absent" }
    | { readonly status: "loaded"; readonly document: PluginIndexDocument }
    | {
          readonly status: "failed";
          readonly reason: PluginIndexFailureReason;
          readonly detail: string;
      };

/**
 * What the last {@link runPluginLoader} run produced, for the admin surface. `pending` is the
 * pre-first-run state; `retrying` means a transient failure is being re-attempted and the
 * operator need not act yet.
 */
export type PluginIndexState =
    | { readonly status: "pending" }
    | { readonly status: "retrying"; readonly attempt: number; readonly detail: string }
    | { readonly status: "absent" }
    | {
          readonly status: "loaded";
          readonly pluginCount: number;
          readonly warnings: readonly string[];
      }
    | {
          readonly status: "failed";
          readonly reason: PluginIndexFailureReason;
          readonly detail: string;
      };

/** Transient failures worth another attempt; a 4xx or a bad schema will not fix itself. */
const RETRYABLE: ReadonlySet<PluginIndexFailureReason> = new Set(["network", "http"]);

/**
 * How hard to try before handing the failure to the operator. Exponential from
 * `baseDelayMs`, so the default spends ~1.5s total — long enough to ride out a blip on app
 * start, short enough that a real outage surfaces promptly.
 */
export interface RetryPolicy {
    readonly maxAttempts: number;
    readonly baseDelayMs: number;
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = { maxAttempts: 3, baseDelayMs: 500 };

/** The plugin index format this app reads. A document that names another is refused whole. */
export const PLUGIN_INDEX_VERSION = 1;

/** Where every plugin entry is served; an entry URL anywhere else is refused. */
const PLUGIN_URL_PREFIX = "/plugins/";

/** A `.` or `..` path segment, written plainly or percent-encoded. */
const DOT_SEGMENT = /(^|\/)(\.|%2e){1,2}(\/|$|[?#])/i;

/** The entry fields that, when present, must be text. */
const ENTRY_TEXT_FIELDS = ["version", "builtAgainst", "source", "reason"] as const;

const isOptionalString = (value: unknown) => value === undefined || isString(value);

/**
 * Whether `entryUrl` names a module under `/plugins/` on this origin. A dot segment is refused
 * before resolving, since resolving would hide where the URL climbs out of its plugin's folder.
 */
function isPluginEntryUrl(entryUrl: string): boolean {
    if (DOT_SEGMENT.test(entryUrl)) return false;
    try {
        const resolved = new URL(entryUrl, window.location.origin);
        return (
            resolved.origin === window.location.origin &&
            resolved.pathname.startsWith(PLUGIN_URL_PREFIX)
        );
    } catch {
        return false;
    }
}

/** Why one plugin index entry cannot be used as it stands, or `undefined` when it can. */
function entryProblem(entry: unknown): string | undefined {
    if (!isPlainObject(entry)) return "it is not an object";
    const fields = entry as Record<string, unknown>;
    if (!isString(fields.id) || fields.id.length === 0) return "it has no id";
    if (fields.refused !== undefined && !isBoolean(fields.refused))
        return "`refused` is not true or false";
    for (const name of ENTRY_TEXT_FIELDS)
        if (!isOptionalString(fields[name])) return `\`${name}\` is not text`;
    if (fields.refused) return undefined;
    if (!isString(fields.entryUrl)) return "it has no entry URL";
    if (!isPluginEntryUrl(fields.entryUrl))
        return `its entry URL ${fields.entryUrl} is not under ${PLUGIN_URL_PREFIX}`;
    return undefined;
}

/**
 * How long one plugin index fetch may take, body included, before it fails as a `network`
 * failure (and is retried). Long enough for a slow network; finite, because ingest waits for the
 * loader to finish, so a request that hangs must end.
 */
export const PLUGIN_INDEX_FETCH_TIMEOUT_MS = 60_000;

/**
 * The entry as the loader uses it: unchanged when it is valid, otherwise a refusal that names
 * what is wrong with it. An entry with no usable id is named by its place in the list.
 */
function toEntry(entry: unknown, index: number): PluginIndexEntry {
    const problem = entryProblem(entry);
    if (problem === undefined) return entry as PluginIndexEntry;
    const { id, version } = (isPlainObject(entry) ? entry : {}) as Record<string, unknown>;
    return {
        id: isString(id) && id.length > 0 ? id : `plugins[${index}]`,
        version: isString(version) ? version : undefined,
        refused: true,
        reason: `its plugin index entry is not valid: ${problem}`,
    };
}

/**
 * Read a parsed plugin index into the document the loader uses, or say why it cannot.
 *
 * Only a document the loader cannot read at all is refused whole: one that is not an object,
 * names an index version other than {@link PLUGIN_INDEX_VERSION}, or has no `plugins` list.
 * Anything wrong inside the list is confined to its entry, which becomes a refusal that
 * `/admin/plugins` shows on that plugin's row, so one bad entry never stops the other plugins.
 * A malformed `warnings` or `hostVersion` is dropped, with a warning that says so.
 *
 * Validated rather than cast, because {@link runPluginLoader} iterates it: a hand-edited or
 * truncated document must report a misconfiguration, not throw out of an unawaited promise.
 */
export function validateDocument(value: unknown): PluginIndexDocument | string {
    if (!isPlainObject(value)) return "the document is not an object";
    const { version, plugins, warnings, hostVersion } = value as Record<string, unknown>;
    if (version !== undefined && version !== PLUGIN_INDEX_VERSION)
        return `index version ${JSON.stringify(version)} is not one this app reads`;
    if (!Array.isArray(plugins)) return "`plugins` is missing or not a list";

    const warningList = warnings === undefined ? [] : castArray(warnings);
    const textWarnings = warningList.filter(isString);
    if (textWarnings.length < warningList.length)
        textWarnings.push("the plugin index holds a warning that is not text; it is not shown");
    if (!isOptionalString(hostVersion))
        textWarnings.push("the plugin index's hostVersion is not text; it is ignored");

    return {
        ...(version === undefined ? {} : { version: PLUGIN_INDEX_VERSION }),
        plugins: plugins.map(toEntry),
        ...(isString(hostVersion) ? { hostVersion } : {}),
        ...(textWarnings.length > 0 ? { warnings: textWarnings } : {}),
    };
}

/**
 * Fetch and validate the plugin index from its fixed path. Distinguishes the outcomes rather
 * than returning `null` for all of them — see {@link PluginIndexResult}.
 */
export async function loadPluginIndex(): Promise<PluginIndexResult> {
    let res: Response;
    try {
        res = await fetch(PLUGIN_INDEX_URL, {
            cache: "no-store",
            signal: AbortSignal.timeout(PLUGIN_INDEX_FETCH_TIMEOUT_MS),
        });
    } catch (err) {
        return { status: "failed", reason: "network", detail: String(err) };
    }

    if (res.status === 404) return { status: "absent" };
    if (!res.ok) {
        return {
            status: "failed",
            reason: "http",
            detail: `${res.status} ${res.statusText}`.trim(),
        };
    }

    let parsed: unknown;
    try {
        parsed = await res.json();
    } catch (err) {
        return { status: "failed", reason: "schema", detail: `invalid JSON: ${String(err)}` };
    }

    const validated = validateDocument(parsed);
    if (typeof validated === "string")
        return { status: "failed", reason: "schema", detail: validated };

    return { status: "loaded", document: validated };
}

/** Publish the loader's outcome for {@link usePluginIndexState}. */
function publish(state: PluginIndexState): void {
    pluginIndexStateRegistry.replace([state]);
}

const wait = (ms: number): Promise<void> =>
    new Promise((resolve) => {
        setTimeout(resolve, ms);
    });

/**
 * Fetch the index, retrying a transient failure with a short backoff. A `schema` failure is
 * returned immediately — re-fetching a malformed file yields the same malformed file.
 */
async function fetchWithRetry(
    policy: RetryPolicy,
    isCancelled?: () => boolean,
): Promise<PluginIndexResult> {
    let last: PluginIndexResult = { status: "failed", reason: "network", detail: "not attempted" };
    for (let attempt = 1; attempt <= policy.maxAttempts; attempt++) {
        last = await loadPluginIndex();
        if (last.status !== "failed" || !RETRYABLE.has(last.reason)) return last;
        if (attempt === policy.maxAttempts || isCancelled?.()) return last;
        publish({ status: "retrying", attempt, detail: last.detail });
        logger.warn(
            `plugin index fetch failed (${last.reason}: ${last.detail}); retrying (${attempt}/${policy.maxAttempts - 1})`,
        );
        await wait(policy.baseDelayMs * 2 ** (attempt - 1));
        // Re-check after the wait: a teardown landing mid-backoff would otherwise still spend
        // one more request. `runPluginLoader` checks again before it reconciles.
        if (isCancelled?.()) return last;
    }
    return last;
}

/** The specifier a browser names when a module imports one the import map does not map. */
const UNMAPPED_SPECIFIER = /resolve module specifier ["']([^"']+)["']/;

/**
 * Why importing a plugin's entry failed, in the operator's words. A bare import the import map
 * does not provide is the plugin author's mistake (the plugin should have bundled it), so the
 * module is named; anything else is passed on as the browser reported it.
 */
export function importRefusal(error: unknown): string {
    const unmapped = UNMAPPED_SPECIFIER.exec(String(error));
    return unmapped
        ? `imports ${unmapped[1]}, which this OpenCOP release does not provide; the plugin must bundle it`
        : `could not be imported: ${String(error)}`;
}

/**
 * How long one plugin's entry may take to import before it is refused. Generous, so a slow
 * network still loads the plugin; finite, so an import that never settles refuses only that
 * plugin instead of holding every other one.
 */
export const PLUGIN_IMPORT_TIMEOUT_MS = 60_000;

/** The refusal for an entry that did not import within {@link PLUGIN_IMPORT_TIMEOUT_MS}. */
const IMPORT_TIMED_OUT = `did not finish importing within ${PLUGIN_IMPORT_TIMEOUT_MS / 1000} seconds`;

/**
 * Import one entry and read the plugin it exports, or say why it cannot be loaded. Never
 * rejects: a failed import, a module that is not the plugin, and an import that outlasts
 * {@link PLUGIN_IMPORT_TIMEOUT_MS} each resolve to a refusal for this plugin alone. An import
 * that settles after its timeout is ignored.
 */
async function importPlugin(id: string, entryUrl: string): Promise<PluginModule | string> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<string>((resolve) => {
        timer = setTimeout(() => resolve(IMPORT_TIMED_OUT), PLUGIN_IMPORT_TIMEOUT_MS);
    });
    const imported = importPluginEntry(entryUrl).then(
        (exports: unknown) => pluginModuleOf(exports, id),
        (error: unknown) => importRefusal(error),
    );
    try {
        return await Promise.race([imported, timedOut]);
    } finally {
        clearTimeout(timer);
    }
}

/** The plugin a module exports by default, or why it is not the plugin entry `id` names. */
export function pluginModuleOf(exports: unknown, id: string): PluginModule | string {
    const plugin = (exports as { default?: Partial<PluginModule> } | undefined)?.default;
    const manifestId = plugin?.manifest?.id;
    if (typeof manifestId !== "string" || typeof plugin?.install !== "function")
        return "its entry module does not export a plugin as its default export";
    if (manifestId !== id)
        return `its manifest id is ${manifestId}, but its package.json declares ${id}`;
    return plugin as PluginModule;
}

/**
 * Read the plugin index and **reconcile** the manager's loaded set against it. Each new
 * loadable entry's module is imported from its `entryUrl` (see {@link importPluginEntry}).
 *
 * Every entry the producer did not refuse loads; the loader checks no runtime-feature flag.
 *
 * **Reconcile, don't reset.** On a re-run (a remount, a hot reload), this unloads only plugins
 * the index no longer lists and loads only ones not yet active, leaving already-loaded plugins
 * in place, so a re-run never tears down (and briefly blanks the map for) a running plugin.
 * The caller must therefore NOT unload everything before each run.
 *
 * **A failed fetch changes nothing.** Reconciling against a document we could not read would
 * unload every running plugin, so a failure publishes the state and returns.
 *
 * Every refusal — the producer's, an entry the loader cannot use, an entry that will not
 * import or takes longer than {@link PLUGIN_IMPORT_TIMEOUT_MS}, a module that is not the
 * plugin its entry names — is published for `/admin/plugins` and never stops another plugin.
 * Plugins load in the index's order, which is published as the plugin order (the load order).
 *
 * `isCancelled` lets a caller drop a load whose effect was torn down mid-flight. `retry` paces
 * the transient-failure attempts; see {@link DEFAULT_RETRY_POLICY}.
 */
export async function runPluginLoader(
    manager: PluginManager,
    isCancelled?: () => boolean,
    retry: RetryPolicy = DEFAULT_RETRY_POLICY,
): Promise<PluginIndexState> {
    const result = await fetchWithRetry(retry, isCancelled);
    if (isCancelled?.()) return { status: "pending" };

    if (result.status === "failed") {
        logger.error(`plugin index unavailable (${result.reason}): ${result.detail}`);
        const state = { status: "failed", reason: result.reason, detail: result.detail } as const;
        publish(state);
        return state;
    }

    // A 404 is the install that serves no plugins, but in a container it can also mean the
    // start-up step that writes the index did not run, so it is logged rather than silent.
    if (result.status === "absent")
        logger.warn(`no plugin index at ${PLUGIN_INDEX_URL} (404); no runtime plugins load`);

    const entries = result.status === "absent" ? [] : result.document.plugins;
    const warnings = result.status === "absent" ? [] : (result.document.warnings ?? []);
    for (const warning of warnings) logger.warn(`plugin index: ${warning}`);
    const loadable = entries.filter((entry) => !entry.refused);
    const eligible = new Set(loadable.map(({ id }) => id));

    // Unload only what the index no longer lists. Everything else is left running.
    for (const record of manager.list()) {
        if (!eligible.has(record.manifest.id)) manager.unload(record.manifest.id);
    }

    // Anything already running is left as-is, degraded included; reloading it would need-
    // lessly tear down and rebuild its contributions, and clear Degraded with nothing fixed.
    const active = new Set(
        manager
            .list()
            .filter((record) => isRunning(record.status))
            .map((record) => record.manifest.id),
    );

    // Import every new entry at once (each is one or more requests), then load in the index's
    // order, so the order never depends on which request finished first.
    const toLoad = loadable.filter(({ id }) => eligible.has(id) && !active.has(id));
    const imported = await Promise.all(
        toLoad.map(({ id, entryUrl }) => importPlugin(id, entryUrl!)),
    );
    if (isCancelled?.()) return { status: "pending" };

    const refused: RefusedPlugin[] = entries
        .filter((entry) => entry.refused)
        .map(({ id, version, reason }) => ({ id, version, reason: reason ?? "refused" }));
    for (const [at, entry] of toLoad.entries()) {
        const plugin = imported[at]!;
        if (typeof plugin === "string") {
            logger.error(`plugin "${entry.id}" ${plugin}`);
            refused.push({ id: entry.id, version: entry.version, reason: plugin });
            continue;
        }
        manager.load(plugin);
    }

    refusedPluginRegistry.replace(refused);
    pluginOrderRegistry.replace(loadable.map(({ id }) => id));
    const state =
        result.status === "absent"
            ? ({ status: "absent" } as const)
            : ({ status: "loaded", pluginCount: loadable.length, warnings } as const);
    publish(state);
    return state;
}
