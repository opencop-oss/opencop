// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { noop } from "lodash";
import type { Element } from "@opencop/elements";
import { definePlugin, type PluginInstallContext } from "../plugin/index.ts";
import { CONSECUTIVE_FAILURE_LIMIT, nativeOwner } from "../containment/index.ts";
import { createHost } from "./host.ts";
import { createPanelSwitch } from "./panels.ts";
import { createFeatureAvailability } from "./while-available.ts";
import { createSelectionActs } from "../selection-act.ts";
import { createInMemoryHostServices } from "./in-memory-host-services.ts";
import { PluginManager, type PluginRecord } from "./PluginManager.ts";

const ID = "acme.kit";

const I18N = {
    addResourceBundle: noop,
    removeResourceBundle: noop,
    language: "en",
    changeLanguage: noop,
    getResource: () => "Resolves",
};

const throwing = (type: string) => ({
    type,
    map: (): never => {
        throw new Error("map threw");
    },
});

const plugin = definePlugin({
    manifest: { id: ID, name: "Kit", version: "1.0.0" },
    install: (ctx) => ctx.registerElementMapper(throwing("thing")),
});

function rig() {
    const features = createFeatureAvailability();
    const selectionActs = createSelectionActs();
    const services = createInMemoryHostServices();
    const host = createHost({
        containment: { log: { error: noop, warn: noop } },
        i18n: I18N,
        panelSwitch: createPanelSwitch(),
        features,
        selectionActs,
        queryClient: new QueryClient(),
        services,
    });
    let records: readonly PluginRecord[] = [];
    const manager = new PluginManager(
        host.pluginRegistrar({ reservedOwnerIds: [], onRecordsChange: (next) => (records = next) }),
    );
    /** Call the mapper registered for the owner's `type` past the consecutive-failure limit. */
    const trip = (type: string) => {
        const entry = host.registries.elementMappers
            .getEntries()
            .find(({ mapper, ownerId }) => mapper.type === `${ownerId}:${type}`)!;
        for (let i = 0; i < CONSECUTIVE_FAILURE_LIMIT; i++)
            entry.mapper.map({} as Element, undefined);
    };
    /** Deliver `CONSECUTIVE_FAILURE_LIMIT` frames on `destination`. */
    const flood = (destination: string) => {
        for (let i = 0; i < CONSECUTIVE_FAILURE_LIMIT; i++)
            services.publish(destination, new Uint8Array());
    };
    return {
        host,
        manager,
        trip,
        flood,
        features,
        selectionActs,
        services,
        pickResponses: host.registries.pickResponses,
        records: () => records,
    };
}

describe("a plugin whose contribution trips", () => {
    it("reads active-degraded, naming the contribution, in the records the admin view mirrors", () => {
        const { manager, trip, records } = rig();
        manager.load(plugin);

        trip("thing");

        expect(records()).toEqual([
            expect.objectContaining({
                status: "active-degraded",
                tripped: [{ contribution: "element-mapper/acme.kit:thing", phase: "map" }],
            }),
        ]);
    });

    it("returns to active when it is loaded again, which re-arms its contributions", () => {
        const { manager, trip, records } = rig();
        manager.load(plugin);
        trip("thing");

        manager.load(plugin);

        expect(records()).toEqual([expect.objectContaining({ status: "active", tripped: [] })]);
    });

    it("is not degraded by a native's trip", () => {
        const { host, manager, trip, records } = rig();
        manager.load(plugin);
        host.contextFor(nativeOwner("opencop.native")).registerElementMapper(throwing("native"));

        trip("native");

        expect(records()).toEqual([expect.objectContaining({ status: "active", tripped: [] })]);
    });
});

/** A plugin `id` at `version` whose install is `install`. */
const kit = (version: string, install: (ctx: PluginInstallContext) => void, id = ID) =>
    definePlugin({
        manifest: { id, name: "Kit", version },
        install,
    });

const fails = () => {
    throw new Error("threw");
};

describe("an origin no registry re-arms", () => {
    it("a tripped realtime handler re-arms when a fixed version loads", () => {
        const { manager, flood, services, records } = rig();
        manager.load(kit("1", (ctx) => void ctx.host.realtime.subscribe("/topic/k", fails)));
        flood("/topic/k");
        expect(records()[0]?.status).toBe("active-degraded");

        const fixed = vi.fn();
        manager.load(kit("2", (ctx) => void ctx.host.realtime.subscribe("/topic/k", fixed)));
        services.publish("/topic/k", new Uint8Array());

        expect(records()).toEqual([expect.objectContaining({ status: "active", tripped: [] })]);
        expect(fixed).toHaveBeenCalledOnce();
    });

    it("a tripped selection-act listener re-arms on unload, and only that plugin's", () => {
        const { manager, selectionActs, records } = rig();
        manager.load(kit("1", (ctx) => void ctx.onSelectionAct(fails)));
        manager.load(kit("1", (ctx) => void ctx.onSelectionAct(fails), "acme.other"));
        for (let i = 0; i < CONSECUTIVE_FAILURE_LIMIT; i++)
            selectionActs.emit({ kind: "selected" });

        manager.unload(ID);
        const fixed = vi.fn();
        manager.load(kit("2", (ctx) => void ctx.onSelectionAct(fixed)));
        selectionActs.emit({ kind: "selected" });

        expect(fixed).toHaveBeenCalledOnce();
        expect(records()).toEqual([
            expect.objectContaining({
                manifest: expect.objectContaining({ id: "acme.other" }),
                status: "active-degraded",
            }),
            expect.objectContaining({
                manifest: expect.objectContaining({ id: ID }),
                status: "active",
            }),
        ]);
    });
});

describe("a gated pick response that trips", () => {
    it("stops degrading the plugin once its gate turns off and removes it", () => {
        const { manager, features, pickResponses, records } = rig();
        features.set("feat", true);
        manager.load(
            kit("1", (ctx) => {
                ctx.registerPipeline({
                    id: "things",
                    create: () => ({ initialize: noop, dispose: noop }),
                });
                ctx.whileAvailable("feat", (gated) =>
                    gated.registerPickResponse("things", { onClick: fails }),
                );
            }),
        );
        const response = pickResponses.entries()[0]?.[1];
        for (let i = 0; i < CONSECUTIVE_FAILURE_LIMIT; i++) response?.onClick?.({} as never);
        expect(records()[0]?.status).toBe("active-degraded");

        features.set("feat", false);

        expect(pickResponses.entries()).toEqual([]);
        expect(records()).toEqual([expect.objectContaining({ status: "active", tripped: [] })]);
    });
});

describe("a gate refused on a later turn on", () => {
    it("puts its problems on the running plugin's record, until a clean turn on", () => {
        const { manager, features, records } = rig();
        let broken = true;
        manager.load(
            kit("1", (ctx) => {
                ctx.registerPipeline({
                    id: "things",
                    create: () => ({ initialize: noop, dispose: noop }),
                });
                ctx.whileAvailable("feat", (gated) =>
                    gated.registerPickResponse(broken ? "missing" : "things", { onClick: noop }),
                );
            }),
        );

        features.set("feat", true);

        expect(records()).toEqual([
            expect.objectContaining({
                status: "active",
                error: expect.stringContaining('feature "feat" did not turn on'),
                problems: [expect.objectContaining({ severity: "error" })],
            }),
        ]);

        features.set("feat", false);
        broken = false;
        features.set("feat", true);

        expect(records()).toEqual([expect.objectContaining({ status: "active", problems: [] })]);
        expect(records()[0]).not.toHaveProperty("error");
    });

    it("that throws puts the throw on the record", () => {
        const { manager, features, records } = rig();
        manager.load(kit("1", (ctx) => void ctx.whileAvailable("feat", fails)));

        features.set("feat", true);

        expect(records()).toEqual([
            expect.objectContaining({
                status: "active",
                error: expect.stringContaining('feature "feat" did not turn on: Error: threw'),
            }),
        ]);
    });
});

describe("unloading a plugin", () => {
    it("removes what its open gate registered, and stops its selection-act listener", () => {
        const { host, manager, features, selectionActs } = rig();
        features.set("feat", true);
        const heard = vi.fn();
        manager.load(
            kit("1", (ctx) => {
                ctx.onSelectionAct(heard);
                ctx.whileAvailable("feat", (gated) =>
                    gated.registerElementMapper({ type: "gated", map: () => [] }),
                );
            }),
        );
        expect(host.registries.elementMappers.getEntries()).toHaveLength(1);

        manager.unload(ID);
        selectionActs.emit({ kind: "selected" });

        expect(host.registries.elementMappers.getEntries()).toEqual([]);
        expect(heard).not.toHaveBeenCalled();
    });
});
