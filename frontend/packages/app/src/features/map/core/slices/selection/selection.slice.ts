// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { Feature } from "geojson";
import type { SelectionAct } from "@opencop/contributions";
import type { MapSliceCreator, Partializer } from "../../map.store";

export interface SelectionState {
    selected: string | null;
    selectionFeatures?: Feature[];
    /** Bumped on every empty-map click so panel listeners can dismiss even when selection was already null. */
    dismissTick: number;
    /**
     * The selection's last act, a new object on every act. `select` and `resetSelection`
     * record one whenever they change `selected`, whoever calls them. Host code records
     * the rest with `recordSelectionAct`: the map manager the acts that leave it as it was
     * (re-selecting the selected element, an empty-map click or a teardown with nothing
     * selected), and the Back handler a `selected` it rehydrated. The host hands acts to
     * subjects (`ctx.onSelectionAct`). Not persisted.
     */
    selectionAct: SelectionAct | null;
}

export interface SelectionActions {
    select(key: string, features?: Feature[]): void;
    resetSelection(): void;
    bumpDismiss(): void;
    /**
     * Record an act the slice's own writers did not: one that changes nothing in
     * `selected`, or a `selected` written past them (a URL rehydrate). Not for components.
     */
    recordSelectionAct(act: SelectionAct): void;
}

export type SelectionSlice = SelectionState & SelectionActions;

const initialState: SelectionState = {
    selected: null,
    selectionFeatures: undefined,
    dismissTick: 0,
    selectionAct: null,
};

export const createSelectionSlice: MapSliceCreator<SelectionSlice> = (set) => ({
    ...initialState,
    select: (key, features) =>
        set((s) => ({
            selected: key,
            selectionFeatures: features,
            ...(s.selected !== key && { selectionAct: { kind: "selected" } }),
        })),
    resetSelection: () =>
        set((s) => ({
            selected: null,
            selectionFeatures: undefined,
            ...(s.selected !== null && { selectionAct: { kind: "dismissed" } }),
        })),
    bumpDismiss: () => set((s) => ({ dismissTick: s.dismissTick + 1 })),
    recordSelectionAct: (act) => set({ selectionAct: { ...act } }),
});

export const partializeSelectionSlice: Partializer = (state) => ({
    selected: state.selected?.startsWith("local") // ignore local
        ? null
        : state.selected,
});
