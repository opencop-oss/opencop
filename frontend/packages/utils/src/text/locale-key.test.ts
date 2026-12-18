// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { labelToLocaleKey } from "./locale-key";

describe("labelToLocaleKey", () => {
    it.each([
        ["Action Point (General)", "actionPointGeneral"],
        ["Neutralized Mine, Bottom", "neutralizedMineBottom"],
        ["NATO Supply Class III", "natoSupplyClassIii"],
        // Case changes and digits inside a word do not split it, unlike lodash camelCase.
        ["MedEvac", "medevac"],
        ["Rearm, Refuel and Resupply Point (R3P)", "rearmRefuelAndResupplyPointR3p"],
        ["ASW Helo - SH-60R", "aswHeloSh60r"],
        ["  ", ""],
    ])("%j → %j", (label, key) => {
        expect(labelToLocaleKey(label)).toBe(key);
    });
});
