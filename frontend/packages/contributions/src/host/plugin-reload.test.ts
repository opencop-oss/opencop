// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { noop } from "lodash";
import { createSequentialGrammar, ELEMENT_STORE_ID, type ToolDescriptor } from "@opencop/tools";
import { definePlugin, type PluginInstallContext } from "../plugin/index.ts";
import { createHost, type Host } from "./host.ts";
import { createPanelSwitch } from "./panels.ts";
import { createFeatureAvailability } from "./while-available.ts";
import { createSelectionActs } from "../selection-act.ts";
import { createInMemoryHostServices } from "./in-memory-host-services.ts";
import { PluginManager, type PluginRegistrar } from "./PluginManager.ts";
import { describeOrigin, type ContributionOrigin } from "../containment/index.ts";

const ID = "acme.reload";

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

function plugin(
    version: string,
    toolIds: readonly string[],
    hooks: { install?: (ctx: PluginInstallContext) => void; uninstall?: () => void } = {},
) {
    return definePlugin({
        manifest: { id: ID, name: "Reload", version },
        install(ctx) {
            for (const id of toolIds) ctx.registerTool(tool(id));
            hooks.install?.(ctx);
        },
        uninstall: hooks.uninstall,
    });
}

/**
 * A real host and a plugin manager on it, with the tool sink made to throw on demand: for
 * the tool named `failOn`, and for every tool once `failRestore` is set and a throw happened.
 */
function rig() {
    const failures: string[] = [];
    const logged: string[] = [];
    const services = createInMemoryHostServices();
    const features = createFeatureAvailability();
    const host: Host = createHost({
        containment: {
            log: { error: (message) => logged.push(message), warn: noop },
            onFailure: (origin: ContributionOrigin) => failures.push(describeOrigin(origin)),
        },
        i18n: I18N,
        panelSwitch: createPanelSwitch(),
        features,
        selectionActs: createSelectionActs(),
        queryClient: new QueryClient(),
        services,
    });
    const inject = { failOn: undefined as string | undefined, failRestore: false, threw: false };
    const base = host.pluginRegistrar({ reservedOwnerIds: [] });
    const registrar: PluginRegistrar = {
        ...base,
        contextFor: (pluginId) => {
            const live = base.contextFor(pluginId);
            return {
                ...live,
                registerTool: (contributed) => {
                    if ((inject.failRestore && inject.threw) || contributed.id === inject.failOn) {
                        inject.threw = true;
                        throw new Error(`refused ${contributed.id}`);
                    }
                    return live.registerTool(contributed);
                },
            };
        },
    };
    const manager = new PluginManager(registrar);
    const tools = () =>
        host.registries.tools
            .getAll()
            .map(({ id }) => id)
            .sort();
    const toolbarItems = () => host.registries.toolbarItems.getEntries().length;
    return { manager, tools, toolbarItems, inject, failures, logged, services, features };
}

describe("reloading a plugin", () => {
    it("keeps the running version, untouched, when the new one fails to commit", () => {
        const { manager, tools, inject } = rig();
        const uninstallV1 = vi.fn();
        expect(manager.load(plugin("1", ["a", "b"], { uninstall: uninstallV1 })).status).toBe(
            "active",
        );

        inject.failOn = "c";
        const record = manager.load(plugin("2", ["a", "b", "c"]));

        expect(record.status).toBe("failed");
        expect(record.manifest.version).toBe("2");
        expect(manager.list()).toEqual([
            expect.objectContaining({
                manifest: expect.objectContaining({ version: "1" }),
                status: "active",
            }),
        ]);
        expect(tools()).toEqual([`${ID}:a`, `${ID}:b`]);
        expect(uninstallV1).not.toHaveBeenCalled();
    });

    it("calls the running version's uninstall once, after the new one commits", () => {
        const { manager, tools } = rig();
        const order: string[] = [];
        manager.load(plugin("1", ["a", "b"], { uninstall: () => order.push("uninstall v1") }));

        const record = manager.load(
            plugin("2", ["a", "c"], { install: () => order.push("install v2") }),
        );

        expect(record.status).toBe("active");
        expect(tools()).toEqual([`${ID}:a`, `${ID}:c`]);
        expect(order).toEqual(["install v2", "uninstall v1"]);
    });

    it("leaves the new version active when the old one's uninstall throws after the commit", () => {
        const { manager, tools } = rig();
        manager.load(
            plugin("1", ["a"], {
                uninstall: () => {
                    throw new Error("uninstall threw");
                },
            }),
        );

        const record = manager.load(plugin("2", ["b"]));

        expect(record.status).toBe("active");
        expect(manager.list()).toEqual([
            expect.objectContaining({
                manifest: expect.objectContaining({ version: "2" }),
                status: "active",
            }),
        ]);
        expect(tools()).toEqual([`${ID}:b`]);
    });

    it("leaves neither version, recorded failed with both reasons, when the restore fails too", () => {
        const { manager, tools, inject } = rig();
        const uninstallV1 = vi.fn();
        manager.load(plugin("1", ["a", "b"], { uninstall: uninstallV1 }));

        inject.failOn = "c";
        inject.failRestore = true;
        const record = manager.load(plugin("2", ["a", "b", "c"]));

        expect(tools()).toEqual([]);
        expect(record.status).toBe("failed");
        expect(record.error).toContain("refused c");
        expect(record.error).toContain("restoring the running version threw");
        expect(manager.list()).toEqual([expect.objectContaining({ status: "failed" })]);
        // Nothing of v1 is left to restore later, so its state is released.
        expect(uninstallV1).toHaveBeenCalledOnce();
    });
});

describe("a registration after install returns", () => {
    it("registers nothing and is reported against the plugin", () => {
        const { manager, tools, failures } = rig();
        let held: PluginInstallContext | undefined;
        manager.load(plugin("1", ["a"], { install: (ctx) => void (held = ctx) }));

        held?.registerTool(tool("late"));

        expect(tools()).toEqual([`${ID}:a`]);
        expect(failures).toEqual([`${ID}:install/late:registerTool`]);
    });

    it("is reported, too, when install threw", () => {
        const { manager, failures } = rig();
        let held: PluginInstallContext | undefined;
        const record = manager.load(
            plugin("1", [], {
                install: (ctx) => {
                    held = ctx;
                    throw new Error("install threw");
                },
            }),
        );

        held?.registerTool(tool("late"));

        expect(record.status).toBe("failed");
        expect(failures).toEqual([`${ID}:install/late:registerTool`]);
    });
});

describe("a plugin's host services", () => {
    const subscribing = (version: string, toolIds: readonly string[] = ["a"]) =>
        plugin(version, toolIds, {
            install: (ctx) => void ctx.host.realtime.subscribe("/topic/acme", noop),
        });

    it("close what it opened when it unloads", () => {
        const { manager, services } = rig();
        manager.load(subscribing("1"));
        expect(services.subscribedDestinations()).toEqual(["/topic/acme"]);

        manager.unload(ID);

        expect(services.subscribedDestinations()).toEqual([]);
    });

    it("close what a failed first load opened", () => {
        const { manager, services, inject } = rig();
        inject.failOn = "a";

        expect(manager.load(subscribing("1")).status).toBe("failed");

        expect(services.subscribedDestinations()).toEqual([]);
    });

    it("close the replaced version's subscriptions once a reload commits", () => {
        const { manager, services } = rig();
        const v1 = vi.fn();
        const v2 = vi.fn();
        const listening = (version: string, handler: () => void) =>
            plugin(version, ["a"], {
                install: (ctx) => void ctx.host.realtime.subscribe("/topic/acme", handler),
            });
        manager.load(listening("1", v1));

        expect(manager.load(listening("2", v2)).status).toBe("active");
        services.publish("/topic/acme", new Uint8Array());

        expect(v1).not.toHaveBeenCalled();
        expect(v2).toHaveBeenCalledOnce();
    });

    it("close what a refused reload opened, and keep the running version's", () => {
        const { manager, services, inject } = rig();
        const v1 = vi.fn();
        const v2 = vi.fn();
        manager.load(
            plugin("1", ["a"], {
                install: (ctx) => void ctx.host.realtime.subscribe("/topic/acme", v1),
            }),
        );

        inject.failOn = "c";
        const refused = manager.load(
            plugin("2", ["a", "c"], {
                install: (ctx) => void ctx.host.realtime.subscribe("/topic/acme", v2),
            }),
        );
        services.publish("/topic/acme", new Uint8Array());

        expect(refused.status).toBe("failed");
        expect(v1).toHaveBeenCalledOnce();
        expect(v2).not.toHaveBeenCalled();
    });

    it("refuse, and report, a subscription made through a held context after unload", () => {
        const { manager, services, failures } = rig();
        let held: PluginInstallContext | undefined;
        manager.load(plugin("1", ["a"], { install: (ctx) => void (held = ctx) }));
        const handler = vi.fn();

        manager.unload(ID);
        held?.host.realtime.subscribe("/topic/late", handler);
        services.publish("/topic/late", new Uint8Array());

        expect(handler).not.toHaveBeenCalled();
        expect(services.subscribedDestinations()).toEqual([]);
        expect(failures).toEqual([`${ID}:install/late:host.realtime.subscribe`]);
    });
});

describe("a refused version", () => {
    const disposing = (version: string, toolIds: readonly string[], release: () => void) =>
        definePlugin({
            manifest: { id: ID, name: "Reload", version },
            install(ctx) {
                for (const id of toolIds) ctx.registerTool(tool(id));
                return release;
            },
        });

    it("has its install disposer run once when its commit is refused", () => {
        const { manager, inject } = rig();
        const release = vi.fn();
        inject.failOn = "a";

        expect(manager.load(disposing("1", ["a"], release)).status).toBe("failed");

        expect(release).toHaveBeenCalledOnce();
    });

    it("has its disposer run, and not the running version's, when the restore keeps v1", () => {
        const { manager, inject } = rig();
        const releaseV1 = vi.fn();
        const releaseV2 = vi.fn();
        manager.load(disposing("1", ["a"], releaseV1));

        inject.failOn = "c";
        expect(manager.load(disposing("2", ["a", "c"], releaseV2)).status).toBe("failed");

        expect(releaseV2).toHaveBeenCalledOnce();
        expect(releaseV1).not.toHaveBeenCalled();
    });

    it("is named on the running version's record, which stays active", () => {
        const { manager, inject } = rig();
        manager.load(plugin("1", ["a"]));

        inject.failOn = "c";
        manager.load(plugin("2", ["a", "c"]));

        expect(manager.list()).toEqual([
            expect.objectContaining({
                manifest: expect.objectContaining({ version: "1" }),
                status: "active",
                error: expect.stringMatching(/version 2 did not load; 1 kept: .*refused c/),
            }),
        ]);

        inject.failOn = undefined;
        manager.load(plugin("3", ["a"]));
        expect(manager.list()[0]).not.toHaveProperty("error");
    });

    it("that fails validation is named on the running version's record too", () => {
        const { manager } = rig();
        manager.load(plugin("1", ["a"]));

        manager.load(plugin("2", [""]));

        expect(manager.list()).toEqual([
            expect.objectContaining({
                manifest: expect.objectContaining({ version: "1" }),
                status: "active",
                error: expect.stringContaining("version 2 did not load"),
            }),
        ]);
    });
});

describe("a restore after a refused reload", () => {
    it("leaves out a registration the running version withdrew", () => {
        const { manager, tools, inject } = rig();
        manager.load(
            plugin("1", ["a"], {
                install: (ctx) => {
                    const withdraw = ctx.registerTool(tool("b"));
                    queueMicrotask(withdraw);
                },
            }),
        );
        return Promise.resolve().then(() => {
            expect(tools()).toEqual([`${ID}:a`]);

            inject.failOn = "c";
            manager.load(plugin("2", ["a", "c"]));

            expect(tools()).toEqual([`${ID}:a`]);
        });
    });

    it("leaves closed a gate the running version disposed", async () => {
        const { manager, tools, inject, features } = rig();
        features.set("feat", true);
        let closeGate: (() => void) | undefined;
        manager.load(
            plugin("1", ["a"], {
                install: (ctx) => {
                    closeGate = ctx.whileAvailable("feat", (gated) =>
                        gated.registerTool(tool("g")),
                    );
                },
            }),
        );
        expect(tools()).toEqual([`${ID}:a`, `${ID}:g`]);
        closeGate?.();
        expect(tools()).toEqual([`${ID}:a`]);

        inject.failOn = "c";
        manager.load(plugin("2", ["a", "c"]));

        expect(tools()).toEqual([`${ID}:a`]);
    });
});

describe("a gate opened before what it references", () => {
    const gateFirst = (version: string) =>
        definePlugin({
            manifest: { id: ID, name: "Reload", version },
            install(ctx) {
                ctx.whileAvailable("feat", (gated) => gated.registerToolbarItem(button("draw")));
                ctx.registerTool(tool("draw"));
            },
        });

    it("loads with its feature already on", () => {
        const { manager, toolbarItems, features } = rig();
        features.set("feat", true);

        expect(manager.load(gateFirst("1")).status).toBe("active");
        expect(toolbarItems()).toBe(1);
    });

    it("reloads after its feature turned on", () => {
        const { manager, toolbarItems, features } = rig();
        manager.load(gateFirst("1"));
        features.set("feat", true);

        expect(manager.load(gateFirst("2")).status).toBe("active");
        expect(toolbarItems()).toBe(1);
    });
});

describe("the order of a reload", () => {
    it("runs the new install and commit before the old version's disposer and uninstall", () => {
        const { manager } = rig();
        const order: string[] = [];
        let n = 0;
        const module = definePlugin({
            manifest: { id: ID, name: "Reload", version: "1" },
            install: (ctx) => {
                const self = ++n;
                order.push(`install#${self}`);
                ctx.registerTool(tool("a"));
                return () => order.push(`dispose#${self}`);
            },
            uninstall: () => order.push("uninstall"),
        });
        manager.load(module);

        manager.load(module);

        expect(order).toEqual(["install#1", "install#2", "dispose#1", "uninstall"]);
    });
});

describe("what a reload re-arms", () => {
    it("logs a late registration again once a new version loads", () => {
        const { manager, logged } = rig();
        let held: PluginInstallContext | undefined;
        const holding = (version: string) =>
            plugin(version, ["a"], { install: (ctx) => void (held = ctx) });
        manager.load(holding("1"));
        held?.registerTool(tool("late"));
        manager.load(holding("2"));

        held?.registerTool(tool("late"));

        expect(logged.filter((line) => line.includes("install/late"))).toHaveLength(2);
    });
});
