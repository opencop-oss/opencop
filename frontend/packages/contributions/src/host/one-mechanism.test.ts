// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { noop } from "lodash";
import { createSequentialGrammar, ELEMENT_STORE_ID, type ToolDescriptor } from "@opencop/tools";
import { definePlugin } from "../plugin/index.ts";
import { describeOrigin, nativeOwner, type ContributionOrigin } from "../containment/index.ts";
import type { ContributionContext } from "../contribution-context.ts";
import { createHost } from "./host.ts";
import { createPanelSwitch } from "./panels.ts";
import { createFeatureAvailability } from "./while-available.ts";
import { createSelectionActs } from "../selection-act.ts";
import { createInMemoryHostServices } from "./in-memory-host-services.ts";
import { PluginManager } from "./PluginManager.ts";

const I18N = {
    addResourceBundle: noop,
    removeResourceBundle: noop,
    language: "en",
    changeLanguage: noop,
    getResource: () => "Resolves",
};

const tool = (id: string): ToolDescriptor => ({
    id,
    produces: { store: ELEMENT_STORE_ID, type: "line" },
    draw: { grammar: createSequentialGrammar({ min: 2, create: () => ({}) as never }) },
});

const button = (toolId: string) => ({
    id: `${toolId}-button`,
    toolId,
    label: "B",
    icon: () => null,
});

function rig() {
    const failures: string[] = [];
    const features = createFeatureAvailability();
    const host = createHost({
        containment: {
            log: { error: noop, warn: noop },
            onFailure: (origin: ContributionOrigin) => failures.push(describeOrigin(origin)),
        },
        i18n: I18N,
        panelSwitch: createPanelSwitch(),
        features,
        selectionActs: createSelectionActs(),
        queryClient: new QueryClient(),
        services: createInMemoryHostServices(),
    });
    const install = (id: string, run: (ctx: ContributionContext) => void | (() => void)) =>
        host.natives.install([{ id, install: run }], (owner) =>
            host.contextFor(nativeOwner(owner)),
        );
    const toolIds = () => host.registries.tools.getAll().map(({ id }) => id);
    const record = () => host.natives.getRecords()[0];
    return { host, features, install, toolIds, record, failures };
}

describe("a native subject installs as a plugin does", () => {
    it("registers nothing when its set breaks a rule, and records every problem", () => {
        const { install, toolIds, record } = rig();

        install("opencop.subject", (ctx) => {
            ctx.registerTool(tool("kept"));
            ctx.registerToolbarItem(button("missing"));
            ctx.registerTool({ id: "" } as never);
        });

        expect(toolIds()).toEqual([]);
        expect(record()).toMatchObject({ status: "failed" });
        expect(
            record()
                ?.problems?.map(({ rule }) => rule)
                .sort(),
        ).toEqual(["toolbarItems.tool-unregistered", "tools.id-missing"]);
    });

    it("may register a launcher before the tool it starts: references are checked over the set", () => {
        const { install, host, record } = rig();

        install("opencop.subject", (ctx) => {
            ctx.registerToolbarItem(button("draw"));
            ctx.registerTool(tool("draw"));
        });

        expect(record()).toMatchObject({ status: "active" });
        expect(host.registries.toolbarItems.getEntries().map(({ item }) => item.toolId)).toEqual([
            "opencop.subject:draw",
        ]);
    });

    it("withdraws a registration its install undid before returning", () => {
        const { install, toolIds } = rig();

        install("opencop.subject", (ctx) => {
            ctx.registerTool(tool("kept"));
            const undo = ctx.registerTool(tool("withdrawn"));
            undo();
        });

        expect(toolIds()).toEqual(["opencop.subject:kept"]);
    });
});

describe("a gate's turn on", () => {
    it("checks the gated set, with references to what the install holds, and commits it", () => {
        const { install, features, toolIds } = rig();
        install("opencop.subject", (ctx) => {
            ctx.registerTool(tool("draw"));
            ctx.whileAvailable("feature", (gated) => gated.registerToolbarItem(button("draw")));
        });

        features.set("feature", true);

        expect(toolIds()).toEqual(["opencop.subject:draw"]);
    });

    it("registers nothing when the gated set breaks a reference, and fails the subject", () => {
        const { install, features, host, record } = rig();
        install("opencop.subject", (ctx) => {
            ctx.whileAvailable("feature", (gated) => {
                gated.registerTool(tool("kept"));
                gated.registerToolbarItem(button("missing"));
            });
        });

        features.set("feature", true);

        expect(host.registries.tools.getAll()).toEqual([]);
        expect(host.registries.toolbarItems.getEntries()).toEqual([]);
        expect(record()).toMatchObject({ status: "failed" });
    });
});

describe("a gate the install opens before what it references", () => {
    it("commits when the feature is already on: the gate sees the install's later registrations", () => {
        const { install, features, host, record } = rig();
        features.set("feature", true);

        install("opencop.subject", (ctx) => {
            ctx.whileAvailable("feature", (gated) => gated.registerToolbarItem(button("draw")));
            ctx.registerTool(tool("draw"));
        });

        expect(record()).toMatchObject({ status: "active" });
        expect(host.registries.toolbarItems.getEntries()).toHaveLength(1);
    });
});

describe("a native subject's install disposer", () => {
    it("runs after its registrations are removed", () => {
        const { install, host } = rig();
        const order: string[] = [];
        host.registries.tools.onBeforeRemove(() => order.push("tools.before-remove"));
        const dispose = install("opencop.subject", (ctx) => {
            ctx.registerTool(tool("a"));
            return () => order.push("installDispose");
        });

        dispose();

        expect(order).toEqual(["tools.before-remove", "installDispose"]);
    });
});

describe("a plugin's install", () => {
    it("may return a disposer: a refused version's runs at once, the running one's on unload", () => {
        const { host } = rig();
        const manager = new PluginManager(host.pluginRegistrar({ reservedOwnerIds: [] }));
        const plugin = (version: string, release: () => void, extra?: string) =>
            definePlugin({
                manifest: { id: "acme.plugin", name: "P", version },
                install: (ctx) => {
                    ctx.registerTool(tool("a"));
                    if (extra) ctx.registerToolbarItem(button(extra));
                    return release;
                },
            });
        const releaseV1 = vi.fn();
        const releaseV2 = vi.fn();
        manager.load(plugin("1", releaseV1));

        // v2 breaks a reference: refused before anything of v1 is retired.
        expect(manager.load(plugin("2", releaseV2, "missing")).status).toBe("failed");
        expect(releaseV2).toHaveBeenCalledOnce();
        expect(releaseV1).not.toHaveBeenCalled();

        manager.unload("acme.plugin");
        expect(releaseV1).toHaveBeenCalledOnce();
    });
});

describe("one install on both paths", () => {
    it("registers the same items as a native subject and as a plugin", () => {
        const id = "acme.parity";
        // The gate names a tool and a pipeline its install registered: both of heldBy's lookups.
        const install = (ctx: ContributionContext) => {
            ctx.registerTool(tool("draw"));
            ctx.registerPipeline({
                id: "ruler",
                create: () => ({ initialize: noop, dispose: noop }),
            });
            ctx.whileAvailable("feature", (gated) => {
                gated.registerToolbarItem(button("draw"));
                gated.registerTool({ ...tool("measure"), produces: { store: "ruler" } });
            });
        };
        const held = (host: ReturnType<typeof rig>["host"]) => ({
            tools: host.registries.tools.getAll().map(({ id: toolId }) => toolId),
            toolbarItems: host.registries.toolbarItems.getEntries().map(({ item }) => item.id),
            pipelines: host.registries.pipelines.getEntries().map(({ pipeline }) => pipeline.id),
        });

        const asNative = rig();
        asNative.features.set("feature", true);
        asNative.install(id, install);
        const asPlugin = rig();
        asPlugin.features.set("feature", true);
        new PluginManager(asPlugin.host.pluginRegistrar({ reservedOwnerIds: [] })).load(
            definePlugin({
                manifest: { id, name: "P", version: "1" },
                install,
            }),
        );

        expect(held(asPlugin.host)).toEqual(held(asNative.host));
        expect(held(asNative.host)).toEqual({
            tools: ["acme.parity:draw", "acme.parity:measure"],
            toolbarItems: ["acme.parity:draw-button"],
            pipelines: ["acme.parity:ruler"],
        });
    });
});
