// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { Graphic, Line, Point, Polygon } from "@opencop/elements";
import { mapRawGeometry } from "./raw-geometry.util";

const GREY = [154, 160, 166, 255];

describe("mapRawGeometry", () => {
    it("draws a line through every position, in grey", () => {
        const [primitive, ...rest] = mapRawGeometry(
            Line.create({ positions: [0, 0, 1, 1, 2, 0] }),
        )!;

        expect(rest).toEqual([]);
        expect(primitive).toMatchObject({
            id: "raw-path",
            geometry: { positions: [0, 0, 0, 1, 1, 0, 2, 0, 0] },
            style: { strokeColor: GREY, strokeWidth: 2 },
        });
    });

    it("draws a polygon as its closed ring", () => {
        const [primitive] = mapRawGeometry(Polygon.create({ positions: [0, 0, 1, 0, 1, 1] }))!;

        const positions = (primitive.geometry as { positions: number[] }).positions;
        expect(primitive.id).toBe("raw-path");
        expect(positions.slice(0, 3)).toEqual(positions.slice(-3));
    });

    it("draws a point, and a single control position, as a dot", () => {
        const [point] = mapRawGeometry(Point.create({ position: [5, 6] }))!;
        const [anchor] = mapRawGeometry(
            Graphic.create({ sidc: "GFGPGLP---****X", controls: [3, 4] }),
        )!;

        expect(point).toMatchObject({ id: "raw-point", geometry: { positions: [5, 6, 0] } });
        expect(anchor).toMatchObject({
            id: "raw-point",
            geometry: { positions: [3, 4, 0] },
            style: { fillColor: GREY, radius: 4 },
        });
    });

    it("draws nothing for a geometry with no positions", () => {
        expect(
            mapRawGeometry(Graphic.create({ sidc: "GFGPGLP---****X", controls: [] })),
        ).toBeUndefined();
    });
});
