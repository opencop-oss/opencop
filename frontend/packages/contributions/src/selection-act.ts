// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * What the map's selection just did: an element was selected (even the one already
 * selected), or the selection was dismissed (an empty-map click, a clear, the map torn
 * down). An act, not a state: a subject that keeps a selection of its own clears it on
 * every act, so one thing is selected on the map at a time. It names no element: a listener
 * that needs one reads it from the host when that need has a consumer.
 */
export type SelectionAct = { readonly kind: "selected" } | { readonly kind: "dismissed" };

/** The host's stream of selection acts, which a host hands `createHost`. */
export interface SelectionActs {
    /** Called on every act; returns the unsubscribe. */
    subscribe(listener: (act: SelectionAct) => void): () => void;
}

/** In-memory {@link SelectionActs} a test drives: `emit` reaches every listener. */
export interface InMemorySelectionActs extends SelectionActs {
    emit(act: SelectionAct): void;
}

/** Selection acts held in memory, for a host with no map (a test host). */
export function createSelectionActs(): InMemorySelectionActs {
    const listeners = new Set<(act: SelectionAct) => void>();
    return {
        subscribe(listener) {
            listeners.add(listener);
            return () => void listeners.delete(listener);
        },
        emit: (act) => [...listeners].forEach((listener) => listener(act)),
    };
}
