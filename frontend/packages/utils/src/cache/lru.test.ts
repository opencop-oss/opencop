// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { LRU } from "./lru";

describe("LRU", () => {
    it("drops the least recently used entry when full", () => {
        const cache = new LRU<string, number>(2);
        cache.set("a", 1);
        cache.set("b", 2);
        cache.set("c", 3);
        expect(cache.get("a")).toBeUndefined();
        expect(cache.get("b")).toBe(2);
        expect(cache.get("c")).toBe(3);
    });

    it("counts a get as a use", () => {
        const cache = new LRU<string, number>(2);
        cache.set("a", 1);
        cache.set("b", 2);
        cache.get("a");
        cache.set("c", 3);
        expect(cache.get("a")).toBe(1);
        expect(cache.get("b")).toBeUndefined();
    });

    it("counts a set of an existing key as a use, and replaces its value", () => {
        const cache = new LRU<string, number>(2);
        cache.set("a", 1);
        cache.set("b", 2);
        cache.set("a", 10);
        cache.set("c", 3);
        expect(cache.get("a")).toBe(10);
        expect(cache.get("b")).toBeUndefined();
    });

    it("keeps an undefined value apart from a missing key", () => {
        const cache = new LRU<string, number | undefined>(2);
        cache.set("a", undefined);
        cache.set("b", 2);
        cache.get("a");
        cache.set("c", 3);
        expect(cache.get("b")).toBeUndefined();
        expect(cache.get("c")).toBe(3);
    });

    it("empties on clear", () => {
        const cache = new LRU<string, number>(2);
        cache.set("a", 1);
        cache.clear();
        expect(cache.get("a")).toBeUndefined();
    });

    it.each([0, -1, 1.5, Number.NaN])("refuses a max of %s", (max) => {
        expect(() => new LRU(max)).toThrow(RangeError);
    });
});
