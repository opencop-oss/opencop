// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
    createSinkRegistrar,
    PluginManager,
    type PluginRegistrar,
} from "@opencop/contributions/host";
import { Symbol } from "@opencop/elements";
import type { ElementMapper } from "@opencop/contributions";
import milSymbolsPlugin from "./plugin.tsx";
import { noop } from "lodash";

/**
 * Integration proof that the real mil-symbols plugin runs on the runtime plugin
 * rails: loaded through the same {@link PluginManager} the host uses, it becomes
 * active and its symbol mapper lands in the mapper registry. The
 * live-map render is verified separately in the browser.
 */

// The app owns the mapper registry, so this stands in for it: the plugin
// contributes through the same `registerElementMapper` sink the app supplies.
let injectedMappers: ElementMapper[] = [];
let injectedFilterFields: string[] = [];

const services: PluginRegistrar = createSinkRegistrar({
    reservedOwnerIds: [],
    // Only the plugin's own bundles count, so its keys must resolve in them.
    translationExists: () => false,
    namespaceHolder: () => undefined,
    // No owner yet: the plugin's manifest claims `symbol`, and the manager checks it as made.
    legacyTypeOwner: () => undefined,
    claimLegacyType: () => noop,
    sinks: {
        registerTool: () => noop,
        registerToolbarItem: () => noop,
        registerTranslations: () => noop,
        registerDetailsHeader: () => noop,
        registerPipeline: () => noop,
        registerDataSourceSection: () => noop,
        registerFilterField: (_pluginId, field) => {
            injectedFilterFields.push(field.id);
            return () => {
                injectedFilterFields = injectedFilterFields.filter((id) => id !== field.id);
            };
        },
        registerElementType: () => () => undefined,
        registerElementMapper: (_pluginId, mapper) => {
            injectedMappers.push(mapper);
            return () => {
                injectedMappers = injectedMappers.filter((m) => m !== mapper);
            };
        },
    },
});

let manager: PluginManager;

beforeEach(() => {
    manager = new PluginManager(services);
});

afterEach(() => {
    for (const record of manager.list()) manager.unload(record.manifest.id);
    // Guard against a leaked registration bleeding into the next test.
    expect(injectedMappers).toHaveLength(0);
    expect(injectedFilterFields).toHaveLength(0);
});

/** The mapper this plugin contributed for an element type. */
const registered = (elementType: string) => injectedMappers.find((m) => m.type === elementType);

describe("mil-symbols plugin", () => {
    it("contributes the SIDC filter fields through the plugin path, and unload removes them", () => {
        manager.load(milSymbolsPlugin);

        // As written: the host's registry stores each under the plugin's id.
        expect(injectedFilterFields).toEqual(["symbol", "sidc", "standardIdentity", "symbolSet"]);
    });

    it("loads as a well-formed plugin and contributes the symbol mapper alone", () => {
        const record = manager.load(milSymbolsPlugin);

        expect(record.status).toBe("active");
        expect(record.manifest.id).toBe("opencop.mil-symbols");
        expect(injectedMappers.map((m) => m.type)).toEqual(["symbol"]);
    });

    it("draws a symbol at the selected icon size", () => {
        manager.load(milSymbolsPlugin);
        const mapper = registered("symbol")!;
        const element = Symbol.create({ position: [0, 0], sidc: "10031000001211000000" });
        const size = mapper.selector!.select({ icons: { size: 40 } } as never);

        const [icon] = mapper.map(element, size);

        expect(icon.style).toMatchObject({ type: "icon", size: 40 });
    });

    it("unloads cleanly, removing the mapper from the registry", () => {
        manager.load(milSymbolsPlugin);
        expect(registered("symbol")).toBeDefined();

        manager.unload("opencop.mil-symbols");

        expect(registered("symbol")).toBeUndefined();
    });
});
