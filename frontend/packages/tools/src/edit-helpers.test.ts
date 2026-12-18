// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { Line, Point } from "@opencop/elements";
import type { ControlPoint, HitTolerance } from "./edit-model";
import { hitBody, hitControlPoint } from "./edit-helpers";

/** A tolerance whose grab radius is `grabPx`, with the host's point-body radius. */
const grab = (grabPx: number): HitTolerance => ({ grabPx, pointBodyPx: 20 });

const identity = (lngLat: [number, number]): [number, number] => lngLat;

const vertex = (position: [number, number]): ControlPoint => ({ kind: "vertex", position });
const rotate = (position: [number, number]): ControlPoint => ({ kind: "rotate", position });

describe("hitControlPoint", () => {
    it("picks the nearer of two handles both inside the tolerance, whatever their order", () => {
        const corner = vertex([0, 0]);
        const dot = rotate([10, 0]);

        expect(hitControlPoint([corner, dot], [8, 0], identity, grab(15))).toBe(dot);
        expect(hitControlPoint([dot, corner], [8, 0], identity, grab(15))).toBe(dot);
    });

    it("ignores a handle beyond the tolerance", () => {
        expect(hitControlPoint([vertex([0, 0])], [30, 0], identity, grab(15))).toBeUndefined();
    });

    it("hits a handle where its pixel offset draws it, not at its anchor", () => {
        // 100 screen px per degree, screen y down as on a canvas.
        const toScreen = ([lng, lat]: [number, number]): [number, number] => [
            lng * 100,
            -lat * 100,
        ];
        const floating: ControlPoint = {
            kind: "rotate",
            position: [0, 0],
            pixelOffset: [0, 24],
        };

        // Drawn 24 px north, which is up the screen.
        expect(hitControlPoint([floating], [0, -24], toScreen, grab(5))).toBe(floating);
        expect(hitControlPoint([floating], [0, 0], toScreen, grab(5))).toBeUndefined();
    });

    it("turns the pixel offset with the map's bearing", () => {
        // Bearing 90°: north points screen-right, east screen-down.
        const rotated = ([lng, lat]: [number, number]): [number, number] => [lat * 100, lng * 100];
        const east: ControlPoint = { kind: "rotate", position: [0, 0], pixelOffset: [24, 0] };

        expect(hitControlPoint([east], [0, 24], rotated, grab(5))).toBe(east);
        expect(hitControlPoint([east], [24, 0], rotated, grab(5))).toBeUndefined();
    });
});

describe("hitBody", () => {
    it("takes a point within the host's point-body radius, and follows a different one", () => {
        const point = Point.create({ position: [0, 0] });

        expect(hitBody(point, [18, 0], [0, 0], identity, { grabPx: 15, pointBodyPx: 20 })).toBe(
            true,
        );
        expect(hitBody(point, [18, 0], [0, 0], identity, { grabPx: 15, pointBodyPx: 10 })).toBe(
            false,
        );
    });

    it("takes a line within the grab radius, not the point-body radius", () => {
        const line = Line.create({ positions: [0, 0, 100, 0] });

        expect(hitBody(line, [50, 12], [50, 12], identity, { grabPx: 15, pointBodyPx: 0 })).toBe(
            true,
        );
        expect(hitBody(line, [50, 12], [50, 12], identity, { grabPx: 10, pointBodyPx: 50 })).toBe(
            false,
        );
    });
});
