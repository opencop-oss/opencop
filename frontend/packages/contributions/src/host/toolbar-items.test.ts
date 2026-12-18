// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { noop } from "lodash";
import { createContainment, nativeOwner, pluginOwner } from "../containment/index.ts";
import type { ToolbarItemContribution } from "../toolbar-item.ts";
import { createToolbarItemRegistry } from "./toolbar-items.ts";

const SHAPES = nativeOwner("opencop.shapes");
const ACME = pluginOwner("acme.kit");

const item = (over: Partial<ToolbarItemContribution> = {}): ToolbarItemContribution => ({
    id: "lineTool",
    toolId: "lineTool",
    label: "Line",
    icon: () => null,
    ...over,
});

/** A registry whose tools are `tools`, by stored id, with natives before plugins. */
function registryOf(tools: readonly string[] = ["opencop.shapes:lineTool"]) {
    return createToolbarItemRegistry({
        containment: createContainment({ log: { error: noop, warn: noop } }),
        environment: { translationExists: () => true },
        toolExists: (id) => tools.includes(id),
        ownerPrecedence: () => ["opencop.shapes"],
    });
}

const ids = (registry: ReturnType<typeof registryOf>) =>
    registry
        .resolve()
        .map((entry) =>
            "host" in entry ? entry.host : "item" in entry ? entry.item.item.id : "|",
        );

describe("createToolbarItemRegistry", () => {
    it("stores an item owner-scoped, and resolves a short tool id to the owner's own tool", () => {
        const registry = registryOf();

        registry.register(SHAPES, item());

        expect(registry.getEntries().map(({ item: { id, toolId } }) => [id, toolId])).toEqual([
            ["opencop.shapes:lineTool", "opencop.shapes:lineTool"],
        ]);
    });

    it("holds an item whose tool is not registered, with no place and no shortcut until it is", () => {
        const tools: string[] = [];
        const registry = registryOf(tools);

        // Registered before its tool, and for another owner's tool: both are accepted.
        registry.register(SHAPES, item({ shortcut: "l" }));
        registry.register(ACME, item({ id: "line", toolId: "opencop.shapes:lineTool" }));

        expect(registry.getEntries()).toHaveLength(2);
        expect(ids(registry)).toEqual(["interact"]);
        expect(registry.toolForShortcut("l")).toBeUndefined();

        tools.push("opencop.shapes:lineTool");

        expect(ids(registry)).toEqual([
            "interact",
            "|",
            "opencop.shapes:lineTool",
            "acme.kit:line",
        ]);
        expect(registry.toolForShortcut("l")).toBe("opencop.shapes:lineTool");
    });

    it("refuses a second item under a held id", () => {
        const registry = registryOf();
        registry.register(SHAPES, item({ shortcut: "L" }));

        expect(() => registry.register(SHAPES, item())).toThrow(/already held by/);
    });

    it("gives a shared shortcut to the first owner by precedence, whichever registered first", () => {
        const tools = ["opencop.shapes:lineTool", "acme.kit:paint", "acme.art:brush"];
        const paint = item({ id: "paint", toolId: "paint", shortcut: "l" });
        const brush = item({ id: "brush", toolId: "brush", shortcut: "l" });

        const pluginsFirst = registryOf(tools);
        const removePaint = pluginsFirst.register(ACME, paint);
        pluginsFirst.register(pluginOwner("acme.art"), brush);
        // Two plugins: by id, so acme.art before acme.kit.
        expect(pluginsFirst.toolForShortcut("l")).toBe("acme.art:brush");
        const removeLine = pluginsFirst.register(SHAPES, item({ shortcut: "L" }));
        // A native ranks before every plugin.
        expect(pluginsFirst.toolForShortcut("l")).toBe("opencop.shapes:lineTool");

        removeLine();
        removePaint();
        expect(pluginsFirst.toolForShortcut("l")).toBe("acme.art:brush");
    });

    it("finds the tool a shortcut starts, in either case, and nothing for a free letter", () => {
        const registry = registryOf();
        registry.register(SHAPES, item({ shortcut: "L" }));

        expect(registry.toolForShortcut("l")).toBe("opencop.shapes:lineTool");
        expect(registry.toolForShortcut("L")).toBe("opencop.shapes:lineTool");
        expect(registry.toolForShortcut("x")).toBeUndefined();
    });

    it("refuses a malformed item with its rule", () => {
        expect(() => registryOf().register(SHAPES, item({ label: undefined as never }))).toThrow(
            expect.objectContaining({
                problems: [expect.objectContaining({ rule: "toolbarItems.label-missing" })],
            }),
        );
    });

    it("removes exactly its own item when the disposer runs", () => {
        const registry = registryOf();
        const dispose = registry.register(SHAPES, item());
        registry.register(SHAPES, item({ id: "pointTool", toolId: "pointTool" }));

        dispose();

        expect(registry.getEntries().map((entry) => entry.item.id)).toEqual([
            "opencop.shapes:pointTool",
        ]);
    });

    it("lays the toolbar out: Interact, its cluster, a separator, then the draw strip", () => {
        const registry = registryOf(["opencop.shapes:lineTool", "acme.kit:paint", "acme.kit:pick"]);
        registry.register(ACME, item({ id: "paint", toolId: "paint" }));
        registry.register(SHAPES, item());
        registry.register(
            ACME,
            item({
                id: "pick",
                toolId: "pick",
                placement: { at: { anchor: "interaction", side: "after" } },
            }),
        );

        expect(ids(registry)).toEqual([
            "interact",
            "acme.kit:pick",
            "|",
            "opencop.shapes:lineTool",
            "acme.kit:paint",
        ]);
    });
});
