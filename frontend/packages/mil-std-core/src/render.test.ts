// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it } from "vitest";
import { createStandard } from "./mil-sym-ts";
import { createRouter } from "./route";
import { createIconRenderer } from "./render";
import { ACTION_POINT, FRIEND_INFANTRY, HEADER, LINE_OF_CONTACT, UNKNOWN } from "./test-fixtures";

/** A known row with no glyph of its own: drawn as its bare frame. */
const UNSPECIFIED_UNIT = "11031000000000000000";

let renderer = createIconRenderer(createRouter(createStandard()));
beforeEach(() => {
    renderer = createIconRenderer(createRouter(createStandard()));
});

describe("renderPreview", () => {
    it("returns an SVG data URI for a known code, the same string across calls", () => {
        const url = renderer.renderPreview(FRIEND_INFANTRY);

        expect(url).toMatch(/^data:image\/svg\+xml/);
        expect(renderer.renderPreview(FRIEND_INFANTRY)).toBe(url);
    });

    it("previews a multipoint graphic as the library's small glyph", () => {
        expect(renderer.renderPreview(LINE_OF_CONTACT)).toMatch(/^data:image\/svg\+xml/);
    });

    it("is null for an unknown code or a header, so the caller draws Not Found", () => {
        expect(renderer.renderPreview(UNKNOWN)).toBeNull();
        expect(renderer.renderPreview(HEADER)).toBeNull();
        expect(renderer.notFoundPreview()).toMatch(/^data:image\/svg\+xml/);
    });

    it("returns the same Not Found icon each time, as the atlas expects", () => {
        expect(renderer.notFound()).toBe(renderer.notFound());
    });
});

describe("mapIcon", () => {
    it("draws a unit with its anchor, keyed by the code", () => {
        const icon = renderer.mapIcon(FRIEND_INFANTRY);

        expect(icon.id).toBe(FRIEND_INFANTRY);
        expect(icon.url).toMatch(/^data:image\/svg\+xml/);
        expect(icon.anchorX).toBeGreaterThan(0);
        expect(icon.anchorY).toBeGreaterThan(0);
    });

    it("renders at the atlas frame size", () => {
        expect(renderer.mapIcon(FRIEND_INFANTRY).width).toBeCloseTo(64, 0);
    });

    it("anchors a control-measure point at its tip, inside the stroke padding", () => {
        const icon = renderer.mapIcon(ACTION_POINT);
        const belowAnchor = icon.height - (icon.anchorY ?? Number.NaN);

        expect(belowAnchor).toBeGreaterThanOrEqual(0);
        expect(belowAnchor).toBeLessThan(3);
    });

    it("draws a known row with no glyph as its bare frame, not Not Found", () => {
        expect(renderer.mapIcon(UNSPECIFIED_UNIT).id).toBe(UNSPECIFIED_UNIT);
    });

    it("draws the Not Found marker for an unknown code, a header and an empty code", () => {
        for (const sidc of [UNKNOWN, HEADER, ""]) {
            expect(renderer.mapIcon(sidc)).toEqual(renderer.notFound());
        }
    });

    it("returns the same object for the same code", () => {
        expect(renderer.mapIcon(FRIEND_INFANTRY)).toBe(renderer.mapIcon(FRIEND_INFANTRY));
    });
});
