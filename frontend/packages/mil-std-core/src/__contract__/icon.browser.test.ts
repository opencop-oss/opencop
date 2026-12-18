// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Library contract — single icons.
 *
 * `MilStdIconRenderer.CanRender` / `RenderSVG` draw every symbol and every editor preview.
 * These tests pin what `CanRender` answers, what `RenderSVG` returns, how big it is, where
 * its anchor is, and what it draws for a code it does not know.
 */
import {
    MilStdAttributes,
    MilStdIconRenderer,
    Modifiers,
    MSLookup,
    SymbolUtilities,
} from "@armyc2.c5isr.renderer/mil-sym-ts-web";
import { describe, expect, it } from "vitest";

const renderer = () => MilStdIconRenderer.getInstance();
const canRender = (sidc: string) => renderer().CanRender(sidc, new Map());
const svg = (sidc: string, attrs: Record<string, string> = {}, mods: Record<string, string> = {}) =>
    renderer().RenderSVG(sidc, new Map(Object.entries(mods)), new Map(Object.entries(attrs)));
const sidcFor = (version: number, basicId: string) =>
    `${version}03${basicId.slice(0, 2)}0000${basicId.slice(2, 8)}0000`;

const UNIT = "11031000001211000000";
const HQ_UNIT = "11031002001211000000";
const ACTION_POINT = "11032500001301000000";
const LINE_OF_CONTACT = "11032500001402000000";
const INVALID = "110098000010000000000000000000";

describe("CanRender", () => {
    it("is true for single-point symbols and control-measure points", () => {
        expect(canRender(UNIT)).toBe(true);
        expect(canRender(ACTION_POINT)).toBe(true);
    });

    it("is true for multipoint graphics too — it does not mean 'draws as one icon'", () => {
        const multipoint = MSLookup.getInstance()
            .getIDList(11)
            .map((id) => sidcFor(11, id))
            .filter((s) => SymbolUtilities.isMultiPoint(s));
        expect(multipoint.length).toBeGreaterThan(400);
        expect(multipoint.every(canRender)).toBe(true);
    });

    it("is false for catalog headers (max point count 0)", () => {
        const headers = MSLookup.getInstance()
            .getIDList(11)
            .filter((id) => MSLookup.getInstance().getMSLInfo(id, 11).getMaxPointCount() === 0);
        expect(headers.length).toBeGreaterThan(100);
        expect(headers.map((id) => sidcFor(11, id)).some(canRender)).toBe(false);
    });

    it("is false for some drawable-looking rows: set-level and category entities", () => {
        // e.g. 10120000 Movement and Maneuver — point geometry, max 1, no glyph.
        expect(MSLookup.getInstance().getMSLInfo("10120000", 11).getMaxPointCount()).toBe(1);
        expect(canRender(sidcFor(11, "10120000"))).toBe(false);
    });

    it("is false for unknown entities, unknown sets, unknown versions and 2525C codes", () => {
        expect(canRender("11031000009999990000")).toBe(false);
        expect(canRender("11039900001211000000")).toBe(false);
        expect(canRender("99031000001211000000")).toBe(false);
        expect(canRender("12031000001211000000")).toBe(false); // APP-6D ch2, withdrawn
        expect(canRender("SFGPUCI--------")).toBe(false);
        expect(canRender("")).toBe(false);
    });

    it("accepts the 30-digit form", () => {
        expect(canRender(`${UNIT}0000000000`)).toBe(true);
    });
});

describe("RenderSVG", () => {
    it("is 50 px wide for a land unit by default and scales with PixelSize", () => {
        expect(svg(UNIT)!.getImageBounds().getWidth()).toBeCloseTo(50, 5);
        expect(
            svg(UNIT, { [MilStdAttributes.PixelSize]: "100" })!
                .getImageBounds()
                .getWidth(),
        ).toBeCloseTo(100, 5);
        expect(
            svg(UNIT, { [MilStdAttributes.PixelSize]: "20" })!
                .getImageBounds()
                .getWidth(),
        ).toBeCloseTo(20, 5);
    });

    it("puts the anchor at the frame centre for a unit", () => {
        const s = svg(UNIT)!;
        expect([s.getSymbolCenterX(), s.getSymbolCenterY()]).toEqual([24, 16]);
    });

    it("puts the anchor at the foot of the staff for a headquarters", () => {
        const s = svg(HQ_UNIT)!;
        expect(s.getSymbolCenterX()).toBe(1);
        expect(s.getSymbolCenterY()).toBeCloseTo(s.getImageBounds().getHeight(), 5);
    });

    it("puts the anchor at the bottom tip of a control-measure point", () => {
        const s = svg(ACTION_POINT)!;
        expect(s.getSymbolCenterY()).toBe(s.getImageBounds().getHeight());
        expect(s.getSymbolCenterX()).toBe(17);
    });

    it("draws a preview glyph for a multipoint graphic", () => {
        expect(svg(LINE_OF_CONTACT)).not.toBeNull();
    });

    it("grows the image, and moves the anchor, to fit text modifiers", () => {
        const bare = svg(UNIT)!;
        const labelled = svg(UNIT, {}, { [Modifiers.T_UNIQUE_DESIGNATION_1]: "1-2" })!;
        expect(labelled.getImageBounds().getWidth()).toBeGreaterThan(
            bare.getImageBounds().getWidth(),
        );
        expect(labelled.getSymbolCenterX()).toBeGreaterThan(bare.getSymbolCenterX());
    });

    it("is deterministic", () => {
        expect(svg(UNIT)!.getSVG()).toBe(svg(UNIT)!.getSVG());
    });

    it("returns a data URI", () => {
        expect(svg(UNIT)!.getSVGDataURI()).toMatch(/^data:image\/svg\+xml/);
    });
});

describe("what RenderSVG draws for codes it does not know", () => {
    it("returns null for an unknown or withdrawn version", () => {
        expect(svg("99031000001211000000")).toBeNull();
        expect(svg("12031000001211000000")).toBeNull();
    });

    it("draws the same placeholder for an empty code and a 2525C code", () => {
        expect(svg("")!.getSVG()).toBe(
            svg("SFGPUCI--------")!.getSVG().replaceAll("SFGPUCI--------", ""),
        );
    });

    it("draws the invalid-symbol glyph for the library's invalid code", () => {
        const s = svg(INVALID)!;
        expect(s.getImageBounds().getWidth()).toBe(50);
        expect(s.getSVG()).not.toBe(svg(UNIT)!.getSVG());
    });

    it("draws a frame with no icon for an unknown entity in a known set — not distinct from a real symbol", () => {
        const unknown = svg("11031000009999990000")!;
        expect(unknown.getImageBounds().getWidth()).toBeCloseTo(
            svg(UNIT)!.getImageBounds().getWidth(),
            5,
        );
    });
});

describe("attribute and modifier keys", () => {
    it("names the attributes the plugins pass", () => {
        expect(MilStdAttributes.PixelSize).toBe("PIXELSIZE");
        expect(MilStdAttributes.KeepUnitRatio).toBe("KEEPUNITRATIO");
        expect(MilStdAttributes.OutlineSymbol).toBe("OUTLINESYMBOL");
        expect(MilStdAttributes.DistanceUnits).toBe("DISTANCEUNITS");
        expect(MilStdAttributes.AltitudeUnits).toBe("ALTITUDEUNITS");
    });

    it("takes long modifier names, not letters", () => {
        expect(Modifiers.T_UNIQUE_DESIGNATION_1).toBe("T_UNIQUE_DESIGNATION_1");
        const letter = svg(UNIT, {}, { T: "1-2" })!;
        const named = svg(UNIT, {}, { [Modifiers.T_UNIQUE_DESIGNATION_1]: "1-2" })!;
        expect(named.getImageBounds().getWidth()).toBeGreaterThan(
            letter.getImageBounds().getWidth(),
        );
    });

    it("widens the image by 2 px for any non-empty modifier map, even one it ignores", () => {
        const bare = svg(UNIT)!;
        const ignored = svg(UNIT, {}, { NOT_A_MODIFIER: "x" })!;
        expect(ignored.getImageBounds().getWidth() - bare.getImageBounds().getWidth()).toBeCloseTo(
            2,
            5,
        );
        expect(ignored.getSymbolCenterX()).toBe(bare.getSymbolCenterX());
    });
});
