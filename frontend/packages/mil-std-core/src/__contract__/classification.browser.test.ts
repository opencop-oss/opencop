// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Library contract — symbol classification.
 *
 * A plugin may use library classification to compute its *own* capability, never to pick
 * another plugin. These tests pin what each classifier reads and answers.
 */
import { MSLookup, SymbolUtilities } from "@armyc2.c5isr.renderer/mil-sym-ts-web";
import { describe, expect, it } from "vitest";

const lookup = () => MSLookup.getInstance();
const sidcFor = (version: number, basicId: string) =>
    `${version}03${basicId.slice(0, 2)}0000${basicId.slice(2, 8)}0000`;
const ACTION_POINT = "11032500001301000000";
const WIND_PLOT = "11034500001402000000";
const UNIT = "11031000001211000000";

describe("classifiers", () => {
    it("isTacticalGraphic is symbol set 25 or 45–47, from the code alone", () => {
        expect(SymbolUtilities.isTacticalGraphic(ACTION_POINT)).toBe(true);
        expect(SymbolUtilities.isTacticalGraphic("11034600001101000000")).toBe(true);
        expect(SymbolUtilities.isTacticalGraphic("11032599999999990000")).toBe(true); // unknown entity
        expect(SymbolUtilities.isTacticalGraphic(UNIT)).toBe(false);
    });

    it("isMultiPoint is false for every unit-like set", () => {
        const units = lookup()
            .getIDList(11)
            .filter((id) => !["25", "45", "46", "47"].includes(id.slice(0, 2)));
        expect(units.some((id) => SymbolUtilities.isMultiPoint(sidcFor(11, id)))).toBe(false);
    });

    it("isMultiPoint reads the draw rule, not geometry: Wind Plot is 'Point' but multipoint", () => {
        const info = lookup().getMSLInfo(WIND_PLOT);
        expect(info.getGeometry()).toBe("Point");
        expect(info.getMinPointCount()).toBe(2);
        expect(info.getMaxPointCount()).toBe(Number.MAX_VALUE);
        expect(SymbolUtilities.isMultiPoint(WIND_PLOT)).toBe(true);
    });

    it("Wind Plot is the only point-geometry row that is multipoint, at 11 and 15", () => {
        for (const version of [11, 15]) {
            const odd = lookup()
                .getIDList(version)
                .filter((id) => {
                    const info = lookup().getMSLInfo(id, version);
                    const sidc = sidcFor(version, id);
                    const point = info.getGeometry().toLowerCase() === "point";
                    return (
                        info.getMaxPointCount() > 0 && point === SymbolUtilities.isMultiPoint(sidc)
                    );
                });
            expect(odd).toEqual(["45140200"]);
        }
    });

    it("names every row of every table, so an unknown code is exactly a code with no row", () => {
        // The renderer reports a nameless row as an unknown code and then draws it as
        // a single icon; a nameless multipoint row would break that.
        for (const version of [10, 11, 13, 14, 15, 16]) {
            const nameless = lookup()
                .getIDList(version)
                .filter((id) => !lookup().getMSLInfo(id, version)?.getName());
            expect(nameless, `version ${version}`).toEqual([]);
        }
    });

    it("isMultiPoint is false for an unknown code", () => {
        expect(SymbolUtilities.isMultiPoint("11032599999999990000")).toBe(false);
    });

    it("marks catalog headers with max point count 0", () => {
        const info = lookup().getMSLInfo("25110000", 11);
        expect(info.getName()).toBe("Command and Control Lines");
        expect(info.getMaxPointCount()).toBe(0);
    });
});
