// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { resolveStandard, symbolCapable, symbolEditable } from "./capability";

const UNIT = "11031000001211000000";
const ACTION_POINT = "11032500001301000000";
const CHECKPOINT = "11032500001303000000";
const WEATHER_POINT = "11034500001101000000";
const OCEAN_POINT = "11034600001101010000"; // Many Icebergs
const LINE_OF_CONTACT = "11032500001402000000";
const WIND_PLOT = "11034500001402000000";
const HEADER = "11032500001100000000"; // Command and Control Lines
const UNKNOWN = "11032599999999990000";
/** Cyberspace: in 2525D change 1, absent from APP-6D. */
const CYBER_10 = "10036000001101000000";

// The `10` → `11` fallback and the row facts are `@opencop/mil-std-core`'s; this plugin adds
// the 2525C conversion before the lookup.
describe("resolveStandard", () => {
    it("converts a 2525C code to its 2525D equivalent first", () => {
        expect(resolveStandard("sfgpuci--------")?.code.slice(0, 20)).toBe(UNIT);
    });
});

describe("symbolCapable", () => {
    it.each([
        ["a unit", UNIT],
        ["an Action Point", ACTION_POINT],
        ["a Checkpoint", CHECKPOINT],
        ["an atmospheric weather point", WEATHER_POINT],
        ["an oceanographic weather point", OCEAN_POINT],
        ["a 2525D-only code stored as 10", CYBER_10],
        ["a TAK 2525C code", "sfgpuci--------"],
        ["a 2525B-only TAK code milsymbol draws", "sfsp-----------"],
        ["a 2525C subsurface code with no 2525D row", "sfup-----------"],
        ["a version 12 unit", "12031000001211000000"],
    ])("accepts %s", (_, sidc) => {
        expect(symbolCapable(sidc)).toBe(true);
    });

    it.each([
        ["a line of contact", LINE_OF_CONTACT],
        ["Wind Plot, which needs two points", WIND_PLOT],
        ["a catalog header", HEADER],
        ["an unknown code", UNKNOWN],
        [
            "a 2525C bridge or gap: multipoint in 2525D, though milsymbol accepts it",
            "GFMPBCB--------",
        ],
        ["a code neither library has", "sfgpzzzzzz-----"],
    ])("rejects %s", (_, sidc) => {
        expect(symbolCapable(sidc)).toBe(false);
    });
});

// The editor's catalog, modifiers and fields come from the standard's table, so the tool edits
// only codes with a row there; it draws more (codes only milsymbol knows).
describe("symbolEditable", () => {
    it.each([
        ["a unit", UNIT],
        ["an Action Point", ACTION_POINT],
        ["a 2525D-only code stored as 10", CYBER_10],
    ])("is true for %s", (_, sidc) => {
        expect(symbolEditable(sidc)).toBe(true);
    });

    it.each([
        ["a version 12 unit, which mil-sym-ts has no table for", "12031000001211000000"],
        ["a numeric code only milsymbol knows", "11030100001101060000"],
        ["a code the tool does not draw", LINE_OF_CONTACT],
    ])("is false for %s", (_, sidc) => {
        expect(symbolEditable(sidc)).toBe(false);
    });

    it("leaves a version 12 unit drawable, though not editable", () => {
        expect(symbolCapable("12031000001211000000")).toBe(true);
    });
});
