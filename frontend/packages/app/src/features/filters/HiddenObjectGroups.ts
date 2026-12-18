// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { Element } from "@opencop/elements";
import type { ObjectGroup, ObjectGroupsStatus } from "@opencop/ingest";
import { AllExpression, type CompiledFilter } from "~/features/map-filter/compiled-filter.model";
import { useFilterPanelStore, type HiddenObjectGroup } from "./filter-panel.store";

/** The `objectId`s hidden by an Object Group, per source. Only sources with such an object are listed. */
export type HiddenObjects = ReadonlyMap<string, ReadonlySet<string>>;

export const NO_HIDDEN_OBJECTS: HiddenObjects = new Map();

/** What {@link HiddenObjectGroups} reads of the Object Group store: a source's groups, and changes to them. */
export interface ObjectGroupSource {
    get(sourceId: string): { readonly groups: readonly ObjectGroup[] } | undefined;
    /** `"live"` once the held groups are current; only then is a missing group known to be gone. */
    getStatus(sourceId: string): ObjectGroupsStatus;
    subscribe(listener: () => void): () => void;
}

/** Whether an Object Group the user hid holds the element. */
export function isHiddenByGroup(
    element: Pick<Element, "source" | "objectId">,
    hidden: HiddenObjects,
): boolean {
    return hidden.get(element.source)?.has(element.objectId) ?? false;
}

/**
 * The objects the user hid by hiding an Object Group. Hiding a group is a client-side filter: the
 * source stays subscribed and its objects stay in the element store; {@link getFilter} and
 * {@link isHiddenByGroup} are how to leave them out.
 *
 * Nothing is hidden when no group store is given. A hidden group that holds no object hides
 * nothing. A choice is held by the group's id, so a group deleted and created again under its key
 * is a new group and is not hidden, even when both happen in one changes frame or while the client
 * was away. A choice whose group a source's live groups no longer include is forgotten.
 */
export class HiddenObjectGroups {
    private readonly listeners = new Set<() => void>();
    private detach?: () => void;
    private last: HiddenObjects = NO_HIDDEN_OBJECTS;
    private filterFor: { hidden: HiddenObjects; filter: CompiledFilter | null } | null = null;
    private cache: {
        pairs: readonly HiddenObjectGroup[];
        groups: ReadonlyMap<string, readonly ObjectGroup[] | undefined>;
        value: HiddenObjects;
    } | null = null;

    private readonly objectGroups: ObjectGroupSource | undefined;

    constructor(objectGroups?: ObjectGroupSource) {
        this.objectGroups = objectGroups;
    }

    /**
     * The current hidden objects. The same instance is returned until the hide list or the groups
     * of a source the list names change, so it can be compared by reference.
     */
    get(): HiddenObjects {
        const { hiddenObjectGroups: pairs } = useFilterPanelStore.getState();
        const store = this.objectGroups;
        if (!store || pairs.length === 0) {
            if (this.cache?.value === NO_HIDDEN_OBJECTS) return NO_HIDDEN_OBJECTS;
            this.cache = { pairs, groups: new Map(), value: NO_HIDDEN_OBJECTS };
            return NO_HIDDEN_OBJECTS;
        }

        const groups = new Map<string, readonly ObjectGroup[] | undefined>();
        for (const [sourceId] of pairs) groups.set(sourceId, store.get(sourceId)?.groups);

        const cached = this.cache;
        if (
            cached &&
            cached.pairs === pairs &&
            cached.groups.size === groups.size &&
            [...groups].every(([sourceId, held]) => cached.groups.get(sourceId) === held)
        )
            return cached.value;

        const hiddenIds = new Map<string, Set<string>>();
        for (const [sourceId, groupId] of pairs) {
            const ids = hiddenIds.get(sourceId) ?? new Set<string>();
            ids.add(groupId);
            hiddenIds.set(sourceId, ids);
        }
        const value = new Map<string, ReadonlySet<string>>();
        for (const [sourceId, ids] of hiddenIds) {
            const objectIds = new Set<string>();
            for (const group of groups.get(sourceId) ?? [])
                if (ids.has(group.id))
                    for (const objectId of group.members) objectIds.add(objectId);
            if (objectIds.size > 0) value.set(sourceId, objectIds);
        }
        const next = value.size > 0 ? value : NO_HIDDEN_OBJECTS;
        this.cache = { pairs, groups, value: next };
        return next;
    }

    /**
     * The hidden objects as a map filter: one more entry in the list the map already filters by,
     * so hiding a group goes through the same draw, redraw and GPU filtering as a filter the user
     * built. `null` while nothing is hidden. The same instance until {@link get} returns
     * something different.
     */
    getFilter(): CompiledFilter | null {
        const hidden = this.get();
        if (this.filterFor?.hidden !== hidden)
            this.filterFor = {
                hidden,
                filter:
                    hidden.size === 0
                        ? null
                        : new AllExpression("hidden object groups", [
                              { execute: ({ element }) => !isHiddenByGroup(element, hidden) },
                          ]),
            };
        return this.filterFor.filter;
    }

    /** Calls `listener` whenever {@link get} returns something different. */
    subscribe(listener: () => void): () => void {
        if (this.listeners.size === 0) this.attach();
        this.listeners.add(listener);
        return () => {
            if (this.listeners.delete(listener) && this.listeners.size === 0) this.detach?.();
        };
    }

    /**
     * Forgets the hidden choice of a group that a source's current groups no longer include. Only
     * a `live` source is trusted: while groups are awaited, failed or absent, a missing group may
     * only not have arrived.
     */
    private forgetGoneGroups(): void {
        const store = this.objectGroups;
        if (!store) return;
        const { hiddenObjectGroups, setHiddenObjectGroups } = useFilterPanelStore.getState();
        const gone = hiddenObjectGroups.filter(
            ([sourceId, groupId]) =>
                store.getStatus(sourceId) === "live" &&
                !store.get(sourceId)?.groups.some((group) => group.id === groupId),
        );
        if (gone.length > 0) setHiddenObjectGroups(gone, false);
    }

    private attach(): void {
        this.last = this.get();
        const check = () => {
            const next = this.get();
            if (next === this.last) return;
            this.last = next;
            for (const listener of [...this.listeners]) listener();
        };
        const unsubscribes = [
            useFilterPanelStore.subscribe((state) => state.hiddenObjectGroups, check),
            ...(this.objectGroups
                ? [
                      this.objectGroups.subscribe(() => {
                          this.forgetGoneGroups();
                          check();
                      }),
                  ]
                : []),
        ];
        this.detach = () => {
            for (const unsubscribe of unsubscribes) unsubscribe();
            this.detach = undefined;
        };
    }
}
