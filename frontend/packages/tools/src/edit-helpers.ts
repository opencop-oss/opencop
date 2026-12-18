// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The shared control-point primitives an {@link EditModel} is built from:
 * the default handle set, the handle hit test, and the body hit test.
 *
 * Pure over a draft's geometry plus a caller-supplied screen projector — no
 * host handle, no store, no React — so a subject or a plugin writing its own
 * model reuses them instead of reimplementing vertex and body hit-testing. The
 * host's own default model (`genericDragModel`) is assembled from exactly
 * these three.
 */
import { Vector2 } from "@math.gl/core";
import * as turf from "@turf/turf";
import type { DraftObject } from "@opencop/elements";
import type { ControlPoint, EditIntent, HitTolerance, ScreenProjector } from "./edit-model";
import { fromMapOffset, MercatorVector } from "./MercatorVector";
import { dist, pointToSegmentDistance, positionPairs } from "./screen-math";

/** One `vertex` control point per position — the handle set of every plain geometry. */
export function vertexControlPoints(draft: DraftObject): ControlPoint[] {
    return positionPairs(draft.geometry.getAllPos()).map((position, index) => ({
        kind: "vertex",
        position,
        index,
    }));
}

/** Mercator step used to find which way a handle's map-laid pixel offset points on screen. */
const OFFSET_PROBE = 1e-7;

/**
 * Where a control point is drawn on screen: its projected position, plus its
 * `pixelOffset` turned to the map's bearing.
 *
 * Exact on a flat map. On a pitched one deck foreshortens the drawn offset and this does
 * not, so the hit point sits further out than the dot — by up to about half the offset at
 * 60° pitch. Exact would need the viewport's zoom, which {@link ScreenProjector} lacks.
 */
function screenPositionOf(
    cp: ControlPoint,
    project: ScreenProjector,
): [number, number] | undefined {
    const anchor = project(cp.position);
    if (!anchor || !cp.pixelOffset) return anchor;

    const length = Math.hypot(...cp.pixelOffset);
    if (length === 0) return anchor;

    const probe = MercatorVector.fromLngLat(cp.position).add(
        fromMapOffset(cp.pixelOffset).scale(OFFSET_PROBE / length),
    );
    const ahead = project(probe.toLngLat().slice(0, 2) as [number, number]);
    if (!ahead) return anchor;

    const step = new Vector2(ahead).subtract(anchor);
    if (step.len() === 0) return anchor;
    const [x, y] = step.scale(length / step.len()).add(anchor);
    return [x, y];
}

/** Nearest vertex control point within the host's grab tolerance, else undefined. */
export function hitControlPoint(
    controlPoints: readonly ControlPoint[],
    screen: readonly [number, number],
    project: ScreenProjector,
    tolerance: HitTolerance,
): ControlPoint | undefined {
    let nearest: ControlPoint | undefined;
    let nearestDist = tolerance.grabPx;
    for (const cp of controlPoints) {
        const projected = screenPositionOf(cp, project);
        if (!projected) continue;
        const d = dist(projected, screen);
        if (d <= nearestDist) {
            nearest = cp;
            nearestDist = d;
        }
    }
    return nearest;
}

/**
 * Geometric body test for translate: inside a polygon, within `grabPx` of a line, within
 * `pointBodyPx` of a point (an icon has no area to test against).
 */
export function hitBody(
    draft: DraftObject,
    screen: readonly [number, number],
    lngLat: readonly [number, number],
    project: ScreenProjector,
    tolerance: HitTolerance,
): boolean {
    let geo: GeoJSON.Geometry;
    try {
        geo = draft.geometry.toGeoJSONGeometry();
    } catch {
        return false;
    }
    if (geo.type === "Polygon" || geo.type === "MultiPolygon") {
        return turf.booleanPointInPolygon(turf.point([lngLat[0], lngLat[1]]), geo);
    }
    if (geo.type === "LineString") {
        const screenVertices = geo.coordinates
            .map((c) => project([c[0], c[1]]))
            .filter((p): p is [number, number] => p !== undefined);
        for (let i = 0; i + 1 < screenVertices.length; i++) {
            if (
                pointToSegmentDistance(screen, screenVertices[i], screenVertices[i + 1]) <=
                tolerance.grabPx
            ) {
                return true;
            }
        }
        return false;
    }
    if (geo.type === "Point") {
        const projected = project([geo.coordinates[0], geo.coordinates[1]]);
        return projected !== undefined && dist(projected, screen) <= tolerance.pointBodyPx;
    }
    return false;
}

/** Re-exported for models that build a custom `hitTest` around the same intents. */
export type { EditIntent };
