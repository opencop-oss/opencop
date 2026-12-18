// Derived from deck.gl v9.3.11 modules/layers/src/text-layer/font-atlas-manager.ts
// SPDX-License-Identifier: MIT
// Copyright (c) vis.gl contributors
// OpenCOP modifications: Kept only the FontSettings type and shortened its documentation.
export type FontSettings = {
    /** CSS font family
     * @default 'Monaco, monospace'
     */
    fontFamily?: string;
    /** CSS font weight
     * @default 'normal'
     */
    fontWeight?: string | number;
    /** Font size in pixels.
     * @default 64
     */
    fontSize?: number;
    /** Whitespace buffer around each side of the character. In general, bigger `fontSize` requires bigger `buffer`.
     * @default 4
     */
    buffer?: number;
    /** Flag to enable / disable `sdf`.
     * @default false
     */
    sdf?: boolean;
    /** How much of the radius (relative) is used for the inside part the glyph.
     * @default 0.25
     */
    cutoff?: number;
    /** How many pixels around the glyph shape to use for encoding distance. Bigger radius yields higher quality outcome. Only applies when `sdf: true`.
     * @default 12
     */
    radius?: number;
    /**
     * How much smoothing to apply to the text edges. Only applies when `sdf: true`.
     * @default 0.1
     */
    smoothing?: number;
};
