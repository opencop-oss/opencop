// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { chunk } from "lodash";
import { nextTask } from "./next-task";

export interface InBatchesOptions<T> {
    /** How many items one batch holds. */
    readonly size: number;
    /** Runs one batch. */
    readonly each: (batch: readonly T[]) => void;
    /**
     * Whether the run is still wanted, asked before each batch; the run stops at the first
     * `false`. A newer run of the same work, or the owner's disposal, ends an older run this way.
     */
    readonly isCurrent?: () => boolean;
    /** Waits between batches; {@link nextTask} by default. */
    readonly yieldBetween?: () => Promise<void>;
}

/**
 * Runs `each` over `items` a batch at a time, waiting between batches so the browser paints and
 * handles input. The first batch runs before this returns; the promise settles after the last
 * batch, or when the run stops.
 */
export async function inBatches<T>(
    items: readonly T[],
    { size, each, isCurrent = () => true, yieldBetween = nextTask }: InBatchesOptions<T>,
): Promise<void> {
    for (const [index, batch] of chunk(items, size).entries()) {
        if (index > 0) await yieldBetween();
        if (!isCurrent()) return;
        each(batch);
    }
}
