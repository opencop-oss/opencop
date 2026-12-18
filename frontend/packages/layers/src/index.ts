// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Formatters, map-scale helpers and the styled-feature shape
export { formatLength } from "./length.util";
export type { StyledFeature, StyledFeatureProperties } from "./styled-feature";
export { getMapScale, getZoomPatternScale } from "./map-scale.util";

// Layers and extensions
export {
    RasterOverlayLayer,
    inferWmtsMaxZoom,
    isKvpWmtsUrl,
    resolveTileUrl,
    wmsBaseUrl,
    type RasterOverlayLayerProps,
} from "./raster-overlay-layer/RasterOverlayLayer";

export {
    OutlineExtension,
    type OutlineExtensionProps,
    type OutlineExtensionOptions,
} from "./outline-extension/OutlineExtension";
export { TextCollisionExtension } from "./text-collision-extension/text-collision-extension";
export {
    TerrainOutlineExtension,
    type TerrainOutlineExtensionProps,
    type TerrainOutlineExtensionOptions,
} from "./terrain-outline-extension/TerrainOutlineExtension";
