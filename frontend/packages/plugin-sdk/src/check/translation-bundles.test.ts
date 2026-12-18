// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { findBundleGaps } from "./translation-bundles.ts";

describe("findBundleGaps", () => {
    it("compares plural forms by base key, so a locale with fewer forms is complete", () => {
        const en = { count_one: "{{count}} item", count_other: "{{count}} items" };
        const ja = { count_other: "{{count}} 件" };

        expect(findBundleGaps("en", { en, ja })).toEqual([]);
    });

    it("reports a plural key a locale lacks under the primary's form", () => {
        const en = { count_one: "{{count}} item", count_other: "{{count}} items" };

        expect(findBundleGaps("en", { en, fr: {} })).toEqual([
            { locale: "fr", key: "count_other", reason: "missing" },
        ]);
    });

    it("treats a key ending like a plural form as an ordinary key when there is no _other form", () => {
        const en = { step_one: "First step" };

        expect(findBundleGaps("en", { en, fr: { step: "Étape" } })).toEqual([
            { locale: "fr", key: "step_one", reason: "missing" },
        ]);
    });
});
