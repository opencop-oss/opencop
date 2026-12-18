// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { difference, isEqual, union, xor } from "lodash";
import { create } from "zustand";
import { persist, subscribeWithSelector } from "zustand/middleware";

/** The mapbar panel id of Layers & Sources, registered in `mapbar.config.tsx`. */
export const LAYERS_AND_SOURCES_PANEL_ID = "filters";

export type SortOrder = "none" | "name-asc" | "name-desc";
export type VisibilityFilter = "all" | "visible" | "hidden" | "pinned";

/**
 * An Object Group the user hid from the map: its data source's id and the group's id. The id, not
 * the key, because a group deleted and created again under its key gets a new id and is a new
 * group, which starts shown; renaming, retiring and reactivating a group keep its id.
 * A pair, so no id needs escaping or splitting.
 */
export type HiddenObjectGroup = readonly [sourceId: string, groupId: string];

const sameGroup = (a: HiddenObjectGroup, b: HiddenObjectGroup) => a[0] === b[0] && a[1] === b[1];

interface FilterPanelState {
    layerSortOrder: SortOrder;
    dataSourceSortOrder: SortOrder;
    visibilityFilter: VisibilityFilter;
    hiddenSources: string[];
    hiddenLayerGroups: string[];
    /** Layer and data source ids the user removed from the map panel. They stay off the map. */
    excludedIds: string[];
    knownSources: string[];
    textVisibleSources: string[];
    /** Layer and data source ids the user pinned; they float to the top of their section. */
    pinnedSources: string[];
    /** Object Groups hidden from the map. Their source keeps its subscription and its groups. */
    hiddenObjectGroups: HiddenObjectGroup[];
    setHiddenSources: (updater: (prev: string[]) => string[]) => void;
    setHiddenLayerGroups: (updater: (prev: string[]) => string[]) => void;
    /** Writes the list only. Go through `usePanelExclusionActions` so excluding also toggles the source off. */
    setExcludedIds: (ids: readonly string[], excluded: boolean) => void;
    initNewSources: (infos: { id: string; defaultVisible: boolean }[]) => void;
    removeKnownSources: (ids: string[]) => void;
    setTextVisibleSources: (updater: (prev: string[]) => string[]) => void;
    togglePinnedSource: (id: string) => void;
    /** Hides the group if it is shown, shows it if it is hidden. */
    toggleHiddenObjectGroup: (sourceId: string, groupId: string) => void;
    /** Hides or shows each group; one that is already in that state is left as it is. */
    setHiddenObjectGroups: (groups: readonly HiddenObjectGroup[], hidden: boolean) => void;
    setLayerSortOrder: (sortOrder: SortOrder) => void;
    setDataSourceSortOrder: (sortOrder: SortOrder) => void;
    setVisibilityFilter: (filter: VisibilityFilter) => void;
}

export const useFilterPanelStore = create<FilterPanelState>()(
    subscribeWithSelector(
        persist(
            (set) => ({
                hiddenSources: [],
                hiddenLayerGroups: [],
                excludedIds: [],
                knownSources: [],
                textVisibleSources: [],
                pinnedSources: [],
                hiddenObjectGroups: [],
                layerSortOrder: "none",
                dataSourceSortOrder: "none",
                visibilityFilter: "all",

                setHiddenSources: (updater) =>
                    set((state) => ({ hiddenSources: updater(state.hiddenSources) })),
                setHiddenLayerGroups: (updater) =>
                    set((state) => ({ hiddenLayerGroups: updater(state.hiddenLayerGroups) })),
                setExcludedIds: (ids, excluded) =>
                    set((state) => {
                        const next = excluded
                            ? union(state.excludedIds, ids)
                            : difference(state.excludedIds, ids);
                        return isEqual(next, state.excludedIds) ? state : { excludedIds: next };
                    }),
                initNewSources: (infos) =>
                    set((state) => {
                        const toHide = infos
                            .filter((s) => s.defaultVisible === false)
                            .map((s) => s.id);
                        return {
                            knownSources: [
                                ...new Set([...state.knownSources, ...infos.map((s) => s.id)]),
                            ],
                            hiddenSources:
                                toHide.length > 0
                                    ? [...new Set([...state.hiddenSources, ...toHide])]
                                    : state.hiddenSources,
                        };
                    }),
                removeKnownSources: (ids) =>
                    set((state) => {
                        const remove = new Set(ids);
                        return {
                            knownSources: state.knownSources.filter((id) => !remove.has(id)),
                            hiddenSources: state.hiddenSources.filter((id) => !remove.has(id)),
                            excludedIds: state.excludedIds.filter((id) => !remove.has(id)),
                            textVisibleSources: state.textVisibleSources.filter(
                                (id) => !remove.has(id),
                            ),
                            pinnedSources: state.pinnedSources.filter((id) => !remove.has(id)),
                            hiddenObjectGroups: state.hiddenObjectGroups.filter(
                                ([sourceId]) => !remove.has(sourceId),
                            ),
                        };
                    }),
                setTextVisibleSources: (updater) =>
                    set((state) => ({ textVisibleSources: updater(state.textVisibleSources) })),
                togglePinnedSource: (id) =>
                    set((state) => ({ pinnedSources: xor(state.pinnedSources, [id]) })),
                toggleHiddenObjectGroup: (sourceId, groupId) =>
                    set((state) => {
                        const group: HiddenObjectGroup = [sourceId, groupId];
                        return {
                            hiddenObjectGroups: state.hiddenObjectGroups.some((g) =>
                                sameGroup(g, group),
                            )
                                ? state.hiddenObjectGroups.filter((g) => !sameGroup(g, group))
                                : [...state.hiddenObjectGroups, group],
                        };
                    }),
                setHiddenObjectGroups: (groups, hidden) =>
                    set((state) => {
                        const next = hidden
                            ? [
                                  ...state.hiddenObjectGroups,
                                  ...groups.filter(
                                      (group, i) =>
                                          !state.hiddenObjectGroups.some((g) =>
                                              sameGroup(g, group),
                                          ) && groups.findIndex((g) => sameGroup(g, group)) === i,
                                  ),
                              ]
                            : state.hiddenObjectGroups.filter(
                                  (g) => !groups.some((group) => sameGroup(g, group)),
                              );
                        return next.length === state.hiddenObjectGroups.length
                            ? state
                            : { hiddenObjectGroups: next };
                    }),
                setLayerSortOrder: (layerSortOrder) => set({ layerSortOrder }),
                setDataSourceSortOrder: (dataSourceSortOrder) => set({ dataSourceSortOrder }),
                setVisibilityFilter: (visibilityFilter) => set({ visibilityFilter }),
            }),
            {
                name: "opencop:filter-panel",
                partialize: (state) => ({
                    hiddenSources: state.hiddenSources,
                    hiddenLayerGroups: state.hiddenLayerGroups,
                    excludedIds: state.excludedIds,
                    knownSources: state.knownSources,
                    textVisibleSources: state.textVisibleSources,
                    pinnedSources: state.pinnedSources,
                    hiddenObjectGroups: state.hiddenObjectGroups,
                    layerSortOrder: state.layerSortOrder,
                    dataSourceSortOrder: state.dataSourceSortOrder,
                    visibilityFilter: state.visibilityFilter,
                }),
            },
        ),
    ),
);
