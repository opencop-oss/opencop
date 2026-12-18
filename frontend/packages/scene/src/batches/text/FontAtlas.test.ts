// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it, vi } from "vitest";
import Logger from "js-logger";
import { FontAtlas } from "./FontAtlas";
import { FontRenderer, type FontMeasurement, type LoadedCharacter } from "./FontRenderer";

/** Every glyph measures 16px square: 12px above the baseline and 4px below. */
class FixedRenderer extends FontRenderer {
    measure(char?: string): FontMeasurement {
        if (char === undefined) return { advance: 0, width: 0, ascent: 12, descent: 4 };
        return { advance: 18, width: 16, ascent: 12, descent: 4 };
    }
    draw(): LoadedCharacter {
        throw new Error("Only SDF atlases draw through the renderer");
    }
}

const fillText = vi.fn();
const createCanvas = (size: number) =>
    ({
        width: size,
        height: size,
        getContext: () => ({ fillText, clearRect() {} }),
    }) as unknown as OffscreenCanvas;

/** Four glyphs fit: two per row, two rows, with a 4px buffer around each. */
const atlas = (size = 64, maxSize?: number) =>
    new FontAtlas({ size, maxSize, renderer: FixedRenderer, createCanvas });

/** 25 distinct characters: exactly what a 128px atlas holds, five rows of five. */
const TWENTY_FIVE = "abcdefghijklmnopqrstuvwxy";

const placed = (fonts: FontAtlas) => Object.keys(fonts.placements).sort();

describe("FontAtlas", () => {
    beforeEach(() => {
        vi.spyOn(Logger.get("text-render-store"), "warn").mockImplementation(() => {});
    });

    it("draws a glyph once and reports its placement once", () => {
        const fonts = atlas();
        fillText.mockClear();

        fonts.acquire("a");
        fonts.acquire("a");

        expect(fillText).toHaveBeenCalledTimes(1);
        expect(fonts.consumePlacements()).toEqual({ kind: "keys", keys: ["a"] });
        expect(fonts.consumePlacements()).toEqual({ kind: "none" });
        expect(fonts.consumePixels()).toEqual({
            kind: "rects",
            rects: [{ x: 4, y: 4, width: 16, height: 16 }],
        });
        expect(fonts.consumePixels()).toEqual({ kind: "none" });
    });

    it("packs glyphs left to right in buffered rows", () => {
        const fonts = atlas();
        for (const char of "abc") fonts.acquire(char);

        expect(fonts.placement("a")).toEqual({
            x: 4,
            y: 4,
            width: 16,
            height: 16,
            advance: 18,
            anchorX: 8,
            anchorY: 12,
        });
        expect(fonts.placement("b")).toMatchObject({ x: 28, y: 4 });
        expect(fonts.placement("c")).toMatchObject({ x: 4, y: 28 });
    });

    it("keeps a released glyph placed until the atlas has to repack", () => {
        const fonts = atlas();
        for (const char of "abcd") fonts.acquire(char);

        fonts.release("a");
        expect(fonts.placement("a")).toBeDefined();
        fonts.consumePlacements();

        fonts.acquire("e");

        expect(placed(fonts)).toEqual(["b", "c", "d", "e"]);
        expect(fonts.placement("b")).toMatchObject({ x: 4, y: 4 });
        expect(fonts.consumePlacements()).toEqual({ kind: "all" });
    });

    it("keeps every glyph still referenced through a repack", () => {
        const fonts = atlas();
        for (const char of "aabcd") fonts.acquire(char);
        fonts.release("a");
        fonts.release("b");

        fonts.acquire("e");

        expect(placed(fonts)).toEqual(["a", "c", "d", "e"]);
    });

    it("ignores releases past zero, so a later acquisition still holds the glyph", () => {
        const fonts = atlas();
        fonts.acquire("a");
        fonts.release("a");
        fonts.release("a");
        fonts.release("unknown");
        for (const char of "abcd") fonts.acquire(char);
        fonts.release("b");

        fonts.acquire("e");

        expect(placed(fonts)).toEqual(["a", "c", "d", "e"]);
    });

    it("leaves a glyph blank when nothing can be freed, without repacking", () => {
        const fonts = atlas();
        for (const char of "abcd") fonts.acquire(char);
        fillText.mockClear();
        fonts.consumePlacements();

        fonts.acquire("e");

        expect(fonts.placement("e")).toBeUndefined();
        expect(placed(fonts)).toEqual(["a", "b", "c", "d"]);
        expect(fillText).not.toHaveBeenCalled();
        expect(fonts.consumePlacements()).toEqual({ kind: "none" });
    });

    it("keeps a blank glyph counted, so acquiring it again is not a new glyph", () => {
        const fonts = atlas();
        for (const char of "abcde") fonts.acquire(char);
        fillText.mockClear();

        fonts.acquire("e");
        fonts.release("e");

        expect(fillText).not.toHaveBeenCalled();
        fonts.release("a");
        fonts.acquire("f");
        // `e` is still in use, so the repack places it; `f`, acquired last, is the one left blank.
        expect(placed(fonts)).toEqual(["b", "c", "d", "e"]);
    });

    it("forgets a blank glyph released to zero", () => {
        const fonts = atlas();
        for (const char of "abcde") fonts.acquire(char);

        fonts.release("e");
        fonts.release("a");
        fonts.acquire("f");

        expect(placed(fonts)).toEqual(["b", "c", "d", "f"]);
    });

    it("repacks only once an eighth of the placed glyphs are unused", () => {
        const fonts = atlas(128);
        for (const char of TWENTY_FIVE) fonts.acquire(char);
        expect(placed(fonts)).toHaveLength(25);
        for (const char of "abc") fonts.release(char);
        fillText.mockClear();

        fonts.acquire("z");
        expect(fonts.placement("z")).toBeUndefined();
        expect(fillText).not.toHaveBeenCalled();

        fonts.release("d");
        fonts.acquire("z");
        expect(fonts.placement("z")).toBeDefined();
        expect(placed(fonts)).not.toContain("a");
    });

    it("grows and repacks when the glyphs in use no longer fit", () => {
        const fonts = atlas(64, 128);
        for (const char of "abcd") fonts.acquire(char);
        fonts.consumePixels();

        fonts.acquire("e");

        expect(fonts.size).toBe(128);
        expect(fonts.canvas.width).toBe(128);
        expect(placed(fonts)).toEqual(["a", "b", "c", "d", "e"]);
        expect(fonts.consumePixels()).toEqual({ kind: "all" });
        expect(fonts.consumePlacements()).toEqual({ kind: "all" });
    });

    it("warns once per glyph it draws blank", () => {
        const warn = vi.spyOn(Logger.get("text-render-store"), "warn");
        const fonts = atlas();
        for (const char of "abcd") fonts.acquire(char);
        warn.mockClear();

        fonts.acquire("e");
        fonts.acquire("e");

        expect(warn).toHaveBeenCalledTimes(1);
    });

    it("keeps a glyph counted when a repack cannot place it", () => {
        const fonts = atlas();
        for (const char of "abcde") fonts.acquire(char);
        fonts.release("a");
        fonts.acquire("f");
        expect(fonts.placement("f")).toBeUndefined();

        fonts.acquire("f");
        fonts.release("f");
        fonts.release("b");
        fonts.acquire("g");

        // Still in use after the first repack left it blank, so the second one places it.
        expect(fonts.placement("f")).toBeDefined();
    });

    it("does not re-measure a blank glyph until something could make room", () => {
        const measure = vi.spyOn(FixedRenderer.prototype, "measure");
        const fonts = atlas();
        for (const char of "abcde") fonts.acquire(char);
        measure.mockClear();

        fonts.acquire("e");
        expect(measure).not.toHaveBeenCalled();

        fonts.release("a");
        fonts.acquire("e");
        expect(fonts.placement("e")).toBeDefined();
        measure.mockRestore();
    });
});
