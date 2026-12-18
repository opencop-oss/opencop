// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * A bounded cache that evicts the least recently used entry. `get` and `set` both count as a
 * use; once a `set` takes the size past `max`, the entry used longest ago is dropped.
 */
export class LRU<K, V> {
    private readonly map = new Map<K, V>();
    private readonly max: number;

    /** @throws RangeError when `max` is not a positive integer. */
    constructor(max: number) {
        if (!Number.isInteger(max) || max < 1) {
            throw new RangeError(`LRU max must be a positive integer; got ${max}`);
        }
        this.max = max;
    }

    get(key: K): V | undefined {
        if (!this.map.has(key)) return undefined;
        const v = this.map.get(key) as V;
        // Re-insert: a Map iterates in insertion order, so the first key is the least recent.
        this.map.delete(key);
        this.map.set(key, v);
        return v;
    }

    set(key: K, value: V): void {
        if (this.map.has(key)) this.map.delete(key);
        this.map.set(key, value);
        if (this.map.size > this.max) {
            const oldest = this.map.keys().next();
            if (!oldest.done) this.map.delete(oldest.value);
        }
    }

    clear(): void {
        this.map.clear();
    }
}
