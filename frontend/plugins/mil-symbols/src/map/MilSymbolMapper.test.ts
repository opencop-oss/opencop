// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { Symbol } from "@opencop/elements";
import { MilSymbolMapper } from "./MilSymbolMapper";

describe("MilSymbolMapper", () => {
    it("draws a SIDC through the core renderer at the selected size", () => {
        const element = Symbol.create({ position: [0, 0], sidc: "10031000001211000000" });

        const [icon] = new MilSymbolMapper().map(element, 40);

        expect(icon.style).toMatchObject({ type: "icon", size: 40 });
    });

    it("draws a single-point control measure as its own icon", () => {
        const element = Symbol.create({ position: [0, 0], sidc: "11032500001301000000" });

        const [icon] = new MilSymbolMapper().map(element, 40);

        expect(icon.style).toMatchObject({ type: "icon" });
        expect(icon.style).not.toMatchObject({ id: "opencop:not-found" });
    });

    it.each([
        ["a multipoint graphic code", "11032500001402000000"],
        ["an unknown code", "11032599999999990000"],
        ["an empty code", ""],
    ])("draws %s as the Not Found marker, without throwing", (_, sidc) => {
        const element = Symbol.create({ position: [0, 0], sidc });

        const [icon] = new MilSymbolMapper().map(element, 40);

        expect(icon.style).toMatchObject({ type: "icon", id: "opencop:not-found", size: 40 });
    });

    it("labels a named symbol and draws a course arrow when it has a course", () => {
        const element = Symbol.create({
            position: [0, 0],
            sidc: "10031000001211000000",
            meta: { displayName: "Alpha", course: 90 },
        });

        const ids = new MilSymbolMapper().map(element, 40).map((p) => p.id);

        expect(ids).toEqual(["symbol", "label", "course"]);
    });
});
