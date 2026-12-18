// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { matchesSearch } from "./search";

describe("matchesSearch", () => {
    it("matches a substring regardless of case", () => {
        expect(matchesSearch("Downtown Perimeter", "TOWN")).toBe(true);
        expect(matchesSearch("Downtown Perimeter", "harbor")).toBe(false);
    });

    it("treats an empty or blank term as matching everything", () => {
        expect(matchesSearch("Alps", "")).toBe(true);
        expect(matchesSearch("Alps", "   ")).toBe(true);
    });

    it("ignores whitespace around the term", () => {
        expect(matchesSearch("Alps", "  alp ")).toBe(true);
    });
});
