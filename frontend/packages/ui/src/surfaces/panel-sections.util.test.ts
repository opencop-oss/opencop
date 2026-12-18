// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { cascadeResize } from "./panel-sections.util";

const ORDER = ["a", "b", "c"];
const MIN = 64;

describe("cascadeResize", () => {
    it("trades height between the two sections around the boundary", () => {
        expect(cascadeResize({ a: 200, b: 200, c: 200 }, ORDER, 0, 50, MIN)).toEqual({
            a: 250,
            b: 150,
            c: 200,
        });
    });

    it("pushes through a neighbour at its minimum to the next section down", () => {
        expect(cascadeResize({ a: 200, b: 64, c: 300 }, ORDER, 0, 100, MIN)).toEqual({
            a: 300,
            b: 64,
            c: 200,
        });
    });

    it("pushes through a neighbour at its minimum to the next section up", () => {
        expect(cascadeResize({ a: 300, b: 64, c: 200 }, ORDER, 1, -100, MIN)).toEqual({
            a: 200,
            b: 64,
            c: 300,
        });
    });

    it("stops when every section on the giving side is at its minimum", () => {
        expect(cascadeResize({ a: 200, b: 100, c: 80 }, ORDER, 0, 500, MIN)).toEqual({
            a: 252,
            b: 64,
            c: 64,
        });
    });

    it("snaps to the extreme on an infinite delta (Home/End)", () => {
        expect(
            cascadeResize({ a: 200, b: 100, c: 80 }, ORDER, 1, Number.NEGATIVE_INFINITY, MIN),
        ).toEqual({ a: 64, b: 64, c: 252 });
    });

    it("returns null when nothing can move", () => {
        expect(cascadeResize({ a: 200, b: 64, c: 64 }, ORDER, 0, 50, MIN)).toBeNull();
    });
});
