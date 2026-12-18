// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { notFound, render, renderPreview } from "./render";

const UNIT = "11031000001211000000"; // friendly infantry
const LINE_OF_CONTACT = "11032500001402000000";

// Single icons, previews and Not Found are `@opencop/mil-std-core`'s; these pin what this
// plugin adds on top: 2525C codes are converted first, and a multipoint code is refused.
describe("render, lookup form", () => {
    it("draws a unit, keyed by the SIDC", () => {
        expect(render({ sidc: UNIT }).source.id).toBe(UNIT);
        expect(renderPreview(UNIT)).toMatch(/^data:image\/svg\+xml/);
    });

    it("draws a 2525C code from a TAK track, lowercase as the backend sends it", () => {
        expect(render({ sidc: "sfgpuci--------" }).source.id).toBe("sfgpuci--------");
        expect(render({ sidc: "sfgpimfp--h----" }).source.id).toBe("sfgpimfp--h----"); // an installation
        expect(render({ sidc: "sf-------------" }).source).toEqual(notFound()); // unconvertible
        expect(render({ sidc: "SFGPUCI---" }).source.id).toBe("SFGPUCI---"); // short form, padded
    });

    it("draws a 2525C code whose 2525D conversion has no symbol, when milsymbol has it", () => {
        // Unknown battle dimension (`a-f-Z`) converts to symbol set 00, which has no symbols;
        // milsymbol draws it as the 2525C unknown-dimension frame.
        expect(render({ sidc: "sfzp-----------" }).source.id).toBe("sfzp-----------");
    });

    it("draws the 2525B-only and unconvertible codes TAK sends", () => {
        for (const sidc of ["sfsp-----------", "sfup-----------", "sfgpucr--------"]) {
            expect(render({ sidc }).source).not.toEqual(notFound());
        }
    });

    it("draws the Not Found marker for a header and an unknown code", () => {
        expect(render({ sidc: "11032500001100000000" }).source).toEqual(notFound());
        expect(render({ sidc: "11032599999999990000" }).source).toEqual(notFound());
    });

    it("throws for a multipoint code, which needs control points", () => {
        expect(() => render({ sidc: LINE_OF_CONTACT })).toThrow(/multipoint/);
    });
});
