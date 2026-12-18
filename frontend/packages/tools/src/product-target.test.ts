// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import {
    ELEMENT_STORE_ID,
    SESSION_STORE_ID,
    producedElementType,
    productionError,
} from "./product-target";

describe("producedElementType", () => {
    it("is the type of a product in the element store, and undefined anywhere else", () => {
        expect(producedElementType({ store: ELEMENT_STORE_ID, type: "line" })).toBe("line");
        expect(producedElementType({ store: "ruler" })).toBeUndefined();
        expect(producedElementType(undefined)).toBeUndefined();
    });
});

describe("productionError", () => {
    it("accepts an element of a type, and a pipeline's id alone", () => {
        expect(productionError({ store: ELEMENT_STORE_ID, type: "line" })).toBeNull();
        expect(productionError({ store: "ruler" })).toBeNull();
    });

    it("refuses a tool with no product", () => {
        expect(productionError(undefined)).toMatch(/produces missing/);
    });

    it("refuses the session store: a product nobody saves goes to its owner's own pipeline", () => {
        expect(productionError({ store: SESSION_STORE_ID })).toMatch(/is the host's/);
    });

    it("refuses an empty store, and an element product with no type", () => {
        expect(productionError({ store: "" })).toMatch(/store missing/);
        expect(productionError({ store: ELEMENT_STORE_ID, type: "" })).toMatch(/without a type/);
    });

    it("refuses a type on a pipeline product, which nothing reads", () => {
        const typed = { store: "ruler", type: "ruler" } as never;

        expect(productionError(typed)).toMatch(/takes no type/);
    });
});
