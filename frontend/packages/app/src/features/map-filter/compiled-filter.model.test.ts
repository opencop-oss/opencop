// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Element, IconStyle, PointGeometry, PointStyle } from "@opencop/elements";
import {
    compile,
    EqualsExpression,
    ExistsExpression,
    InExpression,
    MatchesMaskExpression,
    SubstringInExpression,
} from "./compiled-filter.model";
import type { MapFilter } from "./map-filter.store";

describe("compiled-filters", () => {
    const element = new Element({
        type: "point",
        displayName: "null",
        geometry: new PointGeometry([0, 0]),
        style: new PointStyle({ color: "", radius: 0 }),
    });

    const baseFilter = {
        name: "null",
        combine: "ALL",
    } as const;

    it("compiles equals correctly", () => {
        const filter: MapFilter = {
            ...baseFilter,
            predicates: [
                {
                    operation: "EQUALS",
                    path: "properties.opencop.displayName",
                    values: ["value"],
                },
            ],
        };

        const compiled = compile(filter);
        expect(compiled.predicates[0]).toBeInstanceOf(EqualsExpression);
        const equals = compiled.predicates[0] as EqualsExpression;
        expect(equals.value).toBe("value");
        expect(compiled.execute({ element })).toBe(false);
    });
    it("compiles exists correctly", () => {
        const filter: MapFilter = {
            ...baseFilter,
            predicates: [
                {
                    operation: "EXISTS",
                    path: "properties.opencop.displayName",
                },
            ],
        };

        const compiled = compile(filter);
        expect(compiled.predicates[0]).toBeInstanceOf(ExistsExpression);
        expect(compiled.execute({ element })).toBe(true);
    });
    it("compiles in correctly", () => {
        const filter: MapFilter = {
            ...baseFilter,
            predicates: [
                {
                    operation: "IN",
                    path: "properties.opencop.displayName",
                    values: ["null", "something", "else"],
                },
            ],
        };

        const compiled = compile(filter);
        expect(compiled.predicates[0]).toBeInstanceOf(InExpression);
        expect(compiled.execute({ element })).toBe(true);
    });
    it("compiles substring in correctly", () => {
        const filter: MapFilter = {
            ...baseFilter,
            predicates: [
                {
                    operation: "SUBSTRING_IN",
                    path: "properties.opencop.displayName",
                    values: ["null", "something", "else"],
                    offset: 0,
                    length: 4,
                },
            ],
        };

        const compiled = compile(filter);
        expect(compiled.predicates[0]).toBeInstanceOf(SubstringInExpression);
        const substringIn = compiled.predicates[0] as SubstringInExpression;
        expect(substringIn.start).toBe(0);
        expect(substringIn.end).toBe(4);
        expect(substringIn.values).toEqual(["null", "something", "else"]);
        expect(compiled.execute({ element })).toBe(true);
    });
    it("routes a missing field through substring in's negation, matching backend behavior", () => {
        // The symbol path is the only one that can be absent: `getCode()` returns
        // `string | undefined`, where `getDisplayName()` falls back to "New <type>".
        // Sole predicate on purpose — a sibling under ALL would short-circuit and mask this.
        const substringIn = (negate: boolean): MapFilter => ({
            ...baseFilter,
            predicates: [
                {
                    operation: "SUBSTRING_IN",
                    path: "properties.opencop.element.symbol",
                    values: ["10"],
                    offset: 0,
                    length: 2,
                    negate,
                },
            ],
        });

        // `element` is a point with no code, so the accessor returns undefined.
        expect(compile(substringIn(false)).execute({ element })).toBe(false);
        // The absent field is not a hard `false` — negation flips it, as it does for the
        // other operations. Restoring that `return false` fails this assertion alone.
        expect(compile(substringIn(true)).execute({ element })).toBe(true);
    });
    it("compiles matches mask to compare only the fixed positions, trailing wildcards optional", () => {
        const withCode = (sidc: string) => {
            const symbol = new Element({
                type: "symbol",
                displayName: sidc,
                geometry: new PointGeometry([0, 0]),
                style: new IconStyle({ size: 1, angle: 0 }),
            });
            symbol.setCode(sidc);
            return symbol;
        };
        const matchesMask = (negate: boolean): MapFilter => ({
            ...baseFilter,
            predicates: [
                {
                    operation: "MATCHES_MASK",
                    path: "properties.opencop.element.symbol",
                    values: ["???610????1211??????", "S?G?UCI????????"],
                    negate,
                },
            ],
        });

        const compiled = compile(matchesMask(false));
        expect(compiled.predicates[0]).toBeInstanceOf(MatchesMaskExpression);
        expect(compiled.execute({ element: withCode("10061000001211040000") })).toBe(true);
        expect(compiled.execute({ element: withCode("10031000001211040000") })).toBe(false);
        expect(compiled.execute({ element: withCode("SFGPUCI--------") })).toBe(true);
        expect(compiled.execute({ element: withCode("SFGPUCR--------") })).toBe(false);
        // A 30-digit code carries the 20-digit code first.
        expect(compiled.execute({ element: withCode("100610000012110400000000000840") })).toBe(
            true,
        );
        // A code cut short still matches once it reaches the last fixed character...
        expect(compiled.execute({ element: withCode("SFGPUCI----") })).toBe(true);
        // ...and not before it.
        expect(compiled.execute({ element: withCode("1006100000121") })).toBe(false);
        expect(compiled.execute({ element })).toBe(false);
        expect(compile(matchesMask(true)).execute({ element })).toBe(true);
        // TAK writes 2525C codes lowercase; a case-insensitive predicate still matches them.
        const caseInsensitive = compile({
            ...matchesMask(false),
            predicates: [{ ...matchesMask(false).predicates[0], caseInsensitive: true }],
        });
        expect(caseInsensitive.execute({ element: withCode("sfgpuci--------") })).toBe(true);
        // The ASCII parity case the watchbox evaluator pins too: mask `?X` against `ix`.
        const asciiMask = (caseInsensitive: boolean) =>
            compile({
                ...baseFilter,
                predicates: [
                    {
                        operation: "MATCHES_MASK",
                        path: "properties.opencop.element.symbol",
                        values: ["?X"],
                        caseInsensitive,
                    },
                ],
            });
        expect(asciiMask(true).execute({ element: withCode("ix") })).toBe(true);
        expect(asciiMask(false).execute({ element: withCode("ix") })).toBe(false);
        // A digit-only pattern never matches a letter code, so negating it keeps 2525C symbols,
        // as the watchbox evaluator does.
        const dOnly = compile({
            ...baseFilter,
            predicates: [
                {
                    operation: "MATCHES_MASK",
                    path: "properties.opencop.element.symbol",
                    values: ["???610??????????????"],
                    negate: true,
                },
            ],
        });
        expect(dOnly.execute({ element: withCode("SHGPUCI--------") })).toBe(true);
        expect(dOnly.execute({ element: withCode("10061000001211000000") })).toBe(false);
    });
    it("compiles negated predicate correctly", () => {
        const filter: MapFilter = {
            ...baseFilter,
            predicates: [
                {
                    operation: "EXISTS",
                    path: "properties.opencop.displayName",
                    negate: true,
                },
            ],
        };

        const compiled = compile(filter);
        expect(compiled.predicates[0]).toBeInstanceOf(ExistsExpression);
        expect(compiled.execute({ element })).toBe(false);
    });
    it("compiles caseInsensitive predicate correctly", () => {
        const filter: MapFilter = {
            ...baseFilter,
            predicates: [
                {
                    operation: "EQUALS",
                    path: "properties.opencop.displayName",
                    values: ["NULL"],
                    caseInsensitive: true,
                },
            ],
        };

        const compiled = compile(filter);
        expect(compiled.predicates[0]).toBeInstanceOf(EqualsExpression);
        expect(compiled.execute({ element })).toBe(true);
    });
    it("compiles a complex filter", () => {
        const filter: MapFilter = {
            ...baseFilter,
            predicates: [
                {
                    operation: "SUBSTRING_IN",
                    path: "properties.opencop.displayName",
                    values: ["null"],
                    offset: 0,
                    length: 4,
                },
                {
                    operation: "IN",
                    path: "properties.opencop.displayName",
                    values: ["null"],
                },
                {
                    operation: "EXISTS",
                    path: "properties.opencop.displayName",
                },
                {
                    operation: "EQUALS",
                    path: "properties.opencop.displayName",
                    values: ["null"],
                },
                {
                    operation: "EXISTS",
                    path: "properties.opencop.element.symbol",
                },
                {
                    operation: "SUBSTRING_IN",
                    path: "properties.opencop.element.symbol",
                    values: ["10", "00", "01"],
                    offset: 0,
                    length: 2,
                },
                {
                    operation: "IN",
                    path: "properties.opencop.element.symbol",
                    values: ["10031000001211000000"],
                },
            ],
        };

        const compiled = compile(filter);
        const predicates = compiled.predicates;

        expect(predicates[0]).toBeInstanceOf(SubstringInExpression);
        expect(predicates[1]).toBeInstanceOf(InExpression);
        expect(predicates[2]).toBeInstanceOf(ExistsExpression);
        expect(predicates[3]).toBeInstanceOf(EqualsExpression);
        expect(predicates[4]).toBeInstanceOf(ExistsExpression);
        expect(predicates[5]).toBeInstanceOf(SubstringInExpression);
        expect(predicates[6]).toBeInstanceOf(InExpression);

        const first = new Element({
            type: "symbol",
            displayName: "null",
            code: "10031000001211000000",
            geometry: new PointGeometry([0, 0]),
            style: new IconStyle({}),
        });

        expect(compiled.execute({ element: first })).toBe(true);

        const second = new Element({
            type: "symbol",
            displayName: "null",
            code: "11031000001211000000",
            geometry: new PointGeometry([0, 0]),
            style: new IconStyle({}),
        });

        expect(compiled.execute({ element: second })).toBe(false);

        const third = new Element({
            type: "symbol",
            code: "00031000001211000000",
            geometry: new PointGeometry([0, 0]),
            style: new IconStyle({}),
        });

        expect(compiled.execute({ element: third })).toBe(false);
    });
    it("matches when any predicate passes under ANY", () => {
        const filter: MapFilter = {
            ...baseFilter,
            combine: "ANY",
            predicates: [
                { operation: "EQUALS", path: "properties.opencop.displayName", values: ["nope"] },
                { operation: "EXISTS", path: "properties.opencop.displayName" },
            ],
        };
        expect(compile(filter).execute({ element })).toBe(true);
    });

    it("treats an empty ANY filter as matching everything", () => {
        expect(
            compile({ ...baseFilter, combine: "ANY", predicates: [] }).execute({ element }),
        ).toBe(true);
    });
});
