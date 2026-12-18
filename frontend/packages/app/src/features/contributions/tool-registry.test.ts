// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it } from "vitest";
import { ELEMENT_STORE_ID, SESSION_STORE_ID, kits } from "@opencop/tools";
import { type ToolDescriptor } from "./tool-registry";
import { getTool, registerTool, toolForElementType } from "~/test/registries";

function descriptor(id: string, overrides: Partial<ToolDescriptor> = {}): ToolDescriptor {
    return {
        id,
        produces: { store: "fixtures" },
        draw: kits.point,
        ...overrides,
    } as ToolDescriptor;
}

afterEach(() => undefined);

describe("registry", () => {
    it("registers a descriptor and looks it up by id", () => {
        registerTool(
            descriptor("lineTool", { produces: { store: ELEMENT_STORE_ID, type: "line" } }),
        );

        expect(getTool("lineTool")?.id).toBe("lineTool");
        expect(getTool("missing")).toBeUndefined();
    });

    it("derives toolForElementType from the registered descriptors", () => {
        registerTool(
            descriptor("lineTool", { produces: { store: ELEMENT_STORE_ID, type: "line" } }),
        );
        registerTool(
            descriptor("circleTool", { produces: { store: ELEMENT_STORE_ID, type: "circle" } }),
        );

        expect(toolForElementType("circle")?.id).toBe("circleTool");
        expect(toolForElementType("polygon")).toBeUndefined();
    });

    it("removes exactly its own entry when the disposer runs", () => {
        const dispose = registerTool(descriptor("lineTool"));
        registerTool(descriptor("circleTool"));

        dispose();

        expect(getTool("lineTool")).toBeUndefined();
        expect(getTool("circleTool")?.id).toBe("circleTool");
    });

    it("refuses a second tool under an id already held", () => {
        registerTool(descriptor("lineTool"));

        expect(() => registerTool(descriptor("lineTool"))).toThrow(
            /refused: "lineTool" is already held/,
        );
    });

    it("resolves one owner's tools for an element type by id, not by registration order", () => {
        registerTool(
            descriptor("symbolTool", { produces: { store: ELEMENT_STORE_ID, type: "symbol" } }),
        );
        registerTool(
            descriptor("otherSymbolTool", {
                produces: { store: ELEMENT_STORE_ID, type: "symbol" },
            }),
        );

        expect(toolForElementType("symbol")?.id).toBe("otherSymbolTool");
    });
});

describe("a tool's declared product", () => {
    it("accepts a product in the element store or a subject's own store", () => {
        registerTool(
            descriptor("lineTool", { produces: { store: ELEMENT_STORE_ID, type: "line" } }),
        );
        registerTool(descriptor("regionTool", { produces: { store: "regions" } }));

        expect(toolForElementType("line")?.id).toBe("lineTool");
        expect(getTool("regionTool")?.produces).toEqual({ store: "regions" });
    });

    it("resolves no tool by element type for a product outside the element store", () => {
        registerTool(descriptor("regionTool", { produces: { store: "regions" } }));

        expect(toolForElementType("polygon")).toBeUndefined();
    });

    it.each<[string, Partial<ToolDescriptor>]>([
        ["an empty element type", { produces: { store: ELEMENT_STORE_ID, type: "" } }],
        // A product nobody saves goes to the tool's own draft pipeline, not the session store.
        ["the session store", { produces: { store: SESSION_STORE_ID } }],
        // Nothing reads a pipeline product's type.
        [
            "a type on a pipeline product",
            { produces: { store: "regions", type: "region" } as never },
        ],
    ])("refuses %s", (_, fields) => {
        expect(() => registerTool(descriptor("badTool", fields))).toThrow(
            'refused: tool "badTool"',
        );
        expect(getTool("badTool")).toBeUndefined();
    });
});
