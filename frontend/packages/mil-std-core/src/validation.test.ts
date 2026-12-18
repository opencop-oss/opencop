// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { validateCode } from "./validation";

const UNIT = "11031000001211000000";

describe("validateCode", () => {
    it("refuses a code that is not 20 digits without asking the tool", () => {
        let asked = false;
        const accepts = () => (asked = true);

        expect(validateCode("1103", accepts)).toEqual({ ok: false, kind: "invalid" });
        expect(asked).toBe(false);
    });

    it("answers with the tool's rule for a well-formed code", () => {
        expect(validateCode(UNIT, () => true)).toEqual({ ok: true });
        expect(validateCode(UNIT, () => false)).toEqual({ ok: false, kind: "not-found" });
    });
});
