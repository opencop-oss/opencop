// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, beforeEach, onTestFinished } from "vitest";
import { noop } from "lodash";
import { Line } from "@opencop/elements";
import { ELEMENT_STORE_ID, kits } from "@opencop/tools";
import { definePlugin, type PluginModule } from "@opencop/contributions/plugin";
import { PluginManager } from "@opencop/contributions/host";
import { heldIn } from "@opencop/plugin-sdk/testing";
import { FIXTURE_PLUGIN_ID, VALID_CONTRIBUTIONS } from "@opencop/contributions/validation";

import {
    fakeDeps,
    installInteractionRuntimeHarness,
    ownElementTypes,
} from "~/test/interaction-runtime-harness";
import { attachHost } from "~/features/map/interaction-runtime/host";
import { attachRegistryWatch } from "~/features/map/interaction-runtime/session/registry-watch";
import { getInteractionState } from "~/features/map/interaction-runtime/session/interaction.store";
import { activate, startEdit } from "~/features/map/interaction-runtime/session/commands";
import { createPluginRegistrar } from "./plugin-registrar";
import { testHost } from "~/test/host";
import { testRuntime } from "~/test/host";
import { CONTRIBUTION_KINDS, registerAs } from "~/test/plugin-register";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";

/** The runtime this test runs on: its own, fresh per test. */
let rt: InteractionRuntime;
beforeEach(() => {
    rt = testRuntime();
});

installInteractionRuntimeHarness();

const manifest = (id: string) => ({ id, name: id, version: "1.0.0" });

describe("unloading a plugin from the app's host", () => {
    it("removes everything it registered, of every plugin-facing kind", () => {
        const host = testHost();
        const manager = new PluginManager(createPluginRegistrar(host));
        const plugin: PluginModule = definePlugin({
            manifest: manifest(FIXTURE_PLUGIN_ID),
            install: (ctx) => {
                for (const kind of CONTRIBUTION_KINDS)
                    registerAs(ctx, kind, VALID_CONTRIBUTIONS[kind]);
            },
        });
        const held = () => heldIn(host.registries);
        const holdsTranslations = () =>
            host.registries.translations.held().includes(FIXTURE_PLUGIN_ID);

        expect(manager.load(plugin).status).toBe("active");
        // One line per registry: each kind landed, so the check below is not vacuous.
        expect(
            held()
                .map((line) => line.split(":")[0])
                .sort(),
        ).toEqual(
            [
                "backgroundServices",
                "contextMenu",
                "dataSourceSections",
                "details",
                "elementMappers",
                "elementTypes",
                "filterFields",
                "panels",
                "pickResponses",
                "pipelines",
                "toolbarItems",
                "tools",
            ].sort(),
        );
        expect(holdsTranslations()).toBe(true);

        expect(manager.unload(FIXTURE_PLUGIN_ID)).toEqual([]);

        expect(held()).toEqual([]);
        expect(holdsTranslations()).toBe(false);
    });
    it("removes its registrations before it releases its install state", () => {
        const { registries } = testHost();
        const manager = new PluginManager(createPluginRegistrar(testHost()));
        const order: string[] = [];
        const offTools = registries.tools.onBeforeRemove(() => order.push("tools.before-remove"));
        const offPipelines = registries.pipelines.onBeforeRemove(() =>
            order.push("pipelines.before-remove"),
        );
        manager.load(
            definePlugin({
                manifest: manifest("acme.ordered"),
                install: (ctx) => {
                    ctx.registerPipeline(VALID_CONTRIBUTIONS.pipelines as never);
                    ctx.registerTool(VALID_CONTRIBUTIONS.tools as never);
                    return () => order.push("installDispose");
                },
                uninstall: () => order.push("uninstall"),
            }),
        );

        manager.unload("acme.ordered");

        expect(order).toEqual([
            "tools.before-remove",
            "pipelines.before-remove",
            "installDispose",
            "uninstall",
        ]);
        offTools();
        offPipelines();
    });
});

describe("unloading a plugin while its tool runs", () => {
    it("mid-edit: ends the session, leaves the stored element as it was, and drops the draft", () => {
        const deps = fakeDeps();
        const detachHost = attachHost(rt, deps.host);
        const detachWatch = attachRegistryWatch(rt, deps.host.environment);
        const manager = new PluginManager(createPluginRegistrar(testHost()));
        const loaded = manager.load(
            definePlugin({
                manifest: manifest("acme.editor"),
                install: (ctx) =>
                    ctx.registerTool({
                        id: "lineEditor",
                        produces: { store: ELEMENT_STORE_ID, type: "line" },
                        draw: kits.line,
                    }),
            }),
        );
        expect(loaded).toMatchObject({ status: "active" });
        // An edit starts only on an element whose type has an owner.
        onTestFinished(ownElementTypes({ line: "opencop.shapes" }));
        const stored = Line.create({ positions: [0, 0, 1, 1] });
        deps.actions.add([stored]);
        startEdit(rt, stored, false);
        const session = getInteractionState(rt).session;
        expect(session).toMatchObject({ kind: "edit", descriptorId: "acme.editor:lineEditor" });
        // The edit runs on a clone: move it, as a drag would.
        const draft = deps.held() as ReturnType<typeof Line.create>;
        draft.geometry.setAllPos([5, 5, 6, 6]);

        manager.unload("acme.editor");

        expect(getInteractionState(rt).session.kind).toBe("idle");
        expect(deps.held()).toBeUndefined();
        expect(deps.store.get(stored.key)?.geometry.getAllPos()).toEqual([0, 0, 1, 1]);
        detachWatch();
        detachHost();
    });

    it("drawing into its pipeline: ends the session when the pipeline goes", () => {
        const deps = fakeDeps();
        const detachHost = attachHost(rt, deps.host);
        const detachWatch = attachRegistryWatch(rt, deps.host.environment);
        const manager = new PluginManager(createPluginRegistrar(testHost()));
        manager.load(
            definePlugin({
                manifest: manifest("acme.drafter"),
                install: (ctx) => {
                    ctx.registerPipeline({
                        id: "drafts",
                        create: () => ({ initialize: noop, dispose: noop }),
                    });
                    ctx.registerTool({
                        id: "drafter",
                        produces: { store: "drafts" },
                        draw: kits.point,
                    });
                },
            }),
        );
        activate(rt, "acme.drafter:drafter");
        expect(getInteractionState(rt).session.kind).toBe("draw");

        manager.unload("acme.drafter");

        expect(getInteractionState(rt).session.kind).toBe("idle");
        detachWatch();
        detachHost();
    });
});
