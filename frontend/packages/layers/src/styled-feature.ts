// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { Feature, Geometry } from "geojson";

/**
 * Styling properties carried on a styled graphic feature: a GeoJSON feature
 * whose `properties` describe stroke, fill, pattern, and label styling.
 *
 * This is a **decoupled copy** of the properties a renderer plugin emits on its
 * styled features — not an independent invention: the vocabulary is dictated by
 * that renderer. Layers keeps its own copy rather than importing the renderer's
 * type so the package carries no MIL-STD dependency, which the plugin split
 * requires. The plugin that produces these properties pins the copy to its
 * origin at build time with an `Exact` guard, which fails typecheck if the two
 * drift.
 */
export interface StyledFeatureProperties {
    strokeColor?: string;
    strokeWeight?: number;
    fontColor?: string;
    lineOpacity?: number;
    fillColor?: string;
    fillOpacity?: number;
    fillPattern?: string;
    fontSize?: `${number}pt`;
    strokeDasharray?: [number, number];
    fontOpacity?: number;
    label?: string;
    labelOutlineColor?: string;
    labelOutlineWidth?: number;
    labelOffsetX?: number;
    labelOffsetY?: number;
    labelAlign?: "left" | "center" | "right";
    angle?: number;
}

/** A GeoJSON feature carrying {@link StyledFeatureProperties}. */
export type StyledFeature = Feature<Geometry, StyledFeatureProperties>;
