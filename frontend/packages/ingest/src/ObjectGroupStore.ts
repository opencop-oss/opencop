// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    applyObjectGroupOperations,
    type DecodedObjectGroupsChanges,
} from "./object-group-changes.util";
import type { ObjectGroupsState } from "./object-group.util";

type SourceId = string;

/**
 * What a source's Object Groups are in.
 *
 * - `waiting`: no snapshot is held.
 * - `live`: a snapshot is held and the changes since are applied.
 * - `refreshing`: groups are held and a new snapshot is awaited, so they may be out of date.
 * - `failed`: the server ended the source's subscription. Held groups stay readable, but nothing
 *   updates them until a snapshot replaces them.
 * - `denied`: the server refused the subscription. Nothing is held.
 */
export type ObjectGroupsStatus = "waiting" | "live" | "refreshing" | "failed" | "denied";

/**
 * What {@link ObjectGroupStore.apply} did with a changes frame.
 *
 * - `applied`: the frame was the next revision and its operations are now held.
 * - `ignored`: nothing is held to apply it to, so the snapshot that follows will include it, it
 *   is at or below the held revision, so what it says is already held, the source is waiting
 *   for a new snapshot, which will replace what the frame would have changed, or the server has
 *   ended or refused its subscription.
 * - `gap`: it is more than one revision ahead, so a frame between is missing and nothing was
 *   applied.
 * - `unreadable`: it is ahead of the held revision but holds an operation the client cannot
 *   read, so nothing was applied and the revision is kept.
 */
export type ObjectGroupApplyOutcome = "applied" | "ignored" | "gap" | "unreadable";

/** What a source writes to {@link ObjectGroupStore}: nothing else changes what it holds. */
export interface ObjectGroupActions {
    replace(sourceId: SourceId, state: ObjectGroupsState): void;
    awaitSnapshot(sourceId: SourceId): void;
    markFailed(sourceId: SourceId): void;
    markDenied(sourceId: SourceId): void;
    apply(sourceId: SourceId, changes: DecodedObjectGroupsChanges): ObjectGroupApplyOutcome;
}

/**
 * Domain store of each source's Object Groups. It is not React state, and its writer is the
 * source that owns the source's event topic: the server sends one snapshot per subscription,
 * so a view that starts later reads what has accumulated here instead of asking for another.
 * Notifies subscribers after each change, once per change however large it is.
 */
export class ObjectGroupStore implements ObjectGroupActions {
    private readonly bySource = new Map<SourceId, ObjectGroupsState>();
    /** Sources whose held groups are waiting to be replaced; each is also a key of `bySource`. */
    private readonly awaiting = new Set<SourceId>();
    /** Sources whose subscription the server ended (`failed`) or refused (`denied`). */
    private readonly ended = new Map<SourceId, "failed" | "denied">();
    private readonly listeners = new Set<() => void>();

    /**
     * Retrieve what is held for a source.
     *
     * @returns The state, the same instance until it is replaced or cleared, or `undefined`
     * when no snapshot has arrived or the source is `denied`.
     */
    get(sourceId: SourceId): ObjectGroupsState | undefined {
        return this.bySource.get(sourceId);
    }

    /** @returns What the source's groups are in; see {@link ObjectGroupsStatus}. */
    getStatus(sourceId: SourceId): ObjectGroupsStatus {
        const ended = this.ended.get(sourceId);
        if (ended) return ended;
        if (!this.bySource.has(sourceId)) return "waiting";
        return this.awaiting.has(sourceId) ? "refreshing" : "live";
    }

    /**
     * Replace everything held for a source with a snapshot's state. Ends a wait for one, and ends
     * a `failed` or `denied` status: a snapshot is what shows the server is serving the source.
     */
    replace(sourceId: SourceId, state: ObjectGroupsState): void {
        this.awaiting.delete(sourceId);
        this.ended.delete(sourceId);
        this.bySource.set(sourceId, state);
        this.notify();
    }

    /**
     * Mark a source's held groups as waiting for the snapshot a `SUBSCRIBE` will bring, so they
     * read `refreshing`. Until one replaces them, or the source is cleared,
     * {@link ObjectGroupStore.apply} ignores every frame for it; the groups stay readable. The
     * `SUBSCRIBE` ends a `failed` status, since the subscription is being made again, but not a
     * `denied` one: the server answers a restored `SUBSCRIBE` with another denial, and only a
     * snapshot shows access is back. Notifies when the status changes; does nothing for a
     * source that is `denied`, or that holds nothing and has not failed.
     */
    awaitSnapshot(sourceId: SourceId): void {
        if (this.ended.get(sourceId) === "denied") return;

        const wasFailed = this.ended.delete(sourceId);
        const startsWait = this.bySource.has(sourceId) && !this.awaiting.has(sourceId);
        if (startsWait) this.awaiting.add(sourceId);
        if (wasFailed || startsWait) this.notify();
    }

    /**
     * Record that the server ended the source's subscription. Held groups stay readable but are
     * no longer followed: {@link ObjectGroupStore.apply} ignores every frame until a snapshot
     * replaces them or a new `SUBSCRIBE` is made. Does nothing for a source already `failed` or
     * `denied`.
     */
    markFailed(sourceId: SourceId): void {
        if (this.ended.has(sourceId)) return;

        this.ended.set(sourceId, "failed");
        this.notify();
    }

    /**
     * Record that the server refused the source's subscription, and drop what is held: the user
     * may not see this source, so groups from before are not shown. It stays denied until a
     * snapshot replaces it or the source is cleared. Does nothing for a source already `denied`.
     */
    markDenied(sourceId: SourceId): void {
        if (this.ended.get(sourceId) === "denied") return;

        this.awaiting.delete(sourceId);
        this.bySource.delete(sourceId);
        this.ended.set(sourceId, "denied");
        this.notify();
    }

    /**
     * Apply a changes frame to what is held for a source, if it is the next one. A frame is
     * applied only when its revision is exactly one above the held revision, with every
     * operation in order and one notification for the frame. A frame is ignored while nothing is
     * held for the source, because the snapshot that follows will include it, while a new
     * snapshot is awaited, because it will replace what is held, and while the source is `failed`.
     *
     * @returns What was done, so the caller can tell why a frame was not applied.
     */
    apply(sourceId: SourceId, changes: DecodedObjectGroupsChanges): ObjectGroupApplyOutcome {
        const held = this.bySource.get(sourceId);
        if (
            !held ||
            this.awaiting.has(sourceId) ||
            this.ended.has(sourceId) ||
            changes.revision <= held.revision
        ) {
            return "ignored";
        }
        if (changes.kind === "unreadable") return "unreadable";
        if (changes.revision !== held.revision + 1) return "gap";

        this.bySource.set(sourceId, {
            revision: changes.revision,
            groups: applyObjectGroupOperations(held.groups, changes.operations),
        });
        this.notify();
        return "applied";
    }

    /**
     * Drop what is held for a source, any wait for a snapshot and any `failed` or `denied` status.
     * Does nothing when the source has none of them.
     */
    clear(sourceId: SourceId): void {
        this.awaiting.delete(sourceId);
        const held = this.bySource.delete(sourceId);
        const ended = this.ended.delete(sourceId);
        if (held || ended) this.notify();
    }

    /** @returns A function that stops the listener being called. */
    subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    private notify(): void {
        for (const listener of this.listeners) listener();
    }
}
