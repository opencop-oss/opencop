// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { COMMON_UNITS_PER_METER, textAngle } from "./TextBoxElementMapper";

describe("COMMON_UNITS_PER_METER", () => {
    /**
     * The repo carries two Web Mercator conventions: deck's 512-pixel tile, and
     * the 256-pixel one behind `getMapScale`'s OGC scale denominator in
     * `@opencop/layers`. They differ by a factor of two, and only the 512 one
     * matches what is drawn — picking the other would draw every textbox's
     * content at half size while every ratio-based test still passed.
     */
    it("uses deck's 512-pixel tile, not the 256 of the OGC scale denominator", () => {
        // One common unit covers the equator's circumference over 512.
        expect(1 / COMMON_UNITS_PER_METER).toBeCloseTo(40_075_016.686 / 512, 1);
        expect(1 / COMMON_UNITS_PER_METER).not.toBeCloseTo(40_075_016.686 / 256, 1);
    });
});

describe("textAngle", () => {
    it("lays text along an eastward first edge at zero", () => {
        expect(textAngle([0, 0, 0.02, 0, 0.02, 0.01, 0, 0.01])).toBeCloseTo(0, 6);
    });

    it("turns with the box past a quarter turn instead of flipping upright", () => {
        expect(Math.abs(textAngle([0.02, 0.01, 0, 0.01, 0, 0, 0.02, 0]))).toBeCloseTo(180, 6);
    });
});
