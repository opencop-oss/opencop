// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { noop } from "lodash";
import { definePlugin } from "@opencop/contributions/plugin";
import { ELEMENT_STORE_ID, kits } from "@opencop/tools";
import { createTestHost } from "./plugin-test-host.ts";

const ID = "acme.things";

/** A plugin owning one element type end to end, through every surface a native subject uses. */
const plugin = definePlugin({
    manifest: { id: ID, name: "Things", version: "1.0.0" },
    install(ctx) {
        ctx.registerTranslations({
            namespace: ID,
            resources: { en: { thing: "Thing", inspect: "Inspect", panel: "Things" } },
        });
        ctx.registerElementType({
            type: "thing",
            fromMessage: () => undefined,
            fromFeature: () => undefined,
        });
        ctx.registerElementMapper({ type: `${ID}:thing`, map: () => [] });
        ctx.registerTool({
            id: "draw-thing",
            produces: { store: ELEMENT_STORE_ID, type: `${ID}:thing` },
            draw: kits.point,
        });
        ctx.registerToolbarItem({
            id: "thing",
            toolId: "draw-thing",
            label: "Thing",
            icon: () => null,
        });
        ctx.registerDetailsHeader({ type: `${ID}:thing`, iconFrame: "none" });
        ctx.registerDetailsCoordinateRow({ id: "where", type: `${ID}:thing`, row: () => null });
        ctx.registerDetailsEditForm({ id: "edit", type: `${ID}:thing`, Component: () => null });
        ctx.registerDetailsInfoSection({ id: "about", type: `${ID}:thing`, Component: () => null });
        ctx.registerContextMenuItem({
            id: "inspect",
            target: { kind: "object", type: `${ID}:thing` },
            labelKey: `${ID}:inspect`,
            activate: { toolId: "draw-thing" },
        });
        ctx.registerPipeline({ id: "halos", create: () => ({ initialize: noop, dispose: noop }) });
        ctx.registerPickResponse("halos", { onClick: noop });
        ctx.registerPanel({
            id: "things",
            labelKey: `${ID}:panel`,
            Icon: () => null,
            Content: () => null,
            toolId: "draw-thing",
        });
        ctx.registerBackgroundService({ id: "watcher", Component: () => null });
    },
});

describe("an element as a plugin", () => {
    it("owns a type end to end — type, mapper, tool, launcher, details, menu, pick, panel, service", () => {
        const host = createTestHost({ plugin });

        expect(host.problems).toEqual([]);
        expect(host.record.status).toBe("active");
        const { contributions } = host;
        expect(contributions.elementTypes.ownerOf(`${ID}:thing`)).toBe(ID);
        expect(contributions.elementMappers.getEntries().map(({ ownerId }) => ownerId)).toEqual([
            ID,
        ]);
        expect(contributions.tools.get(`${ID}:draw-thing`)).toBeDefined();
        expect(contributions.pickResponses.get(`${ID}:halos`)).toBeDefined();
        expect(contributions.panels.getEntries().map(({ panel }) => panel.id)).toEqual([
            `${ID}:things`,
        ]);
        expect(contributions.details.resolveHeader(`${ID}:thing`).iconFrame).toBe("none");
        expect(contributions.contextMenu.getEntries()).toHaveLength(1);
        expect(contributions.backgroundServices.getEntries()).toHaveLength(1);
    });
});
