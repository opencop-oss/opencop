// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { isHistoryEntry } from "./history";

const ENTRY = { id: "a", sidc: "10031000001211000000", modifiers: {} };

describe("isHistoryEntry", () => {
    it("accepts an entry with or without a string label", () => {
        expect(isHistoryEntry(ENTRY)).toBe(true);
        expect(isHistoryEntry({ ...ENTRY, label: "HQ" })).toBe(true);
    });

    it("rejects an entry whose label is not a string", () => {
        expect(isHistoryEntry({ ...ENTRY, label: 7 })).toBe(false);
    });

    it("rejects an entry with a missing field", () => {
        expect(isHistoryEntry({ id: "a", sidc: ENTRY.sidc })).toBe(false);
        expect(isHistoryEntry(null)).toBe(false);
    });
});
