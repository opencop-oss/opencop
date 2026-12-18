// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Resolves on a later macrotask, so the browser paints and handles input before the caller
 * goes on: `scheduler.yield()` where the browser has it, else `setTimeout(0)`. A microtask is
 * not enough: it runs before the browser gets a turn.
 */
export function nextTask(): Promise<void> {
    const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
    if (scheduler?.yield) return scheduler.yield();
    return new Promise((resolve) => setTimeout(resolve, 0));
}
