// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { SIDC, symbolSetDataOf, symbolSets } from "./sidc";
import { symbolCapable, type CatalogStandard } from "./mil-sym-ts";

describe("symbolSets (the Symbol tool's catalog)", () => {
    const leaves = (standard: CatalogStandard) =>
        symbolSets(standard).array.flatMap(([set, data]) =>
            Object.entries(data.entities).flatMap(([e, entity]) => [
                { code: `${set}${e}0000`, node: entity },
                ...Object.entries(entity.entityTypes).flatMap(([t, type]) => [
                    { code: `${set}${e}${t}00`, node: type },
                    ...Object.entries(type.entitySubTypes).map(([st, sub]) => ({
                        code: `${set}${e}${t}${st}`,
                        node: sub,
                    })),
                ]),
            ]),
        );

    it("offers single-point control measures and weather points, not multipoint graphics", () => {
        const sets = symbolSets("11").record;
        expect(sets["25"].entities["13"].entityTypes["01"].label).toBe("Action Point (General)");
        expect(sets["45"]).toBeDefined();
        expect(sets["46"]).toBeDefined();
        // Command and Control Lines (11) holds only lines, so the folder is absent.
        expect(sets["25"].entities["11"]).toBeUndefined();
    });

    it("makes every selectable node a code the Symbol tool can draw", () => {
        for (const standard of ["10", "11", "15", "16"] as const) {
            const bad = leaves(standard)
                .filter(({ node }) => node.selectable !== false)
                .filter(
                    ({ code }) =>
                        !symbolCapable(`${standard}03${code.slice(0, 2)}0000${code.slice(2)}0000`),
                );
            expect(bad, standard).toEqual([]);
        }
    });

    it("has no folder without something selectable beneath it", () => {
        for (const [, set] of symbolSets("11").array) {
            for (const entity of Object.values(set.entities)) {
                const types = Object.values(entity.entityTypes);
                const anySelectable =
                    entity.selectable !== false ||
                    types.some(
                        (t) =>
                            t.selectable !== false ||
                            Object.values(t.entitySubTypes).some((s) => s.selectable !== false),
                    );
                expect(anySelectable, entity.label).toBe(true);
            }
        }
    });

    it("gives every code the Symbol tool accepts a node in its own standard's tree", () => {
        // A 2525D-only code stored as `10` (APP-6D has no oceanographic set) is read as
        // `11`, so it is accepted, and the APP-6D tree carries it too.
        const iceberg = "10034600001101010000";
        expect(symbolCapable(iceberg)).toBe(true);
        expect(
            symbolSets("10").record["46"]?.entities["11"]?.entityTypes["01"]?.entitySubTypes["01"],
        ).toBeDefined();
        expect(symbolSetDataOf(SIDC.fromString(iceberg))).toBeDefined();
    });

    it("shows an unlisted version (12) the 2525D change 1 tree, and APP-6E no weather set", () => {
        expect(symbolSetDataOf(SIDC.fromString("12034600001101010000"))).toBeDefined(); // 12 reads the 11 tree
        expect(symbolSets("16").record["46"]).toBeUndefined(); // APP-6E has no weather
    });
});
