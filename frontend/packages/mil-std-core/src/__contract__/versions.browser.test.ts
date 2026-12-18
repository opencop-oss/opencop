// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Library contract — standards and version digits.
 *
 * The library reads the standard from each SIDC's first two digits. These tests pin which
 * table each version reads, what each standard contains, how much of each standard draws,
 * and the facts the `10` → `11` lookup fallback relies on.
 */
import {
    MilStdIconRenderer,
    MSLookup,
    SymbolID,
    SymbolUtilities,
} from "@armyc2.c5isr.renderer/mil-sym-ts-web";
import { describe, expect, it } from "vitest";

const lookup = () => MSLookup.getInstance();
const renderer = () => MilStdIconRenderer.getInstance();
const sidcFor = (version: number, basicId: string) =>
    `${version}03${basicId.slice(0, 2)}0000${basicId.slice(2, 8)}0000`;
const ids = (version: number) => new Set(lookup().getIDList(version));
const bySet = (version: number, sets: string[]) =>
    Object.fromEntries(
        sets.map((s) => [s, [...ids(version)].filter((id) => id.startsWith(s)).length]),
    );

describe("the version digits pick the table", () => {
    it("names the versions", () => {
        expect(SymbolID.Version_APP6D).toBe(10);
        expect(SymbolID.Version_2525Dch1).toBe(11);
        expect(SymbolID.Version_2525Ech1).toBe(15);
        expect(SymbolID.Version_APP6Ech2).toBe(16);
        expect(SymbolID.getVersion("10031000001211000000")).toBe(10);
        expect(SymbolID.getVersion("123")).toBe(11); // short codes default to 2525D ch1
    });

    it("reads 10 as APP-6D: a 2525D-only id is unknown at 10 and known at 11", () => {
        const onlyD = [...ids(11)].find((id) => !ids(10).has(id))!;
        // A missing id in a known table is `undefined` (a Map miss); an unknown version is `null`.
        expect(lookup().getMSLInfo(sidcFor(10, onlyD))).toBeUndefined();
        expect(lookup().getMSLInfo(sidcFor(11, onlyD))).not.toBeNull();
    });

    it("returns nothing for 12 (withdrawn) and unknown versions", () => {
        expect(lookup().getMSLInfo("12031000001211000000")).toBeNull();
        expect(lookup().getMSLInfo("99031000001211000000")).toBeNull();
    });

    it("reads 13 like 15 and 14 like 16", () => {
        expect(
            renderer()
                .RenderSVG("13031000001211000000", new Map(), new Map())!
                .getSVG()
                .replace("13031", ""),
        ).toBe(
            renderer()
                .RenderSVG("15031000001211000000", new Map(), new Map())!
                .getSVG()
                .replace("15031", ""),
        );
    });
});

describe("what each standard contains", () => {
    it("has these rows per standard and per mixed symbol set", () => {
        const sets = ["25", "45", "46", "47", "50", "60"];
        expect({
            10: { rows: ids(10).size, ...bySet(10, sets) },
            11: { rows: ids(11).size, ...bySet(11, sets) },
            15: { rows: ids(15).size, ...bySet(15, sets) },
            16: { rows: ids(16).size, ...bySet(16, sets) },
        }).toMatchInlineSnapshot(`
          {
            "10": {
              "25": 619,
              "45": 205,
              "46": 0,
              "47": 0,
              "50": 0,
              "60": 0,
              "rows": 1866,
            },
            "11": {
              "25": 577,
              "45": 205,
              "46": 206,
              "47": 1,
              "50": 5,
              "60": 7,
              "rows": 2019,
            },
            "15": {
              "25": 599,
              "45": 205,
              "46": 206,
              "47": 1,
              "50": 5,
              "60": 40,
              "rows": 2061,
            },
            "16": {
              "25": 646,
              "45": 0,
              "46": 0,
              "47": 0,
              "50": 0,
              "60": 14,
              "rows": 1604,
            },
          }
        `);
    });

    it("overlaps 2525D ch1 and APP-6D except for these ids", () => {
        const d = ids(11);
        const app6d = ids(10);
        expect({
            onlyIn2525Dch1: [...d].filter((id) => !app6d.has(id)).length,
            onlyInAPP6D: [...app6d].filter((id) => !d.has(id)).length,
        }).toMatchInlineSnapshot(`
          {
            "onlyIn2525Dch1": 242,
            "onlyInAPP6D": 89,
          }
        `);
    });
});

describe("every row of a standard draws", () => {
    function census(version: number) {
        let headers = 0,
            icons = 0,
            noIcon = 0,
            multipoint = 0;
        const noIconIds: string[] = [];
        for (const id of ids(version)) {
            const info = lookup().getMSLInfo(id, version);
            const sidc = sidcFor(version, id);
            if (info.getMaxPointCount() === 0) {
                headers++;
                continue;
            }
            if (SymbolUtilities.isMultiPoint(sidc)) multipoint++;
            if (renderer().CanRender(sidc, new Map())) icons++;
            else {
                noIcon++;
                noIconIds.push(id);
            }
        }
        return { headers, icons, noIcon, multipoint, noIconIds };
    }

    it("draws every non-header row as an icon, except the listed 'unspecified' and category rows", () => {
        const result = Object.fromEntries(
            [10, 11, 15, 16].map((v) => {
                const { noIconIds, ...counts } = census(v);
                return [v, v === 11 ? { ...counts, noIconIds } : counts];
            }),
        );
        expect(result).toMatchInlineSnapshot(`
          {
            "10": {
              "headers": 95,
              "icons": 1735,
              "multipoint": 338,
              "noIcon": 36,
            },
            "11": {
              "headers": 117,
              "icons": 1860,
              "multipoint": 416,
              "noIcon": 42,
              "noIconIds": [
                "01000000",
                "05000000",
                "10000000",
                "10120000",
                "10130000",
                "10140000",
                "10150000",
                "10170000",
                "10180000",
                "11000000",
                "15000000",
                "15140000",
                "15150000",
                "15160000",
                "15200000",
                "15210000",
                "15220000",
                "20000000",
                "20120000",
                "20120700",
                "30000000",
                "35000000",
                "36000000",
                "36140000",
                "40000000",
                "40110000",
                "40130000",
                "40130400",
                "40150000",
                "40180000",
                "50000000",
                "50110000",
                "51000000",
                "51110000",
                "52000000",
                "52110000",
                "53000000",
                "53110000",
                "54000000",
                "54110000",
                "60000000",
                "60110000",
              ],
            },
            "15": {
              "headers": 117,
              "icons": 1878,
              "multipoint": 435,
              "noIcon": 66,
            },
            "16": {
              "headers": 66,
              "icons": 1492,
              "multipoint": 312,
              "noIcon": 46,
            },
          }
        `);
    });

    it("has no weather (sets 45 and 46) in APP-6E (16)", () => {
        expect(bySet(16, ["45", "46"])).toEqual({ 45: 0, 46: 0 });
        expect(renderer().CanRender("16034500001101000000", new Map())).toBe(false);
        expect(renderer().CanRender("15034500001101000000", new Map())).toBe(true);
    });
});

describe("the 10 → 11 fallback", () => {
    it("parses every field of a D-family code the same at 10 and 11", () => {
        // 30 digits, every parsed field non-zero: context 1, identity 3, set 10, status 1,
        // HQTF 2, amplifier 11, entity 121100, modifiers 01/02, country 840.
        const code = "101310121112110001020000000840";
        expect(code).toHaveLength(30);
        const as11 = `11${code.slice(2)}`;
        for (const field of [
            "getContext",
            "getAffiliation",
            "getStandardIdentity",
            "getSymbolSet",
            "getStatus",
            "getHQTFD",
            "getAmplifierDescriptor",
            "getEntityCode",
            "getModifier1",
            "getModifier2",
            "getCountryCode",
        ] as const) {
            expect((SymbolID[field] as (s: string) => unknown)(as11), field).toBe(
                (SymbolID[field] as (s: string) => unknown)(code),
            );
        }
    });

    it("makes every 2525D-only id drawable when read as 11", () => {
        const app6d = ids(10);
        const onlyD = [...ids(11)].filter((id) => !app6d.has(id));
        const notDrawable = onlyD.filter((id) => {
            const info = lookup().getMSLInfo(id, 11);
            return info.getMaxPointCount() > 0 && !renderer().CanRender(sidcFor(11, id), new Map());
        });
        expect(notDrawable).toMatchInlineSnapshot(`
          [
            "50000000",
            "50110000",
            "51000000",
            "51110000",
            "52000000",
            "52110000",
            "53000000",
            "53110000",
            "54000000",
            "54110000",
            "60000000",
            "60110000",
          ]
        `);
    });
});
