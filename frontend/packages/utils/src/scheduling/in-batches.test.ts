// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { inBatches } from "./in-batches";

/** A wait between batches that the test releases by hand. */
function gate() {
    const waiting: (() => void)[] = [];
    return {
        yieldBetween: () => new Promise<void>((resolve) => waiting.push(resolve)),
        release: async () => {
            waiting.splice(0).forEach((resolve) => resolve());
            await Promise.resolve();
        },
    };
}

describe("inBatches", () => {
    it("runs the first batch before it returns and each later one after a wait", async () => {
        const { yieldBetween, release } = gate();
        const seen: number[][] = [];

        const done = inBatches([1, 2, 3, 4, 5], {
            size: 2,
            each: (b) => seen.push([...b]),
            yieldBetween,
        });
        expect(seen).toEqual([[1, 2]]);

        await release();
        expect(seen).toEqual([
            [1, 2],
            [3, 4],
        ]);

        await release();
        await done;
        expect(seen).toEqual([[1, 2], [3, 4], [5]]);
    });

    it("stops before the next batch once the run is no longer current", async () => {
        const { yieldBetween, release } = gate();
        const seen: number[][] = [];
        let current = true;

        const done = inBatches([1, 2, 3], {
            size: 1,
            each: (b) => seen.push([...b]),
            isCurrent: () => current,
            yieldBetween,
        });
        current = false;
        await release();
        await done;

        expect(seen).toEqual([[1]]);
    });

    it("runs nothing for no items", async () => {
        const seen: number[][] = [];
        await inBatches([], { size: 2, each: (b) => seen.push([...b]) });
        expect(seen).toEqual([]);
    });
});
