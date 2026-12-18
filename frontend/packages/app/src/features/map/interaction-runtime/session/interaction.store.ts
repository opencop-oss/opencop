// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The interaction session store — the ONE machine behind map tools, measure,
 * lasso, and ambient selection.
 *
 * State only; the session SHAPES live in `session.ts` (host-internal, pure).
 * All domain-lifecycle writes (create/place/transfer/delete the in-flight
 * element and its store draft) happen in the named commands in
 * `commands.ts`, executed synchronously, under the session's custody of the
 * element when the tool has one (`custody.ts`). React effects subscribe and
 * release; nothing in a React cleanup may destroy domain state.
 *
 * One store per runtime (`RuntimeState.store`), handed to its readers: React reads
 * it with `useInteraction` under the runtime's provider, other code is handed the
 * runtime. Deliberately NOT packaged: plugins read the session through their
 * tool's scoped session, never this store.
 */
import { useStore } from "zustand";
import type { RuntimeState } from "../state";
import { useInteractionRuntime } from "../RuntimeContext";
import type { EditSub, IdleSession, Session } from "./session";

export {
    bindingKey,
    isCustodyDraw,
    isCustodyEdit,
    isInFlight,
    sessionDraft,
    type Draft,
    type DrawSession,
    type EditSession,
    type EditSub,
    type IdleSession,
    type Session,
} from "./session";
export interface InteractionState {
    readonly session: Session;
    /**
     * Mutable-Element fence: bumped on every geometry mutation of a session
     * element. Any selector that renders session geometry selects `rev` too.
     */
    readonly rev: number;
}

export const IDLE: IdleSession = { kind: "idle" };

const NO_SUB: EditSub = { hotspot: null, dragging: null };

/** The state a runtime starts in: idle, no geometry change seen. */
export const INITIAL_INTERACTION_STATE: InteractionState = {
    session: IDLE,
    rev: 0,
};

/** Subscribe a component to a slice of the interaction state of the runtime it renders under. */
export function useInteraction<T>(selector: (state: InteractionState) => T): T {
    return useStore(useInteractionRuntime().store, selector);
}

/** Synchronous snapshot for non-React readers (the runtime, `MapManager`). */
export function getInteractionState(rt: RuntimeState): InteractionState {
    return rt.store.getState();
}

/** Change notification for non-React readers; returns the unsubscribe. */
export function subscribeInteraction(
    rt: RuntimeState,
    listener: (state: InteractionState, previous: InteractionState) => void,
): () => void {
    return rt.store.subscribe(listener);
}

/**
 * The store's writers. `commands.ts` is the only production importer and
 * `~/test/interaction` the only test-side one — enforced by the
 * `no-restricted-syntax` rule in `eslint.config.js`, pinned by
 * `eslint.boundaries.test.ts`. Everything else reads.
 */
export function setSession(rt: RuntimeState, session: Session): void {
    rt.store.setState({ session });
}

/** Bump the mutable-element fence after a session element's geometry changed. */
export function bumpRev(rt: RuntimeState): void {
    rt.store.setState((s) => ({ rev: s.rev + 1 }));
}

/** Fresh edit substate. */
export function emptySub(): EditSub {
    return NO_SUB;
}

/** The runtime's next epoch: monotonic, so a (kind, epoch) pair never repeats. */
export function nextEpoch(rt: RuntimeState): number {
    rt.epoch += 1;
    return rt.epoch;
}
