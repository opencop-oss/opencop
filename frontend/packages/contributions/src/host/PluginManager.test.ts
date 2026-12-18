// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { definePlugin, type PluginInstallContext, type PluginModule } from "../plugin/index.ts";
import type { ContributedFilterField } from "../filter-field.ts";
import type { ElementMapper } from "@opencop/contributions";
import {
    createSequentialGrammar,
    ELEMENT_STORE_ID,
    type DrawKit,
    type ToolDescriptor,
} from "@opencop/tools";
import { PluginManager, type PluginRegistrar } from "./PluginManager.ts";
import { createSinkRegistrar } from "./sink-registrar.ts";
import { noop } from "lodash";

// Stands in for the app-owned tool registry: tools are injected via the host
// `registerTool` service, so the test observes injection through this sink and
// rollback through the disposers.
let injectedTools: Array<{ pluginId: string; toolId: string }> = [];
let injectedNamespaces: string[] = [];
// Element mappers are injected the same way — the app owns their registry too —
// so the test observes them through a sink of the same shape the app records.
let injectedMappers: Array<{ pluginId: string; mapper: ElementMapper }> = [];
// Filter fields too: the app's filter-field registry refuses an id another owner holds.
let injectedFilterFields: Array<{ pluginId: string; fieldId: string }> = [];
let takenFilterFieldIds: string[] = [];
let injectedDetailsHeaders: Array<{ pluginId: string; contribution: unknown }> = [];
// Legacy type claims, as the host holds them: a name to the plugin that claimed it.
let legacyClaims = new Map<string, string>();
/** A mapper type whose disposer removes its entry and then throws. */
const THROWS_ON_UNREGISTER = "throws-on-unregister";

/** An owner id the app's native plugins hold, so no plugin may load under it. */
const NATIVE_OWNER_ID = "opencop.native-fixture";

const registrar: PluginRegistrar = createSinkRegistrar({
    reservedOwnerIds: [NATIVE_OWNER_ID],
    // Every key resolves: these tests drive the manager, not the host's translations.
    translationExists: () => true,
    namespaceHolder: () => undefined,
    legacyTypeOwner: (type) => legacyClaims.get(type),
    claimLegacyType: (type, pluginId) => {
        legacyClaims.set(type, pluginId);
        return () => legacyClaims.delete(type);
    },
    sinks: {
        registerTool: (pluginId, tool) => {
            const entry = { pluginId, toolId: tool.id };
            injectedTools.push(entry);
            return () => {
                injectedTools = injectedTools.filter((e) => e !== entry);
            };
        },
        registerToolbarItem: () => noop,
        registerPipeline: () => noop,
        registerFilterField: (pluginId, field) => {
            if (takenFilterFieldIds.includes(field.id)) throw new Error("filter field id taken");
            const entry = { pluginId, fieldId: field.id };
            injectedFilterFields.push(entry);
            return () => {
                injectedFilterFields = injectedFilterFields.filter((e) => e !== entry);
            };
        },
        registerDataSourceSection: () => noop,
        registerTranslations: (_pluginId, { namespace, resources }) => {
            const entries = Object.keys(resources).map((language) => `${language}/${namespace}`);
            injectedNamespaces.push(...entries);
            return () => {
                injectedNamespaces = injectedNamespaces.filter((e) => !entries.includes(e));
            };
        },
        registerElementType: () => () => undefined,
        registerElementMapper: (pluginId, mapper) => {
            const entry = { pluginId, mapper };
            injectedMappers.push(entry);
            return () => {
                injectedMappers = injectedMappers.filter((e) => e !== entry);
                if (mapper.type === THROWS_ON_UNREGISTER) throw new Error("unregister threw");
            };
        },
        registerDetailsHeader: (pluginId, contribution) => {
            const entry = { pluginId, contribution };
            injectedDetailsHeaders.push(entry);
            return () => {
                injectedDetailsHeaders = injectedDetailsHeaders.filter((e) => e !== entry);
            };
        },
    },
});

/**
 * The helpers below take any string, and assert the protocol's scoped-id type, because
 * these tests drive the host's *runtime* check: a plugin built without the protocol's
 * types, or one that casts, reaches it with an id the compile-time check would
 * have refused.
 */
const filterField = (id = "sector", overrides: Partial<ContributedFilterField> = {}) =>
    ({
        id,
        labelKey: "acme.test-plugin:sector",
        path: "properties.opencop.element.symbol",
        ...overrides,
    }) as ContributedFilterField;

const mapper = (type = "test-type") => ({ type, map: () => [] });

const tool = (id = "test-tool"): ToolDescriptor => ({
    id,
    produces: { store: ELEMENT_STORE_ID, type: "line" },
    draw: { grammar: createSequentialGrammar({ min: 2, create: () => ({}) as never }) },
});

/** A plugin whose `install` contributes one mapper, unless overridden. */
function makePlugin(overrides: Partial<PluginModule> = {}): PluginModule {
    return definePlugin({
        manifest: {
            id: "acme.test-plugin",
            name: "Test Plugin",
            version: "1.0.0",
        },
        install: (ctx) => ctx.registerElementMapper(mapper()),
        ...overrides,
    });
}

let manager: PluginManager;

beforeEach(() => {
    injectedTools = [];
    injectedNamespaces = [];
    injectedMappers = [];
    injectedFilterFields = [];
    takenFilterFieldIds = [];
    injectedDetailsHeaders = [];
    legacyClaims = new Map();
    manager = new PluginManager(registrar);
});

afterEach(() => {
    for (const record of manager.list()) manager.unload(record.manifest.id);
    // Guard against a leaked registration bleeding into the next test.
    expect(injectedTools).toHaveLength(0);
    expect(injectedNamespaces).toHaveLength(0);
    expect(injectedMappers).toHaveLength(0);
    expect(injectedDetailsHeaders).toHaveLength(0);
    expect([...legacyClaims]).toEqual([]);
});

describe("PluginManager", () => {
    it("installs a well-formed plugin, marks it active, and registers its contribution", () => {
        const record = manager.load(makePlugin());

        expect(record.status).toBe("active");
        expect(injectedMappers).toHaveLength(1);
        expect(injectedMappers[0]).toMatchObject({
            pluginId: "acme.test-plugin",
            mapper: { type: "test-type" },
        });
    });

    it("calls install exactly once, with the register methods", () => {
        const install = vi.fn();
        manager.load(makePlugin({ install }));

        expect(install).toHaveBeenCalledOnce();
        const ctx = install.mock.calls[0][0];
        expect(typeof ctx.registerTool).toBe("function");
        expect(typeof ctx.registerElementMapper).toBe("function");
    });

    it("fails an invalid module without registering anything", () => {
        const record = manager.load({ nonsense: true });

        expect(record.status).toBe("failed");
        expect(injectedMappers).toHaveLength(0);
    });

    it("fails a module with no install function", () => {
        const record = manager.load({
            manifest: { id: "acme.x", name: "X", version: "1.0.0" },
        });

        expect(record.status).toBe("failed");
    });

    it("stops at a manifest whose identity is wrong, without ever calling install", () => {
        const install = vi.fn();
        const record = manager.load(
            makePlugin({
                manifest: {
                    id: "Acme:Bad",
                    name: "Bad",
                    version: "1.0.0",
                },
                install,
            }),
        );

        expect(record.status).toBe("failed");
        expect(install).not.toHaveBeenCalled();
        expect(injectedMappers).toHaveLength(0);
    });

    it("goes on past any other manifest problem, reporting every problem and still refusing", () => {
        const install = vi.fn((ctx: PluginInstallContext) =>
            ctx.registerElementMapper({ type: "", map: () => [] }),
        );
        const record = manager.load(
            makePlugin({
                manifest: {
                    id: "acme.bad",
                    name: "",
                    version: "1.0.0",
                },
                install,
            }),
        );

        expect(record.status).toBe("failed");
        expect(install).toHaveBeenCalledOnce();
        expect(record.problems.map((problem) => problem.rule)).toEqual([
            "manifest.name-missing",
            "elementMappers.type-missing",
        ]);
        expect(injectedMappers).toHaveLength(0);
    });

    it.each([
        ["no namespace", "heatmap"],
        ["a colon", "acme:heatmap"],
        ["upper case", "Acme.Heatmap"],
        ["an empty segment", "acme..heatmap"],
    ])("refuses a manifest id with %s, without calling install", (_case, id) => {
        const install = vi.fn();
        const record = manager.load(
            makePlugin({
                manifest: { id, name: "Bad id", version: "1.0.0" },
                install,
            }),
        );

        expect(record.status).toBe("failed");
        expect(record.error).toBe(
            `manifest.id "${id}" must be "<namespace>.<name>": lower case, at least one ".", no ":"`,
        );
        expect(install).not.toHaveBeenCalled();
    });

    it("refuses a plugin that takes a native plugin's owner id", () => {
        const install = vi.fn();
        const record = manager.load(
            makePlugin({
                manifest: {
                    id: NATIVE_OWNER_ID,
                    name: "Impostor",
                    version: "1.0.0",
                },
                install,
            }),
        );

        expect(record.status).toBe("failed");
        expect(record.error).toBe(
            `manifest.id "${NATIVE_OWNER_ID}" is reserved by a native plugin`,
        );
        expect(install).not.toHaveBeenCalled();
    });

    it("accepts a namespaced id with hyphens and more than one dot", () => {
        const record = manager.load(
            makePlugin({
                manifest: {
                    id: "acme.geo.heat-map",
                    name: "Heat map",
                    version: "1.0.0",
                },
            }),
        );

        expect(record.status).toBe("active");
    });

    // The point of recording `install` instead of applying it: an imperative
    // register API stays all-or-nothing.
    it("registers NOTHING when install throws part-way through", () => {
        const record = manager.load(
            makePlugin({
                manifest: {
                    id: "acme.boom",
                    name: "Boom",
                    version: "1.0.0",
                },
                install: (ctx) => {
                    ctx.registerElementMapper(mapper("half-registered"));
                    ctx.registerTool(tool("half-tool"));
                    throw new Error("kaboom");
                },
            }),
        );

        expect(record.status).toBe("failed");
        // The mapper/tool it managed to register before throwing never took effect.
        expect(injectedMappers).toHaveLength(0);
        expect(injectedTools).toHaveLength(0);
    });

    it("isolates a throwing install and does not affect other plugins", () => {
        const good = manager.load(makePlugin());
        expect(good.status).toBe("active");

        const boom = manager.load(
            makePlugin({
                manifest: {
                    id: "acme.boom",
                    name: "Boom",
                    version: "1.0.0",
                },
                install: () => {
                    throw new Error("kaboom");
                },
            }),
        );

        expect(boom.status).toBe("failed");
        expect(injectedMappers).toHaveLength(1);
        expect(injectedMappers[0].pluginId).toBe("acme.test-plugin");
    });

    it("unloads a plugin: uninstalls it and unregisters its contributions", () => {
        const uninstall = vi.fn();
        manager.load(makePlugin({ uninstall }));
        expect(injectedMappers).toHaveLength(1);

        manager.unload("acme.test-plugin");

        expect(uninstall).toHaveBeenCalledOnce();
        expect(injectedMappers).toHaveLength(0);
        expect(manager.list()).toHaveLength(0);
    });

    it("reloads the same plugin id idempotently without duplicating its contributions", () => {
        manager.load(makePlugin());
        const record = manager.load(makePlugin());

        expect(record.status).toBe("active");
        // Second load replaces the first — one mapper + one record, not two.
        expect(injectedMappers).toHaveLength(1);
        expect(manager.list()).toHaveLength(1);
    });

    it("keeps the working instance when a reload fails validation", () => {
        expect(manager.load(makePlugin()).status).toBe("active");

        const record = manager.load(
            makePlugin({
                install: (ctx) => ctx.registerElementMapper({ ...mapper(), type: "" }),
            }),
        );

        expect(record.status).toBe("failed");
        // The previously-installed good instance is untouched — a bad reload
        // can't take down what already works.
        expect(injectedMappers).toHaveLength(1);
    });

    it("fails a plugin whose manifest is null without throwing, and keeps loading others", () => {
        const record = manager.load({ manifest: null, install: noop });

        expect(record.status).toBe("failed");
        expect(injectedMappers).toHaveLength(0);
        // A malformed module must not abort a subsequent load.
        expect(manager.load(makePlugin()).status).toBe("active");
    });

    it("injects a tool contribution via the host registerTool service", () => {
        const record = manager.load(makePlugin({ install: (ctx) => ctx.registerTool(tool()) }));

        expect(record.status).toBe("active");
        // Tools live in the app-owned registry, reached through the injected service.
        expect(injectedTools).toEqual([{ pluginId: "acme.test-plugin", toolId: "test-tool" }]);
    });

    it("fails a tool missing its draw kit and injects nothing (atomic)", () => {
        const record = manager.load(
            makePlugin({
                install: (ctx) => {
                    ctx.registerElementMapper(mapper("r"));
                    // Missing draw — the whole load must fail, mapper included.
                    ctx.registerTool({ id: "t" } as never);
                },
            }),
        );

        expect(record.status).toBe("failed");
        expect(injectedTools).toHaveLength(0);
        expect(injectedMappers).toHaveLength(0);
    });

    it("unloads a plugin and disposes its injected tool", () => {
        manager.load(makePlugin({ install: (ctx) => ctx.registerTool(tool()) }));
        expect(injectedTools).toHaveLength(1);

        manager.unload("acme.test-plugin");

        expect(injectedTools).toHaveLength(0);
    });

    it("registers a mapper contribution into the registry", () => {
        const map = vi.fn(() => []);
        const record = manager.load(
            makePlugin({
                install: (ctx) => ctx.registerElementMapper({ type: "symbol", map }),
            }),
        );

        expect(record.status).toBe("active");
        expect(injectedMappers).toHaveLength(1);
        expect(injectedMappers[0]).toMatchObject({
            pluginId: "acme.test-plugin",
            mapper: { type: "symbol" },
        });
    });

    it("fails a mapper missing map and registers nothing (atomic)", () => {
        const record = manager.load(
            makePlugin({
                install: (ctx) => {
                    ctx.registerTool(tool("t"));
                    // Missing map — the whole load must fail, tool included.
                    ctx.registerElementMapper({ type: "symbol" } as never);
                },
            }),
        );

        expect(record.status).toBe("failed");
        expect(injectedMappers).toHaveLength(0);
        expect(injectedTools).toHaveLength(0);
        expect(record.error).toBe('elementMappers: elementMapper "symbol" map missing');
    });

    it("fails a mapper with a malformed text setting and registers nothing", () => {
        const record = manager.load(
            makePlugin({
                install: (ctx) =>
                    ctx.registerElementMapper({ ...mapper("x"), textSetting: { labelKey: "" } }),
            }),
        );

        expect(record.status).toBe("failed");
        expect(record.error).toBe('elementMappers: elementMapper "x" textSetting.labelKey missing');
        expect(injectedMappers).toHaveLength(0);
    });

    it("unloads a plugin and unregisters its mapper", () => {
        manager.load(
            makePlugin({
                install: (ctx) => ctx.registerElementMapper(mapper("symbol")),
            }),
        );
        expect(injectedMappers).toHaveLength(1);

        manager.unload("acme.test-plugin");

        expect(injectedMappers).toHaveLength(0);
    });

    it("registers a filter field and removes it on unload", () => {
        const record = manager.load(
            makePlugin({ install: (ctx) => ctx.registerFilterField(filterField()) }),
        );

        expect(record.status).toBe("active");
        expect(injectedFilterFields).toEqual([{ pluginId: "acme.test-plugin", fieldId: "sector" }]);

        manager.unload("acme.test-plugin");

        expect(injectedFilterFields).toHaveLength(0);
    });

    it.each([
        ["no id", filterField(""), "filterField.id missing"],
        [
            "a full id in its own namespace",
            filterField("acme.test-plugin:sector"),
            'filterField "acme.test-plugin:sector" id contains ":"; write the short id, the host adds the owner',
        ],
        [
            "an id in another plugin's namespace",
            filterField("other:sector"),
            'filterField "other:sector" id contains ":"; write the short id, the host adds the owner',
        ],
        [
            "no label key",
            filterField(undefined, { labelKey: "" }),
            'filterField "sector" labelKey missing',
        ],
        ["no path", filterField(undefined, { path: "" }), 'filterField "sector" path missing'],
    ])("fails a filter field with %s and registers nothing (atomic)", (_, field, error) => {
        const record = manager.load(
            makePlugin({
                install: (ctx) => {
                    ctx.registerElementMapper(mapper("r"));
                    ctx.registerFilterField(field);
                },
            }),
        );

        expect(record.status).toBe("failed");
        expect(record.error).toBe(`filterFields: ${error}`);
        expect(injectedFilterFields).toHaveLength(0);
        expect(injectedMappers).toHaveLength(0);
    });

    it("fails a plugin that registers one filter field id twice", () => {
        const record = manager.load(
            makePlugin({
                install: (ctx) => {
                    ctx.registerFilterField(filterField());
                    ctx.registerFilterField(filterField());
                },
            }),
        );

        expect(record.error).toBe('filterFields: filterField "sector" registered twice');
        expect(injectedFilterFields).toHaveLength(0);
    });

    it("refuses a filter field written with its full id: the host adds the owner", () => {
        const install = (ctx: PluginInstallContext) => {
            ctx.registerFilterField({
                id: "acme.test-plugin:sector",
                labelKey: "acme.test-plugin:sector",
                path: "properties.opencop.element.symbol",
            });
        };

        const record = manager.load(makePlugin({ install }));
        expect(record.status).toBe("failed");
        expect(record.error).toBe(
            'filterFields: filterField "acme.test-plugin:sector" id contains ":"; write the short id, the host adds the owner',
        );
    });

    it("rolls the load back when the host refuses a filter field id another owner holds", () => {
        takenFilterFieldIds = ["sector"];
        const record = manager.load(
            makePlugin({
                install: (ctx) => {
                    ctx.registerElementMapper(mapper("r"));
                    ctx.registerFilterField(filterField("first"));
                    ctx.registerFilterField(filterField());
                },
            }),
        );

        expect(record.status).toBe("failed");
        expect(injectedFilterFields).toHaveLength(0);
        expect(injectedMappers).toHaveLength(0);
    });

    it("unloads every other contribution, and the plugin, when one unregister throws", () => {
        manager.load(
            makePlugin({
                install: (ctx) => {
                    ctx.registerTool(tool());
                    ctx.registerElementMapper(mapper(THROWS_ON_UNREGISTER));
                },
            }),
        );

        // The mapper registers last, so its disposer runs first and throws.
        expect(() => manager.unload("acme.test-plugin")).not.toThrow();
        expect(injectedTools).toHaveLength(0);
        expect(manager.list()).toEqual([]);
    });

    it.each<[string, Partial<ToolDescriptor>, string]>([
        [
            "an empty element type",
            { produces: { store: "elements", type: "" } },
            'tools: tool "test-tool" produces into the element store without a type',
        ],
        [
            "no draw kit",
            { draw: undefined as never },
            'tools: tool "test-tool" draw.grammar missing',
        ],
        [
            "a draw kit with no grammar",
            { draw: {} as DrawKit },
            'tools: tool "test-tool" draw.grammar missing',
        ],
        [
            "a static grammar with no bind",
            { draw: { grammar: { hints: () => [], create: () => ({}) as never } } as never },
            'tools: tool "test-tool" draw.grammar.bind missing',
        ],
        [
            "a product in the host's session store",
            { produces: { store: "session" } },
            `tools: tool "test-tool" store "session" is the host's; produce into a pipeline of your own`,
        ],
    ])("fails a tool declaring %s", (_, fields, error) => {
        const record = manager.load(
            makePlugin({ install: (ctx) => ctx.registerTool({ ...tool(), ...fields }) }),
        );

        expect(record.status).toBe("failed");
        expect(record.error).toBe(error);
    });

    it("reports every problem across kinds, not the first, and registers nothing", () => {
        const record = manager.load(
            makePlugin({
                install: (ctx) => {
                    ctx.registerTool({ ...tool(), draw: undefined as never });
                    ctx.registerFilterField(filterField(undefined, { path: "" }));
                },
            }),
        );

        expect(record.status).toBe("failed");
        expect(record.error).toBe(
            'tools: tool "test-tool" draw.grammar missing; ' +
                'filterFields: filterField "sector" path missing',
        );
        expect(injectedTools).toHaveLength(0);
        expect(injectedFilterFields).toHaveLength(0);
    });

    it("refuses a filter field whose label key resolves nowhere, before anything registers", () => {
        const strict = new PluginManager({ ...registrar, translationExists: () => false });
        const record = strict.load(
            makePlugin({
                install: (ctx) => {
                    ctx.registerElementMapper(mapper("m"));
                    ctx.registerFilterField(filterField());
                },
            }),
        );

        expect(record.error).toBe(
            'filterFields: filterField "sector" labelKey "acme.test-plugin:sector" does not resolve',
        );
        expect(injectedMappers).toHaveLength(0);
    });

    it("resolves a filter field's label key in the plugin's own bundle", () => {
        const strict = new PluginManager({ ...registrar, translationExists: () => false });
        const record = strict.load(
            makePlugin({
                install: (ctx) => {
                    ctx.registerTranslations({
                        namespace: "acme.test-plugin",
                        resources: { en: { sector: "Sector" } },
                    });
                    ctx.registerFilterField(filterField());
                },
            }),
        );

        expect(record.status).toBe("active");
        strict.unload("acme.test-plugin");
    });

    it("loads a tool whose product goes to a pipeline of the plugin's own", () => {
        const record = manager.load(
            makePlugin({
                install: (ctx) => {
                    ctx.registerTool({
                        ...tool(),
                        produces: { store: "ruler" },
                    });
                    ctx.registerPipeline({
                        id: "ruler",
                        create: () => ({ initialize: noop, dispose: noop }),
                    });
                },
            }),
        );

        expect(record.status).toBe("active");
    });

    it("refuses a tool producing into a pipeline the plugin never registers", () => {
        const record = manager.load(
            makePlugin({
                install: (ctx) =>
                    ctx.registerTool({
                        ...tool(),
                        produces: { store: "ruler" },
                    }),
            }),
        );

        expect(record.status).toBe("failed");
        expect(record.problems.map(({ rule }) => rule)).toEqual(["tools.store-unregistered"]);
        expect(injectedTools).toEqual([]);
    });

    it("resolves a toolbar item's own tool within the set, whatever order it registered in", () => {
        const record = manager.load(
            makePlugin({
                install: (ctx) => {
                    ctx.registerToolbarItem({
                        id: "button",
                        toolId: "test-tool",
                        label: "Tool",
                        icon: () => null,
                    });
                    ctx.registerTool(tool());
                },
            }),
        );

        expect(record.status).toBe("active");
    });

    it("loads a draw tool whose kit carries its own grammar", () => {
        const grammar = createSequentialGrammar({ min: 2, create: () => ({}) as never });

        const record = manager.load(
            makePlugin({
                install: (ctx) => ctx.registerTool({ ...tool(), draw: { grammar } }),
            }),
        );

        expect(record.status).toBe("active");
        expect(injectedTools).toHaveLength(1);
    });

    it("injects a translations contribution and removes it on unload", () => {
        manager.load(
            makePlugin({
                install: (ctx) =>
                    ctx.registerTranslations({
                        namespace: "test-ns",
                        resources: { en: { greeting: "hi" }, fr: { greeting: "salut" } },
                    }),
            }),
        );

        expect(injectedNamespaces).toEqual(["en/test-ns", "fr/test-ns"]);

        manager.unload("acme.test-plugin");

        expect(injectedNamespaces).toHaveLength(0);
    });

    it("registers NO translations when install throws part-way through", () => {
        const record = manager.load(
            makePlugin({
                manifest: {
                    id: "acme.boom2",
                    name: "Boom",
                    version: "1.0.0",
                },
                install: (ctx) => {
                    ctx.registerTranslations({ namespace: "half", resources: { en: {} } });
                    throw new Error("kaboom");
                },
            }),
        );

        // Same all-or-nothing guarantee the other kinds get: `install` is recorded,
        // then applied, so a throw part-way leaves nothing behind.
        expect(record.status).toBe("failed");
        expect(injectedNamespaces).toHaveLength(0);
    });

    it("rejects a translations contribution with no namespace", () => {
        const record = manager.load(
            makePlugin({
                manifest: {
                    id: "acme.bad-ns",
                    name: "Bad",
                    version: "1.0.0",
                },
                install: (ctx) =>
                    ctx.registerTranslations({ namespace: "", resources: { en: {} } }),
            }),
        );

        expect(record.status).toBe("failed");
        expect(injectedNamespaces).toHaveLength(0);
    });

    it("keeps both mappers when two plugins claim the same type", () => {
        const first = mapper("symbol");
        const second = mapper("symbol");
        manager.load(
            makePlugin({
                manifest: {
                    id: "acme.a",
                    name: "A",
                    version: "1.0.0",
                },
                install: (ctx) => ctx.registerElementMapper(first),
            }),
        );
        manager.load(
            makePlugin({
                manifest: {
                    id: "acme.b",
                    name: "B",
                    version: "1.0.0",
                },
                install: (ctx) => ctx.registerElementMapper(second),
            }),
        );

        // The manager passes both through: refusing the second is the app registry's
        // call (one owner per type), which needs every owner's registrations.
        expect(injectedMappers).toHaveLength(2);
        expect(injectedMappers.map((r) => r.mapper)).toEqual([first, second]);
    });
});

describe("PluginManager.dispose", () => {
    it("stops mirroring records: a trip after it reports nothing", () => {
        let notify: () => void = noop;
        const onRecordsChange = vi.fn();
        const manager = new PluginManager({
            ...createSinkRegistrar({
                reservedOwnerIds: [],
                translationExists: () => true,
                namespaceHolder: () => undefined,
                legacyTypeOwner: () => undefined,
                claimLegacyType: () => noop,
                sinks: {},
            }),
            onRecordsChange,
            trips: {
                tripped: () => [],
                subscribe: (listener) => {
                    notify = listener;
                    return () => (notify = noop);
                },
            },
        });

        manager.dispose();
        notify();

        expect(onRecordsChange).not.toHaveBeenCalled();
    });
});

describe("a sink registrar", () => {
    it("fails a plugin that reads a host member, naming the member", () => {
        const manager = new PluginManager(
            createSinkRegistrar({
                reservedOwnerIds: [],
                translationExists: () => true,
                namespaceHolder: () => undefined,
                legacyTypeOwner: () => undefined,
                claimLegacyType: () => noop,
                sinks: {},
            }),
        );

        const record = manager.load(
            definePlugin({
                manifest: {
                    id: "acme.reader",
                    name: "R",
                    version: "1",
                },
                install: (ctx) => void ctx.queryClient.getQueryData(["x"]),
            }),
        );

        expect(record.status).toBe("failed");
        expect(record.error).toContain('no host member "queryClient"');
    });
});

describe("PluginManager — legacy type claims", () => {
    const element = (type: string) => ({
        type,
        fromMessage: () => undefined,
        fromFeature: () => undefined,
    });
    const claiming = (id: string, legacyTypes: readonly string[], register = legacyTypes) =>
        definePlugin({
            manifest: { id, name: id, version: "1.0.0", legacyTypes },
            install: (ctx) => register.forEach((type) => ctx.registerElementType(element(type))),
        });

    it("lets a plugin register the legacy names its manifest claims, and holds them while loaded", () => {
        const record = manager.load(claiming("acme.graphics", ["graphic"]));

        expect(record).toMatchObject({ status: "active", problems: [] });
        expect(legacyClaims.get("graphic")).toBe("acme.graphics");
        manager.unload("acme.graphics");
        expect(legacyClaims.has("graphic")).toBe(false);
    });

    it("refuses a legacy name the manifest does not claim", () => {
        const record = manager.load(claiming("acme.graphics", [], ["graphic"]));

        expect(record.status).toBe("failed");
        expect(record.problems.map(({ rule }) => rule)).toEqual(["elementTypes.legacy-name-owner"]);
        expect(legacyClaims.size).toBe(0);
    });

    it("refuses a second plugin's claim on a held name, and keeps the first", () => {
        manager.load(claiming("acme.graphics", ["graphic"]));
        const second = manager.load(claiming("acme.other", ["graphic"]));

        expect(second.status).toBe("failed");
        expect(second.problems.map(({ rule }) => rule)).toContain("manifest.legacy-type-held");
        expect(legacyClaims.get("graphic")).toBe("acme.graphics");
    });

    it("keeps its claim across a reload of the same plugin", () => {
        manager.load(claiming("acme.graphics", ["graphic"]));
        const again = manager.load(claiming("acme.graphics", ["graphic"]));

        expect(again.status).toBe("active");
        expect(legacyClaims.get("graphic")).toBe("acme.graphics");
    });

    it("releases its claims when the load is refused after install", () => {
        const record = manager.load(
            definePlugin({
                manifest: {
                    id: "acme.graphics",
                    name: "g",
                    version: "1.0.0",
                    legacyTypes: ["graphic"],
                },
                install: (ctx) => {
                    ctx.registerElementType(element("graphic"));
                    ctx.registerElementMapper({ type: "graphic" } as never);
                },
            }),
        );

        expect(record.status).toBe("failed");
        expect(legacyClaims.size).toBe(0);
    });
});
