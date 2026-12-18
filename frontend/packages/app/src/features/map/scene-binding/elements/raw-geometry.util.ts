// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { Element } from "@opencop/elements";
import { hexaToRgba, interleave, path, point, type Primitive } from "@opencop/scene";

const COLOR = hexaToRgba("#9aa0a6ff");
const STROKE_WIDTH = 2;
const POINT_RADIUS = 4;

/**
 * An element's own geometry, drawn plainly, for an element whose type no mapper draws: a dot for a
 * single position, a path through several, a ring for a polygon. Reads only the geometry's GeoJSON,
 * so it knows nothing about the element's type; `undefined` for a geometry it cannot draw.
 */
export function mapRawGeometry(element: Element): Primitive[] | undefined {
    const geometry = element.geometry.toGeoJSONGeometry();
    switch (geometry.type) {
        case "Point":
            return dot(geometry.coordinates);
        case "LineString":
            return positionsOf(geometry.coordinates);
        case "Polygon":
            return positionsOf(geometry.coordinates[0] ?? []);
        default:
            return undefined;
    }
}

/** A dot for one position, a path through more, nothing for none. */
function positionsOf(positions: GeoJSON.Position[]): Primitive[] | undefined {
    if (positions.length === 0) return undefined;
    return positions.length === 1 ? dot(positions[0]) : line(positions);
}

function dot([lon, lat]: GeoJSON.Position): Primitive[] {
    return [
        point({
            id: "raw-point",
            geometry: { positions: [lon, lat, 0] },
            style: {
                fillColor: COLOR,
                radius: POINT_RADIUS,
                strokeColor: [0, 0, 0, 0],
                strokeWidth: 0,
            },
        }),
    ];
}

function line(positions: GeoJSON.Position[]): Primitive[] {
    return [
        path({
            id: "raw-path",
            geometry: { positions: interleave(positions.flatMap(([lon, lat]) => [lon, lat])) },
            style: { strokeColor: COLOR, strokeWidth: STROKE_WIDTH },
        }),
    ];
}
