// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { create } from "zustand";
import type { Filter } from "@opencop/ui";
import { persist, subscribeWithSelector } from "zustand/middleware";
import { compile, type CompiledFilter } from "./compiled-filter.model";
import Logger from "js-logger";

const logger = Logger.get("map-filter");

/** The mapbar panel id registered in `mapbar.config.tsx`. */
export const MAP_FILTERS_PANEL_ID = "map-filters";

export type MapFilter = Filter & { name: string };

export type MapFilterState = {
    filters: MapFilter[];
    /** Persisted activation intent. `active` is derived from this + `filters`. */
    activeNames: string[];
    /** Never persisted — closures. Rebuilt by `recompile()`. */
    active: CompiledFilter[];
};

export type MapFilterActions = {
    activateFilter(name: string): void;
    deactivateFilter(name: string): void;
    clearActive(): void;
    addFilter(filter: MapFilter): void;
    /**
     * Swaps the filter named `originalName` for `filter` in place, carrying its activation
     * across a rename. Falls back to `addFilter` when `originalName` is gone. The caller keeps
     * the new name unique among the other filters.
     */
    replaceFilter(originalName: string, filter: MapFilter): void;
    removeFilter(name: string): void;
};

export type MapFilterStore = MapFilterState & { actions: MapFilterActions };

function compileActive(filters: MapFilter[], activeNames: string[]): CompiledFilter[] {
    const wanted = new Set(activeNames);
    const compiled: CompiledFilter[] = [];
    for (const filter of filters) {
        if (!wanted.has(filter.name)) continue;
        try {
            compiled.push(compile(filter));
        } catch (err) {
            // A persisted filter can reference a path `accessorFromPredicate`
            // no longer resolves. Drop it rather than break hydration.
            logger.warn(`dropping unusable persisted filter "${filter.name}"`, err);
        }
    }
    return compiled;
}

/** Replaces the filter of the same name in place, or appends a new one. */
function upsert(filters: MapFilter[], filter: MapFilter): MapFilter[] {
    const index = filters.findIndex((f) => f.name === filter.name);
    return index === -1 ? [...filters, filter] : filters.map((f, i) => (i === index ? filter : f));
}

const recompile = (filters: MapFilter[], activeNames: string[]) => ({
    filters,
    activeNames,
    active: compileActive(filters, activeNames),
});

export const useMapFilterStore = create<MapFilterStore>()(
    subscribeWithSelector(
        persist(
            (set) => ({
                filters: [],
                activeNames: [],
                active: [],
                actions: {
                    activateFilter: (name) =>
                        set((s) =>
                            s.activeNames.includes(name) || !s.filters.some((f) => f.name === name)
                                ? s
                                : recompile(s.filters, [...s.activeNames, name]),
                        ),
                    deactivateFilter: (name) =>
                        set((s) =>
                            recompile(
                                s.filters,
                                s.activeNames.filter((n) => n !== name),
                            ),
                        ),
                    clearActive: () => set((s) => recompile(s.filters, [])),
                    addFilter: (filter) =>
                        set((s) => recompile(upsert(s.filters, filter), s.activeNames)),
                    replaceFilter: (originalName, filter) =>
                        set((s) => {
                            const index = s.filters.findIndex((f) => f.name === originalName);
                            if (index === -1)
                                return recompile(upsert(s.filters, filter), s.activeNames);
                            return recompile(
                                s.filters.map((f, i) => (i === index ? filter : f)),
                                s.activeNames.map((n) => (n === originalName ? filter.name : n)),
                            );
                        }),
                    removeFilter: (name) =>
                        set((s) =>
                            recompile(
                                s.filters.filter((f) => f.name !== name),
                                s.activeNames.filter((n) => n !== name),
                            ),
                        ),
                },
            }),
            {
                name: "opencop:map-filter",
                partialize: ({ filters, activeNames }) => ({ filters, activeNames }),
                merge: (persisted, current) => {
                    const { filters = current.filters, activeNames = current.activeNames } =
                        (persisted as Partial<MapFilterState>) ?? {};
                    return {
                        ...current,
                        filters,
                        activeNames,
                        active: compileActive(filters, activeNames),
                    };
                },
            },
        ),
    ),
);
