// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { noop } from "lodash";
import type { Element } from "@opencop/elements";
import { createContainment } from "./containment.ts";
import { containElementMapper } from "./kinds.ts";
import { describeOrigin, nativeOwner, type ContributionOrigin } from "./origin.ts";

const OWNER = nativeOwner("opencop.fixture");

function mapperReturning(value: unknown) {
    const failures: ContributionOrigin[] = [];
    const containment = createContainment({
        log: { error: noop, warn: noop },
        onFailure: (origin) => failures.push(origin),
    });
    const mapper = containElementMapper(containment, OWNER, {
        type: "fixture-type",
        map: () => value as never,
    });
    return { map: () => mapper.map({} as Element, undefined), failures };
}

describe("containElementMapper's map", () => {
    it("passes an array of objects the host may decorate through as it is", () => {
        const primitives = [{ id: "a" }];
        expect(mapperReturning(primitives).map()).toBe(primitives);
    });

    it.each([
        ["not an array", { id: "a" }],
        ["a frozen array", Object.freeze([{ id: "a" }])],
        ["an array holding a frozen primitive", [Object.freeze({ id: "a" })]],
        ["an array holding no object", ["a"]],
    ])("draws nothing for %s, and reports it against the mapper", (_case, value) => {
        const { map, failures } = mapperReturning(value);

        expect(map()).toEqual([]);
        expect(failures.map(describeOrigin)).toEqual([
            "native:opencop.fixture:element-mapper/fixture-type:map",
        ]);
    });
});

describe("a mapper's select, in DEV", () => {
    function mapperSelecting(select: () => unknown, equalityFn?: (a: never, b: never) => boolean) {
        const failures: ContributionOrigin[] = [];
        const containment = createContainment({
            log: { error: noop, warn: noop },
            onFailure: (origin) => failures.push(origin),
        });
        const mapper = containElementMapper(containment, OWNER, {
            type: "fixture-type",
            map: () => [],
            selector: { select, equalityFn },
        });
        const state = { units: "metric", icons: {}, text: { size: 1 }, view: {} } as never;
        return { select: () => mapper.selector!.select(state), failures };
    }

    it("reports once a select that picks an unequal value from the same state", () => {
        const { select, failures } = mapperSelecting(() => ({ size: 1 }));

        select();
        select();

        expect(failures.map(describeOrigin)).toEqual([
            "native:opencop.fixture:element-mapper/fixture-type:invariant:select",
        ]);
    });

    it("accepts a fresh value its equalityFn calls equal", () => {
        const { select, failures } = mapperSelecting(
            () => ({ size: 1 }),
            (a: { size: number }, b: { size: number }) => a.size === b.size,
        );

        select();

        expect(failures).toEqual([]);
    });
});
