// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { symbolFields } from "./editor-fields.util";

describe("symbolFields", () => {
    it("offers echelon, HQ, task force, feint/dummy and condition for a unit", () => {
        expect(symbolFields("11031000001211000000")).toEqual({
            amplifier: true,
            feintDummy: true,
            headquarters: true,
            taskForce: true,
            condition: true,
        });
    });

    it("offers a mobility amplifier but no HQ or task force for equipment", () => {
        expect(symbolFields("11031500001202000000")).toMatchObject({
            amplifier: true,
            headquarters: false,
            taskForce: false,
        });
    });

    it("offers the towed-array amplifier for a subsurface unit", () => {
        expect(symbolFields("11033500001100000000").amplifier).toBe(true);
    });

    it.each([
        ["an Action Point", "11032500001301000000"],
        ["a weather point", "11034500001101000000"],
    ])("offers none of them for %s", (_, sidc) => {
        expect(symbolFields(sidc)).toEqual({
            amplifier: false,
            feintDummy: false,
            headquarters: false,
            taskForce: false,
            condition: false,
        });
    });
});
