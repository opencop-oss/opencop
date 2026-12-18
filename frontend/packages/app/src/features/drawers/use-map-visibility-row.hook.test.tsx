// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { renderHook } from "~/test";
import { describe, expect, it } from "vitest";
import { useMapVisibilityRow } from "./use-map-visibility-row.hook";

describe("useMapVisibilityRow", () => {
    it("reads a visible entity as Visible", () => {
        const { result } = renderHook(() => useMapVisibilityRow(true));

        expect(result.current.value).toBe("Visible");
    });

    it("reads a hidden entity as Hidden", () => {
        const { result } = renderHook(() => useMapVisibilityRow(false));

        expect(result.current.value).toBe("Hidden");
    });
});
