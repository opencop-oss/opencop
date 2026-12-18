// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_TREE_SEARCH } from "./searchable-tree.util";
import { useDebouncedTreeSearch } from "./use-debounced-tree-search.hook";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useDebouncedTreeSearch", () => {
    it("shows each keystroke at once and filters once the typing pauses", () => {
        const { result } = renderHook(() => useDebouncedTreeSearch(150));

        act(() => result.current.change({ ...EMPTY_TREE_SEARCH, filter: "arm" }));
        act(() => vi.advanceTimersByTime(100));
        act(() => result.current.change({ ...EMPTY_TREE_SEARCH, filter: "armo" }));
        expect(result.current.search.filter).toBe("armo");
        expect(result.current.filter).toBe("");

        act(() => vi.advanceTimersByTime(149));
        expect(result.current.filter).toBe("");
        act(() => vi.advanceTimersByTime(1));
        expect(result.current.filter).toBe("armo");
    });

    it("applies a cleared search at once", () => {
        const { result } = renderHook(() => useDebouncedTreeSearch(150));
        act(() => result.current.change({ ...EMPTY_TREE_SEARCH, filter: "arm" }));
        act(() => vi.advanceTimersByTime(150));
        expect(result.current.filter).toBe("arm");

        act(() => result.current.change(EMPTY_TREE_SEARCH));
        expect(result.current.filter).toBe("");
    });

    it("keeps the match options without debouncing them", () => {
        const { result } = renderHook(() => useDebouncedTreeSearch());
        act(() => result.current.change({ filter: "", matchFolders: false, matchItems: true }));
        expect(result.current.search.matchFolders).toBe(false);
    });
});
