// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from "vitest";
import { Point } from "@opencop/elements";
import { nativeOwner } from "~/features/contributions/contribution-guard";
import { pickResponseFor, type PickTarget, type StorePickTarget } from "./pick-responses";
import { testHost } from "~/test/host";

/**
 * Ambient's click dispatch: the response registered for the id the nearest
 * hit declared receives a click that has no element beneath — elements first
 * is the arbiter's rule, and empty ground is nobody's.
 */

const target = (overrides: Partial<PickTarget> = {}): PickTarget => ({
    screen: { x: 0, y: 0 },
    hit: null,
    elements: [],
    ...overrides,
});

/** A hit drawn for an object of the store `responseId`, or — for `null` — by a layer outside the scene. */
const hit = (responseId: string | null): PickTarget["hit"] =>
    responseId === null
        ? { responseId: null, ref: null }
        : { responseId, ref: { type: responseId, key: "k" } };

const OWNER = nativeOwner("opencop.regions");
/** The id the host stores `OWNER`'s "regions" response under, which a hit answers with. */
const REGIONS = "opencop.regions:regions";

const response = () => ({ onClick: vi.fn() });

const disposers: Array<() => void> = [];
const register = (id: string, r: ReturnType<typeof response>) => {
    const dispose = testHost().registries.pickResponses.register(OWNER, { id, response: r });
    disposers.push(dispose);
    return dispose;
};

/** A click on one of `OWNER`'s "regions" objects, with nothing beneath. */
const REGIONS_CLICK = {
    screen: { x: 0, y: 0 },
    hit: { responseId: REGIONS, ref: { type: REGIONS, key: "k" } },
    elements: [],
} satisfies StorePickTarget;

/** Whether the response found for a click on a "regions" object is `r`: the host holds it contained, so it is called through. */
const answeredBy = (r: ReturnType<typeof response>): boolean => {
    pickResponseFor(testHost().registries.pickResponses, REGIONS_CLICK)?.onClick(REGIONS_CLICK);
    return r.onClick.mock.calls.length > 0;
};

afterEach(() => {
    disposers.splice(0).forEach((dispose) => dispose());
});

describe("pickResponseFor", () => {
    it("a click on a hit that declared a registered id, with nothing beneath, is that response's", () => {
        const regions = response();
        register("regions", regions);
        expect(answeredBy(regions)).toBe(true);
    });

    it("elements first: an element under the pointer wins over a declared hit drawn above it", () => {
        register("regions", response());
        const t = target({ hit: hit(REGIONS), elements: [Point.create({ position: [0, 0] })] });
        expect(pickResponseFor(testHost().registries.pickResponses, t)).toBeUndefined();
    });

    it("empty ground, a hit that declared no id, and an id nothing registered for are all nobody's", () => {
        register("regions", response());
        expect(pickResponseFor(testHost().registries.pickResponses, target())).toBeUndefined();
        expect(
            pickResponseFor(testHost().registries.pickResponses, target({ hit: hit(null) })),
        ).toBeUndefined();
        expect(
            pickResponseFor(testHost().registries.pickResponses, target({ hit: hit("other") })),
        ).toBeUndefined();
    });

    it("refuses a second registration for one id, naming its holder — a collision at registration, never a tie at click time", () => {
        const first = response();
        register("regions", first);

        expect(() => register("regions", response())).toThrow(
            /"opencop.regions:regions" is already held by "opencop.regions"/,
        );
        expect(answeredBy(first)).toBe(true);
    });

    it("the disposer withdraws the response, and frees the id", () => {
        const dispose = register("regions", response());
        dispose();
        expect(
            pickResponseFor(testHost().registries.pickResponses, target({ hit: hit(REGIONS) })),
        ).toBeUndefined();

        const second = response();
        register("regions", second);
        expect(answeredBy(second)).toBe(true);
    });
});
