// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Library contract — lookup loading, global state and DOM needs.
 *
 * The plugins call mil-sym-ts synchronously during render and assume every lookup is ready
 * on first use, that nothing goes to the network, and that output does not depend on call
 * history. These tests pin that.
 */
import {
    GENCLookup,
    MilStdIconRenderer,
    Modifiers,
    MSLookup,
    SVGLookup,
    SymbolUtilities,
    isReady,
} from "@armyc2.c5isr.renderer/mil-sym-ts-web";
import { afterEach, describe, expect, it, vi } from "vitest";

const UNIT = "11031000001211000000";
const LINE_OF_CONTACT = "11032500001402000000";

afterEach(() => vi.restoreAllMocks());

describe("lookups are embedded and synchronous", () => {
    it("is ready on first use, with no network request", () => {
        const fetchSpy = vi.spyOn(globalThis, "fetch");
        expect(MSLookup.getInstance().isReady()).toBe(true);
        expect(SVGLookup.getInstance().isReady()).toBe(true);
        expect(GENCLookup.getInstance().isReady()).toBe(true);
        expect(isReady()).toBe(true);

        const renderer = MilStdIconRenderer.getInstance();
        expect(renderer.CanRender(UNIT, new Map())).toBe(true);
        expect(renderer.RenderSVG(UNIT, new Map(), new Map())).not.toBeNull();
        expect(SymbolUtilities.isMultiPoint(LINE_OF_CONTACT)).toBe(true);

        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("lists every standard's ids synchronously", () => {
        for (const version of [10, 11, 15, 16]) {
            expect(MSLookup.getInstance().getIDList(version).length).toBeGreaterThan(1_500);
        }
    });
});

describe("no hidden render state", () => {
    it("renders the same SVG for the same input, whatever was rendered between", () => {
        const renderer = MilStdIconRenderer.getInstance();
        const first = renderer.RenderSVG(UNIT, new Map(), new Map())?.getSVG();
        renderer.RenderSVG(
            "11032500001301000000",
            new Map([[Modifiers.T_UNIQUE_DESIGNATION_1, "X"]]),
            new Map([["PIXELSIZE", "90"]]),
        );
        expect(renderer.RenderSVG(UNIT, new Map(), new Map())?.getSVG()).toBe(first);
    });

    it("does not write to the global object", () => {
        const before = new Set(Object.keys(globalThis));
        MilStdIconRenderer.getInstance().RenderSVG(
            UNIT,
            new Map([[Modifiers.T_UNIQUE_DESIGNATION_1, "1-2"]]),
            new Map(),
        );
        expect(Object.keys(globalThis).filter((k) => !before.has(k))).toEqual([]);
    });
});

describe("the browser runs the OffscreenCanvas path", () => {
    it("has OffscreenCanvas 2D, so the library never needs document", () => {
        expect(typeof OffscreenCanvasRenderingContext2D).not.toBe("undefined");
    });

    it("measures modifier text: a labelled icon is wider than a bare one", () => {
        const renderer = MilStdIconRenderer.getInstance();
        const bare = renderer.RenderSVG(UNIT, new Map(), new Map())!.getImageBounds().getWidth();
        const labelled = renderer
            .RenderSVG(UNIT, new Map([[Modifiers.T_UNIQUE_DESIGNATION_1, "1-2"]]), new Map())!
            .getImageBounds()
            .getWidth();
        // More than the 2 px any non-empty modifier map adds (see icon.browser.test.ts).
        expect(labelled).toBeGreaterThan(bare + 10);
    });
});
