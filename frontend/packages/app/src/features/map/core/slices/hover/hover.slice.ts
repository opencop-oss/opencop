// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { Feature } from "geojson";
import type { PickedRef } from "@opencop/contributions";
import type { MapSliceCreator } from "../../map.store";

/**
 * What the pointer's nearest hit is: an element (its key), or an object a store drew that
 * is not an element (its ref) — at most one of the two.
 */
export interface HoverState {
    hovered: string | null;
    hoveredFeatures?: Feature[];
    hoveredObject: PickedRef | null;
}

export interface HoverActions {
    /** Hover an element; clears an object hover. */
    hover(key: string, features?: Feature[]): void;
    /** Hover a store's object; clears an element hover. */
    hoverObject(ref: PickedRef): void;
    resetHover(): void;
}

export type HoverSlice = HoverState & HoverActions;

const initialState: HoverState = {
    hovered: null,
    hoveredObject: null,
};

export const createHoverSlice: MapSliceCreator<HoverSlice> = (set) => ({
    ...initialState,
    hover: (key, features) => set({ hovered: key, hoveredFeatures: features, hoveredObject: null }),
    hoverObject: (ref) => set({ hovered: null, hoveredFeatures: undefined, hoveredObject: ref }),
    resetHover: () => set({ hovered: null, hoveredFeatures: undefined, hoveredObject: null }),
});
