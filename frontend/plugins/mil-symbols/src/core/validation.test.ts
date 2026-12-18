// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { validateForSymbol } from "./validation";

const UNIT = "11031000001211000000";
const ACTION_POINT = "11032500001301000000";
const WEATHER_POINT = "11034500001101000000";
const LINE_OF_CONTACT = "11032500001402000000";
const HEADER = "11032500001100000000";
const UNKNOWN = "11032599999999990000";

const NOT_FOUND = { ok: false, kind: "not-found" };

describe("validateForSymbol", () => {
    it.each([
        ["a unit", UNIT],
        ["an Action Point", ACTION_POINT],
        ["a weather point", WEATHER_POINT],
    ])("accepts %s", (_, sidc) => {
        expect(validateForSymbol(sidc)).toEqual({ ok: true });
    });

    it.each([
        ["a line of contact", LINE_OF_CONTACT],
        ["a catalog header", HEADER],
        ["an unknown code", UNKNOWN],
    ])("reports %s as not found, never as another tool's", (_, sidc) => {
        expect(validateForSymbol(sidc)).toEqual(NOT_FOUND);
    });

    it("reports a malformed code as invalid", () => {
        expect(validateForSymbol("123")).toEqual({ ok: false, kind: "invalid" });
        expect(validateForSymbol("1103100000121100000x")).toEqual({ ok: false, kind: "invalid" });
    });
});
