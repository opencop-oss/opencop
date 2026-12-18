// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { noop } from "lodash";
import { ELEMENT_STORE_ID, kits, type ToolDescriptor } from "@opencop/tools";
import { createContainment, nativeOwner, pluginOwner } from "../containment/index.ts";
import { createToolRegistry } from "./tools.ts";

const zoneTool = (id: string): ToolDescriptor => ({
    id,
    produces: { store: ELEMENT_STORE_ID, type: "acme.zones:zone" },
    draw: kits.polygon,
});

describe("createToolRegistry", () => {
    describe("toolForElementType", () => {
        const owners = (typeOwner?: string) =>
            createToolRegistry({
                containment: createContainment({ log: { error: noop, warn: noop } }),
                typeOwner: (type) => (type === "acme.zones:zone" ? typeOwner : undefined),
                ownerPrecedence: () => ["opencop.shapes"],
            });

        it("picks the type owner's tool, whichever registered first", () => {
            const registry = owners("acme.zones");
            registry.register(nativeOwner("opencop.shapes"), zoneTool("zoneTool"));
            registry.register(pluginOwner("acme.zones"), zoneTool("zoneTool"));

            expect(registry.toolForElementType("acme.zones:zone")?.id).toBe("acme.zones:zoneTool");
        });

        it("picks by owner precedence when the type's owner has no tool for it", () => {
            const registry = owners(undefined);
            registry.register(pluginOwner("acme.other"), zoneTool("zoneTool"));
            registry.register(pluginOwner("acme.art"), zoneTool("zoneTool"));
            expect(registry.toolForElementType("acme.zones:zone")?.id).toBe("acme.art:zoneTool");

            registry.register(nativeOwner("opencop.shapes"), zoneTool("zoneTool"));
            expect(registry.toolForElementType("acme.zones:zone")?.id).toBe(
                "opencop.shapes:zoneTool",
            );
        });

        it("finds no tool for a type nothing produces, nor for a pipeline product", () => {
            const registry = owners("acme.zones");
            registry.register(pluginOwner("acme.zones"), {
                ...zoneTool("rulerTool"),
                produces: { store: "zone" },
            });

            expect(registry.toolForElementType("acme.zones:zone")).toBeUndefined();
            expect(registry.toolForElementType("zone")).toBeUndefined();
        });
    });
});
