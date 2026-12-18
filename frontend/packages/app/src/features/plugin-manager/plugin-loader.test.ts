// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Logger from "js-logger";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    createSinkRegistrar,
    PluginManager,
    type PluginRegistrar,
} from "@opencop/contributions/host";
import type { PluginModule } from "@opencop/contributions/plugin";
import {
    DEFAULT_RETRY_POLICY,
    PLUGIN_IMPORT_TIMEOUT_MS,
    PLUGIN_INDEX_FETCH_TIMEOUT_MS,
    importRefusal,
    loadPluginIndex,
    runPluginLoader,
    validateDocument,
} from "./plugin-loader";
import {
    getPluginOrder,
    pluginIndexStateRegistry,
    pluginOrderRegistry,
    refusedPluginRegistry,
} from "./plugin-records";
import { noop } from "lodash";

/**
 * The loader imports each entry by its URL, as the browser does. Here an entry URL under
 * `/plugins/test/` imports the fixture module of that name, so the test drives a real import
 * without pulling in real plugin bundles; `never.js` is an import that never settles.
 */
vi.mock("./import-plugin-entry", async () => {
    const { noop: never } = await import("lodash");
    return {
        importPluginEntry: (entryUrl: string) =>
            entryUrl === "/plugins/test/never.js"
                ? new Promise(never)
                : import(
                      /* @vite-ignore */ new URL(
                          `./fixtures/${entryUrl.replace("/plugins/test/", "")}`,
                          import.meta.url,
                      ).pathname
                  ),
    };
});

const fixture = (file: string) => `/plugins/test/${file}`;
const ENTRY_URLS: Record<string, string> = {
    "acme.first-plugin": fixture("acme-first.plugin.ts"),
    "acme.second-plugin": fixture("acme-second.plugin.ts"),
    "acme.broken-plugin": fixture("acme-broken.plugin.ts"),
};

// Mapper registrations land in an app-owned registry, so the loader test counts
// them through this sink.
let registeredMappers = 0;

const services: PluginRegistrar = createSinkRegistrar({
    reservedOwnerIds: [],
    // Every key resolves: these tests drive the loader, not the host's translations.
    translationExists: () => true,
    namespaceHolder: () => undefined,
    legacyTypeOwner: () => undefined,
    claimLegacyType: () => noop,
    sinks: {
        registerTool: () => noop,
        registerToolbarItem: () => noop,
        registerTranslations: () => noop,
        registerDetailsHeader: () => noop,
        registerFilterField: () => noop,
        registerPipeline: () => noop,
        registerDataSourceSection: () => noop,
        registerElementType: () => () => undefined,
        registerElementMapper: () => {
            registeredMappers += 1;
            return () => {
                registeredMappers -= 1;
            };
        },
    },
});

/** Serve `doc` as the plugin index, giving each fixture id its fixture's entry URL. */
function stubIndex(doc: unknown) {
    const withUrls =
        doc && typeof doc === "object" && Array.isArray((doc as { plugins?: unknown }).plugins)
            ? {
                  ...doc,
                  plugins: (doc as { plugins: unknown[] }).plugins.map((entry) =>
                      entry && typeof entry === "object" && "id" in entry
                          ? { entryUrl: ENTRY_URLS[String(entry.id)], ...entry }
                          : entry,
                  ),
              }
            : doc;
    vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({ ok: true, status: 200, json: async () => withUrls }) as Response),
    );
}

/** A response with the given status and no usable body. */
function stubStatus(status: number, statusText = "") {
    vi.stubGlobal(
        "fetch",
        vi.fn(
            async () =>
                ({
                    ok: status >= 200 && status < 300,
                    status,
                    statusText,
                    json: async () => {
                        throw new Error("no body");
                    },
                }) as unknown as Response,
        ),
    );
}

/** A 200 whose body is not JSON. */
function stubMalformedJson() {
    vi.stubGlobal(
        "fetch",
        vi.fn(
            async () =>
                ({
                    ok: true,
                    status: 200,
                    json: async () => {
                        throw new SyntaxError("Unexpected token < in JSON");
                    },
                }) as unknown as Response,
        ),
    );
}

function stubNetworkError() {
    vi.stubGlobal(
        "fetch",
        vi.fn(async () => {
            throw new TypeError("Failed to fetch");
        }),
    );
}

let manager: PluginManager;

beforeEach(() => {
    registeredMappers = 0;
    pluginIndexStateRegistry.replace([]);
    refusedPluginRegistry.replace([]);
    pluginOrderRegistry.replace([]);
    manager = new PluginManager(services);
});

afterEach(() => {
    for (const record of manager.list()) manager.unload(record.manifest.id);
    vi.unstubAllGlobals();
    expect(registeredMappers).toBe(0);
});

const loadedIds = () =>
    manager
        .list()
        .map((r) => r.manifest.id)
        .sort();

describe("runPluginLoader reconciliation", () => {
    const both = { plugins: [{ id: "acme.first-plugin" }, { id: "acme.second-plugin" }] };

    it("loads every entry the producer did not refuse", async () => {
        stubIndex(both);
        await runPluginLoader(manager);
        expect(loadedIds()).toEqual(["acme.first-plugin", "acme.second-plugin"]);
    });

    it("unloads a plugin the index no longer lists, keeping the other one loaded", async () => {
        stubIndex(both);
        await runPluginLoader(manager);
        expect(loadedIds()).toEqual(["acme.first-plugin", "acme.second-plugin"]);

        stubIndex({ plugins: [{ id: "acme.second-plugin" }] });
        await runPluginLoader(manager);
        expect(loadedIds()).toEqual(["acme.second-plugin"]);
    });

    it("does not reload an already-active plugin", async () => {
        stubIndex(both);
        await runPluginLoader(manager);

        // A re-run must leave active plugins as they are; reload() would tear them down.
        const loadSpy = vi.spyOn(manager, "load");
        await runPluginLoader(manager);
        expect(loadSpy).not.toHaveBeenCalled();
        expect(loadedIds()).toEqual(["acme.first-plugin", "acme.second-plugin"]);
        loadSpy.mockRestore();
    });
});

describe("runPluginLoader with a plugin that fails", () => {
    // What waits for the plugins (the map and the live sources) must not be held by one broken
    // plugin.
    it("still settles as loaded, with the other plugins active and the broken one failed", async () => {
        stubIndex({ plugins: [{ id: "acme.broken-plugin" }, { id: "acme.second-plugin" }] });

        const state = await runPluginLoader(manager);

        expect(state.status).toBe("loaded");
        expect(
            manager
                .list()
                .map(({ manifest, status }) => [manifest.id, status])
                .sort(),
        ).toEqual([
            ["acme.broken-plugin", "failed"],
            ["acme.second-plugin", "active"],
        ]);
    });
});

describe("runPluginLoader refusals and order", () => {
    it("publishes the producer's refusals and loads the rest", async () => {
        stubIndex({
            plugins: [
                { id: "acme.second-plugin" },
                { id: "acme.old-plugin", refused: true, reason: "built for OpenCOP 0.6" },
            ],
        });
        await runPluginLoader(manager);
        expect(loadedIds()).toEqual(["acme.second-plugin"]);
        expect(refusedPluginRegistry.getAll()).toEqual([
            { id: "acme.old-plugin", reason: "built for OpenCOP 0.6" },
        ]);
    });

    it("refuses an entry whose module is not a plugin, or not the plugin its id names", async () => {
        stubIndex({
            plugins: [
                { id: "acme.second-plugin" },
                { id: "acme.not-a-plugin", entryUrl: fixture("not-a-plugin.ts") },
                { id: "acme.renamed-plugin", entryUrl: ENTRY_URLS["acme.first-plugin"] },
            ],
        });
        await runPluginLoader(manager);
        expect(loadedIds()).toEqual(["acme.second-plugin"]);
        expect(refusedPluginRegistry.getAll().map(({ id, reason }) => [id, reason])).toEqual([
            [
                "acme.not-a-plugin",
                "its entry module does not export a plugin as its default export",
            ],
            [
                "acme.renamed-plugin",
                "its manifest id is acme.first-plugin, but its package.json declares acme.renamed-plugin",
            ],
        ]);
    });

    it("refuses an entry that will not import, without stopping the others", async () => {
        stubIndex({
            plugins: [
                { id: "acme.missing-plugin", entryUrl: fixture("does-not-exist.ts") },
                { id: "acme.second-plugin" },
            ],
        });
        await runPluginLoader(manager);
        expect(loadedIds()).toEqual(["acme.second-plugin"]);
        expect(refusedPluginRegistry.getAll().map(({ id }) => id)).toEqual(["acme.missing-plugin"]);
    });

    it("refuses only the plugin whose import never settles, once the timeout passes", async () => {
        vi.useFakeTimers();
        try {
            stubIndex({
                plugins: [
                    { id: "acme.slow-plugin", entryUrl: fixture("never.js") },
                    { id: "acme.second-plugin" },
                ],
            });
            const run = runPluginLoader(manager);
            await vi.advanceTimersByTimeAsync(PLUGIN_IMPORT_TIMEOUT_MS - 1);
            expect(loadedIds()).toEqual([]);

            await vi.advanceTimersByTimeAsync(1);
            expect(await run).toMatchObject({ status: "loaded", pluginCount: 2 });
            expect(loadedIds()).toEqual(["acme.second-plugin"]);
            expect(refusedPluginRegistry.getAll()).toEqual([
                { id: "acme.slow-plugin", reason: "did not finish importing within 60 seconds" },
            ]);
        } finally {
            vi.useRealTimers();
        }
    });

    it("names the module a plugin imports that the import map does not provide", () => {
        expect(
            importRefusal(
                new TypeError(
                    'Failed to resolve module specifier "date-fns". Relative references must start with either "/", "./", or "../".',
                ),
            ),
        ).toBe(
            "imports date-fns, which this OpenCOP release does not provide; the plugin must bundle it",
        );
    });

    it("installs the plugins in the index's order, not by id", async () => {
        // Reverse id order, so loading by id or by import completion would fail this.
        stubIndex({ plugins: [{ id: "acme.second-plugin" }, { id: "acme.first-plugin" }] });
        const load = vi.spyOn(manager, "load");
        await runPluginLoader(manager);
        expect(load.mock.calls.map(([plugin]) => (plugin as PluginModule).manifest.id)).toEqual([
            "acme.second-plugin",
            "acme.first-plugin",
        ]);
        expect(getPluginOrder()).toEqual(["acme.second-plugin", "acme.first-plugin"]);
        load.mockRestore();
    });

    it("publishes the loadable plugins in the index's order, and the producer's warnings", async () => {
        stubIndex({
            plugins: [
                { id: "acme.first-plugin" },
                { id: "acme.second-plugin" },
                { id: "acme.old-plugin", refused: true, reason: "refused" },
            ],
            warnings: ["plugin order names acme.gone, which no loadable plugin has; ignored"],
        });
        const state = await runPluginLoader(manager);
        expect(getPluginOrder()).toEqual(["acme.first-plugin", "acme.second-plugin"]);
        expect(state).toEqual({
            status: "loaded",
            pluginCount: 2,
            warnings: ["plugin order names acme.gone, which no loadable plugin has; ignored"],
        });
    });

    it("does not reload a degraded plugin, which stays degraded", async () => {
        stubIndex({ plugins: [{ id: "acme.first-plugin" }] });
        const degraded = new PluginManager({
            ...services,
            trips: {
                tripped: () => [
                    {
                        owner: { ownerKind: "plugin", ownerId: "acme.first-plugin" },
                        contribution: "element-mapper/acme.first-plugin:thing",
                        phase: "map",
                    },
                ],
                subscribe: () => noop,
            },
        });
        await runPluginLoader(degraded, () => false);
        expect(degraded.list()[0]?.status).toBe("active-degraded");

        const loadSpy = vi.spyOn(degraded, "load");
        await runPluginLoader(degraded, () => false);

        expect(loadSpy).not.toHaveBeenCalled();
        expect(degraded.list()[0]?.status).toBe("active-degraded");
        degraded.unload("acme.first-plugin");
    });
});

describe("plugin index acquisition — absence vs failure", () => {
    // Same attempt count as production, no real sleeping — the pacing is a
    // policy, not a hidden constant, so a test can set it without fake timers.
    const FAST = { ...DEFAULT_RETRY_POLICY, baseDelayMs: 0 };
    const run = () => runPluginLoader(manager, undefined, FAST);

    it("treats a 404 as the documented 'no plugins' case, and logs it", async () => {
        const warn = vi.spyOn(Logger.get("plugin-host"), "warn");
        stubStatus(404, "Not Found");
        const state = await run();
        expect(state).toEqual({ status: "absent" });
        expect(loadedIds()).toEqual([]);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining("no plugin index"));
        warn.mockRestore();
    });

    it.each([
        ["a network error", stubNetworkError, "network"],
        ["a 500", () => stubStatus(500, "Internal Server Error"), "http"],
        ["a 403", () => stubStatus(403, "Forbidden"), "http"],
        ["malformed JSON", stubMalformedJson, "schema"],
    ])("reports %s as a failure, not as absence", async (_label, stub, reason) => {
        stub();
        const state = await run();
        expect(state).toMatchObject({ status: "failed", reason });
        // The admin surface must be able to tell this apart from an empty install.
        expect(pluginIndexStateRegistry.getAll()[0]).toMatchObject({ status: "failed", reason });
    });

    it.each([
        ["`plugins` missing", {}],
        ["`plugins` not an array", { plugins: { "acme.second-plugin": true } }],
        ["a null document", null],
        ["a document that is a list", [{ id: "acme.second-plugin" }]],
    ])("rejects %s as a schema failure rather than throwing", async (_label, doc) => {
        stubIndex(doc);
        // The pre-fix loader cast the parsed JSON and iterated it, so a non-array
        // `plugins` threw out of an unawaited promise instead of being reported.
        const state = await run();
        expect(state).toMatchObject({ status: "failed", reason: "schema" });
        expect(loadedIds()).toEqual([]);
    });

    it("rejects an index version this app does not read, naming it", async () => {
        stubIndex({ version: 2, plugins: [{ id: "acme.second-plugin" }] });
        expect(await run()).toEqual({
            status: "failed",
            reason: "schema",
            detail: "index version 2 is not one this app reads",
        });
        expect(loadedIds()).toEqual([]);
    });

    it("refuses each bad entry on its own and loads the rest", async () => {
        stubIndex({
            version: 1,
            plugins: [
                { entryUrl: fixture("acme-first.plugin.ts") },
                "acme.first-plugin",
                { id: "acme.no-entry-plugin", version: "1.2.0" },
                { id: "acme.old-plugin", refused: true, reason: 1 },
                { id: "acme.elsewhere-plugin", entryUrl: "/assets/plugin.js" },
                {
                    id: "acme.other-origin-plugin",
                    entryUrl: "https://elsewhere.example/plugins/x.js",
                },
                {
                    id: "acme.climbing-plugin",
                    entryUrl: "/plugins/external/good/../../bundled/textbox/index.js",
                },
                {
                    id: "acme.encoded-plugin",
                    entryUrl: "/plugins/external/%2E%2E/textbox/index.js",
                },
                { id: "acme.second-plugin" },
            ],
        });
        const state = await run();
        expect(state).toMatchObject({ status: "loaded", pluginCount: 1 });
        expect(loadedIds()).toEqual(["acme.second-plugin"]);
        const invalid = "its plugin index entry is not valid:";
        expect(refusedPluginRegistry.getAll()).toEqual([
            { id: "plugins[0]", reason: `${invalid} it has no id` },
            { id: "plugins[1]", reason: `${invalid} it is not an object` },
            {
                id: "acme.no-entry-plugin",
                version: "1.2.0",
                reason: `${invalid} it has no entry URL`,
            },
            { id: "acme.old-plugin", reason: `${invalid} \`reason\` is not text` },
            {
                id: "acme.elsewhere-plugin",
                reason: `${invalid} its entry URL /assets/plugin.js is not under /plugins/`,
            },
            {
                id: "acme.other-origin-plugin",
                reason: `${invalid} its entry URL https://elsewhere.example/plugins/x.js is not under /plugins/`,
            },
            {
                id: "acme.climbing-plugin",
                reason: `${invalid} its entry URL /plugins/external/good/../../bundled/textbox/index.js is not under /plugins/`,
            },
            {
                id: "acme.encoded-plugin",
                reason: `${invalid} its entry URL /plugins/external/%2E%2E/textbox/index.js is not under /plugins/`,
            },
        ]);
    });

    it("drops malformed warnings with a warning of its own, rather than failing the index", async () => {
        stubIndex({ plugins: [{ id: "acme.second-plugin" }], warnings: ["checked", 7] });
        expect(await run()).toEqual({
            status: "loaded",
            pluginCount: 1,
            warnings: [
                "checked",
                "the plugin index holds a warning that is not text; it is not shown",
            ],
        });
    });

    it("leaves already-loaded plugins running when a later fetch fails", async () => {
        stubIndex({ plugins: [{ id: "acme.second-plugin" }] });
        await run();
        expect(loadedIds()).toEqual(["acme.second-plugin"]);

        // Reconciling against a document we could not read would unload everything.
        stubNetworkError();
        await run();
        expect(loadedIds()).toEqual(["acme.second-plugin"]);
    });

    it("recovers on retry after a transient failure", async () => {
        stubNetworkError();
        expect(await run()).toMatchObject({ status: "failed" });
        expect(loadedIds()).toEqual([]);

        stubIndex({ plugins: [{ id: "acme.second-plugin" }] });
        expect(await run()).toMatchObject({ status: "loaded" });
        expect(loadedIds()).toEqual(["acme.second-plugin"]);
    });

    it("retries a transient failure before giving up, but not a schema failure", async () => {
        stubNetworkError();
        await run();
        // 3 attempts for something that might succeed on the next one.
        expect(vi.mocked(fetch)).toHaveBeenCalledTimes(FAST.maxAttempts);

        vi.unstubAllGlobals();
        stubMalformedJson();
        await run();
        // Re-fetching a malformed file yields the same malformed file.
        expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
    });
});

/** One case of the plugin index producers' shared vectors; only its expected index is read here. */
interface IndexVector {
    readonly name: string;
    readonly expected: { readonly index: unknown };
}

describe("validateDocument against the producers' vectors", () => {
    // The vectors are the cases every plugin index producer is held to. Read when the test runs,
    // so a vector added there is checked here too: whatever a producer may write, the loader
    // must read unchanged, with no entry it would refuse.
    // Vitest runs with the cwd at the package root, and `import.meta.url` is not a file URL here.
    const vectors = JSON.parse(
        readFileSync(resolve("scripts/plugin-build/plugin-index.vectors.json"), "utf8"),
    ) as readonly IndexVector[];

    it.each(vectors.map((vector) => [vector.name, vector.expected.index] as const))(
        "reads the index of %s as written",
        (_name, index) => {
            expect(validateDocument(index)).toEqual(index);
        },
    );
});

describe("loadPluginIndex", () => {
    it("distinguishes all four outcomes", async () => {
        stubIndex({ plugins: [] });
        expect(await loadPluginIndex()).toEqual({ status: "loaded", document: { plugins: [] } });

        stubStatus(404);
        expect(await loadPluginIndex()).toEqual({ status: "absent" });

        stubStatus(503, "Service Unavailable");
        expect(await loadPluginIndex()).toMatchObject({ status: "failed", reason: "http" });

        stubNetworkError();
        expect(await loadPluginIndex()).toMatchObject({ status: "failed", reason: "network" });
    });

    it("fails a fetch that never answers as a network failure once its time limit passes", async () => {
        const limit = new AbortController();
        const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(limit.signal);
        vi.stubGlobal(
            "fetch",
            vi.fn(
                (_url: string, init?: RequestInit) =>
                    new Promise<Response>((_resolve, reject) => {
                        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
                    }),
            ),
        );

        const result = loadPluginIndex();
        expect(timeout).toHaveBeenCalledWith(PLUGIN_INDEX_FETCH_TIMEOUT_MS);
        limit.abort(new DOMException("The operation timed out.", "TimeoutError"));

        expect(await result).toMatchObject({ status: "failed", reason: "network" });
        timeout.mockRestore();
    });
});
