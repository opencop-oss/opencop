// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

const PATTERN_MIN_SCALE = 0.25;
const PATTERN_MAX_SCALE = 4096;
const EARTH_CIRCUMFERENCE_METERS_PER_PIXEL_AT_Z0 = 156543.03392804097;
const OGC_STANDARD_PIXEL_SIZE_METERS = 0.00028;

/**
 * Map scale denominator at a given zoom/latitude in Web Mercator.
 * Returns real-world meters per 1 meter of rendered map — e.g. 50_000 <=> 1:50K.
 */
export function getMapScale(zoom: number, latitude: number): number {
    const metersPerPixel =
        (EARTH_CIRCUMFERENCE_METERS_PER_PIXEL_AT_Z0 * Math.cos((latitude * Math.PI) / 180)) /
        Math.pow(2, zoom);
    return metersPerPixel / OGC_STANDARD_PIXEL_SIZE_METERS;
}

/**
 * Convert SVG pixel spacing to a meters-per-pixel scale factor for a
 * given zoom level and latitude. Clamped to [0.25, 4096].
 */
export function getZoomPatternScale(zoom: number, latitude: number): number {
    const metersPerPixel =
        (EARTH_CIRCUMFERENCE_METERS_PER_PIXEL_AT_Z0 * Math.cos((latitude * Math.PI) / 180)) /
        Math.pow(2, zoom);
    const scale = Number.isFinite(metersPerPixel) ? metersPerPixel : 1;
    return Math.min(PATTERN_MAX_SCALE, Math.max(PATTERN_MIN_SCALE, scale));
}
