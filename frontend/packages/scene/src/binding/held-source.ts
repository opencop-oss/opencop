// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ObjectRef } from "./ref-codec";
import type { RenderSource, RenderSourceEvent } from "./RenderPipeline";

/** A {@link RenderSource} of at most one object, which its owner sets. */
export interface HeldSource<T extends { readonly key: string }> extends RenderSource<T> {
    /**
     * Hold `next`, or nothing for `null`: announces `add` for a first object, `remove` for one
     * dropped, and `update` for one still held. An object still held is always announced, even
     * the same one, because its owner may have changed it in place.
     */
    set(next: T | null): void;
}

/** A {@link HeldSource} whose objects' refs carry `type`, the store id its pipeline draws under. */
export function heldSource<T extends { readonly key: string }>(type: string): HeldSource<T> {
    let current: T | null = null;
    const listeners: Record<RenderSourceEvent, Set<(objects: T[]) => void>> = {
        add: new Set(),
        update: new Set(),
        remove: new Set(),
    };
    const emit = (event: RenderSourceEvent, object: T) =>
        listeners[event].forEach((listener) => listener([object]));
    return {
        getAll: () => (current ? [current] : []),
        ref: (object): ObjectRef => ({ type, key: object.key }),
        on: (event, listener) => void listeners[event].add(listener),
        off: (event, listener) => void listeners[event].delete(listener),
        set(next) {
            const prev = current;
            current = next;
            if (prev && !next) emit("remove", prev);
            else if (!prev && next) emit("add", next);
            else if (next) emit("update", next);
        },
    };
}
