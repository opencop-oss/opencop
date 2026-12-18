// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { LegacyC } from "../../core";
import { hasLabelKey } from "./identity-label-keys";

describe("LABEL_KEYS", () => {
    it("labels every standard identity the picker offers: all but Pending", () => {
        const offered = LegacyC.STANDARD_IDENTITIES.filter(({ code }) => code !== "0");

        expect(offered.filter(({ localeKey }) => !hasLabelKey(localeKey))).toEqual([]);
        expect(offered.length).toBeGreaterThan(0);
    });
});
