// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Moves the boundary after `order[boundary]` by `delta` px over a stack of section heights. The
 * nearest section on the growing side takes the height; the other side gives it up nearest-first,
 * each down to `min`, so a drag pushes through a section already at its minimum. Returns the new
 * heights, or `null` when nothing can move.
 */
export function cascadeResize(
    heights: Record<string, number>,
    order: string[],
    boundary: number,
    delta: number,
    min: number,
): Record<string, number> | null {
    const above = order.slice(0, boundary + 1).reverse();
    const below = order.slice(boundary + 1);
    const [grower, givers] = delta > 0 ? [above[0], below] : [below[0], above];
    if (grower === undefined || delta === 0) return null;

    const next = { ...heights };
    let remaining = Math.abs(delta);
    let applied = 0;
    for (const id of givers) {
        if (remaining <= 0) break;
        const take = Math.min(Math.max(0, next[id] - min), remaining);
        next[id] -= take;
        remaining -= take;
        applied += take;
    }
    if (applied <= 0) return null;
    next[grower] += applied;
    return next;
}
