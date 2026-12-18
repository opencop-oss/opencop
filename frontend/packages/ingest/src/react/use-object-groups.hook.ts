// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useMemo, useRef, useSyncExternalStore } from "react";
import type { ObjectGroupActions, ObjectGroupsStatus } from "../ObjectGroupStore";
import type { ObjectGroup } from "../object-group.util";
import { useIngestContext } from "./IngestContext";

const NO_GROUPS: readonly ObjectGroup[] = [];

/** What {@link useObjectGroupsOf} built its last map from, so it can tell when that is stale. */
interface HeldGroups {
    ids: readonly string[];
    held: readonly (readonly ObjectGroup[] | undefined)[];
    map: ReadonlyMap<string, readonly ObjectGroup[]>;
}

interface ObjectGroupsView {
    /**
     * What the groups are in, in this order of precedence: `denied` (the server refused the
     * subscription; no groups), `failed` (it ended it; the held groups are stale), `refreshing`
     * (groups are held and a new snapshot is awaited), `live`, and `waiting` until the first
     * snapshot. See {@link ObjectGroupsStatus}.
     */
    status: ObjectGroupsStatus;
    /**
     * Sorted by name, then key. Empty while `waiting` or `denied`; the held groups while
     * `refreshing` or `failed`, which are stale.
     */
    groups: readonly ObjectGroup[];
}

/**
 * A source's Object Groups. The server sends one snapshot per subscription, so a view that
 * mounts after it reads what the store has held since, and never asks for another. The view
 * follows the groups and the status, not the revision: a frame none of whose operations changes
 * a group does not render it again.
 */
export function useObjectGroups(sourceId: string): ObjectGroupsView {
    const { objectGroups } = useIngestContext();
    const subscribe = useCallback(
        (onChange: () => void) => objectGroups.subscribe(onChange),
        [objectGroups],
    );
    const groups = useSyncExternalStore(subscribe, () => objectGroups.get(sourceId)?.groups);
    const status = useSyncExternalStore(subscribe, () => objectGroups.getStatus(sourceId));

    return useMemo(() => ({ status, groups: groups ?? NO_GROUPS }), [status, groups]);
}

/**
 * The groups of several sources at once, for a view that acts on all of them. Only a source that
 * holds at least one group is listed, in the order of `sourceIds`; the status is not part of it
 * (see {@link useObjectGroups} for that). Like {@link useObjectGroups}, the component follows the
 * groups, not the store's notifications: the returned map keeps its identity until a listed
 * source's groups change or `sourceIds` changes, so a notification about another source, a
 * status change or a frame that changes no group does not render it again. A source whose groups
 * did not change keeps its array.
 */
export function useObjectGroupsOf(
    sourceIds: readonly string[],
): ReadonlyMap<string, readonly ObjectGroup[]> {
    const { objectGroups } = useIngestContext();
    const subscribe = useCallback(
        (onChange: () => void) => objectGroups.subscribe(onChange),
        [objectGroups],
    );
    const lastRef = useRef<HeldGroups | null>(null);

    // `useSyncExternalStore` renders again only when the snapshot is a different value, so the
    // same map is returned until what it was built from has changed.
    const getSnapshot = () => {
        const held = sourceIds.map((sourceId) => objectGroups.get(sourceId)?.groups);
        const previous = lastRef.current;
        if (
            previous &&
            previous.ids.length === sourceIds.length &&
            previous.ids.every((id, i) => id === sourceIds[i]) &&
            previous.held.every((groups, i) => groups === held[i])
        ) {
            return previous.map;
        }

        const map = new Map<string, readonly ObjectGroup[]>();
        sourceIds.forEach((sourceId, i) => {
            const groups = held[i];
            if (groups && groups.length > 0) map.set(sourceId, groups);
        });
        lastRef.current = { ids: [...sourceIds], held, map };
        return map;
    };

    return useSyncExternalStore(subscribe, getSnapshot);
}

/** The write handle for the source that owns a topic; it is stable. Views read with {@link useObjectGroups}. */
export function useObjectGroupActions(): ObjectGroupActions {
    const { objectGroups } = useIngestContext();
    return useMemo(
        () => ({
            replace: objectGroups.replace.bind(objectGroups),
            awaitSnapshot: objectGroups.awaitSnapshot.bind(objectGroups),
            markFailed: objectGroups.markFailed.bind(objectGroups),
            markDenied: objectGroups.markDenied.bind(objectGroups),
            apply: objectGroups.apply.bind(objectGroups),
        }),
        [objectGroups],
    );
}
