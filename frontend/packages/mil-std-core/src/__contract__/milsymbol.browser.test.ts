// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Library contract — milsymbol, the library that draws every single-point code it has a symbol
 * for, beside mil-sym-ts.
 *
 * Pins what choosing a library by code relies on: which codes `isValid()` accepts (any case for a
 * letter code, 20 or 30 digits, version `12` that mil-sym-ts has no table for), that accepting a
 * code does not mean it draws as one icon, and that `MILSYMBOL_SIZE_PER_PIXEL` makes milsymbol's
 * icons the same height as mil-sym-ts's at one frame size. Runs in Chromium: sizes come from
 * real text and path measurement.
 */
import { MilStdAttributes, MilStdIconRenderer } from "@armyc2.c5isr.renderer/mil-sym-ts-web";
import ms from "milsymbol";
import { describe, expect, it } from "vitest";
import { MILSYMBOL_SIZE_PER_PIXEL, milsymbolAccepts, renderMilsymbolIcon } from "../milsymbol";

const UNIT = "11031000001211000000";

describe("isValid()", () => {
    it.each([
        ["a lowercase TAK code", "sfgpuci--------"],
        ["an uppercase 2525C code", "SFGPUCI--------"],
        ["a 2525B-only code TAK sends", "sfsp-----------"],
        ["a 2525C subsurface code mil-sym-ts cannot convert", "sfup-----------"],
        ["a 2525D change 1 unit", UNIT],
        ["the same unit as 30 digits", `${UNIT}0000000000`],
        ["a version 12 unit (mil-sym-ts has no 12 table)", "12031000001211000000"],
        ["a 2525E change 1 unit", "15031000001211000000"],
    ])("accepts %s", (_, code) => {
        expect(milsymbolAccepts(code)).toBe(true);
    });

    it.each([
        ["an unknown entity", "11031000009999990000"],
        ["a METOC point", "11034500001101000000"],
        ["a set-25 range fan mil-sym-ts draws", "11032500002400000000"],
        ["not a code", "hello"],
        ["empty", ""],
    ])("refuses %s", (_, code) => {
        expect(milsymbolAccepts(code)).toBe(false);
    });

    // milsymbol's gate reads only its own tables: it accepts codes the rendering standard calls a
    // multipoint graphic or a catalog header, so a router must ask those facts first.
    it.each([
        ["a 2525C bridge or gap (multipoint in 2525D)", "GFMPBCB--------"],
        ["a 2525C header", "GFSPPX---------"],
        ["a set-25 catalog header", "11032500001310000000"],
    ])("accepts %s, which is not a single-point symbol", (_, code) => {
        expect(milsymbolAccepts(code)).toBe(true);
    });

    it("draws a 30-digit code as its first 20 digits", () => {
        const twenty = new ms.Symbol(UNIT, { size: 40 }).asSVG();
        expect(new ms.Symbol(`${UNIT}0000000000`, { size: 40 }).asSVG()).toBe(twenty);
    });
});

const milSymTsHeight = (code: string) =>
    MilStdIconRenderer.getInstance()
        .RenderSVG(code, new Map(), new Map([[MilStdAttributes.PixelSize, "64"]]))!
        .getImageBounds()
        .getHeight();

describe("renderMilsymbolIcon", () => {
    it("matches mil-sym-ts's height for a friend land unit at the same frame size", () => {
        expect(renderMilsymbolIcon(UNIT, 64)!.height / milSymTsHeight(UNIT)).toBeCloseTo(1, 1);
        expect(MILSYMBOL_SIZE_PER_PIXEL).toBeCloseTo(0.63, 2);
    });

    // The ratio is calibrated on one frame; the other frames are near it, not equal.
    it.each([
        ["hostile land unit", "11061000001211000000"],
        ["neutral land unit", "11041000001211000000"],
        ["unknown land unit", "11011000001211000000"],
        ["friend air", "11030100001101000000"],
        ["friend sea surface", "11033000001200000000"],
        ["friend subsurface", "11033500001101000000"],
        ["friend installation", "11032000001100000000"],
    ])("draws a %s within 15%% of mil-sym-ts's height", (_, code) => {
        const ratio = renderMilsymbolIcon(code, 64)!.height / milSymTsHeight(code);
        expect(ratio).toBeGreaterThan(0.85);
        expect(ratio).toBeLessThan(1.15);
    });

    it("scales with the frame size", () => {
        expect(renderMilsymbolIcon(UNIT, 128)!.height).toBeCloseTo(
            2 * renderMilsymbolIcon(UNIT, 64)!.height,
            0,
        );
    });

    it("anchors a unit at its frame centre and a headquarters at the foot of its staff", () => {
        const unit = renderMilsymbolIcon(UNIT, 64)!;
        expect(unit.anchorX / unit.width).toBeCloseTo(0.5, 1);
        expect(unit.anchorY / unit.height).toBeCloseTo(0.5, 1);
        const hq = renderMilsymbolIcon("11031002001211000000", 64)!;
        // The staff foot, inside the stroke padding at the bottom of the image.
        expect(hq.height - hq.anchorY).toBeGreaterThan(0);
        expect(hq.height - hq.anchorY).toBeLessThan(3);
    });

    it("returns an SVG data URI", () => {
        expect(renderMilsymbolIcon(UNIT, 64)!.url.startsWith("data:image/svg+xml")).toBe(true);
    });

    it("returns null for a code milsymbol refuses", () => {
        expect(renderMilsymbolIcon("11031000009999990000", 64)).toBeNull();
    });

    it("returns the same icon object for the same frame size and code", () => {
        expect(renderMilsymbolIcon(UNIT, 64)).toBe(renderMilsymbolIcon(UNIT, 64));
    });
});
