// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PickResponse } from "@opencop/contributions";
import { useMapStore } from "~/features/map/core/map.store";
import { nativeOwner } from "~/features/contributions/contribution-guard";
import { attachHoverResponses } from "./hover-responses";
import { testHost } from "~/test/host";

/** The ids the host stores each test owner's response under, `opencop.<id>:<id>`. */
const REGIONS = "opencop.regions:regions";
const ZONES = "opencop.zones:zones";

const disposers: (() => void)[] = [];
const register = (id: string) => {
    const response = { onClick: vi.fn(), onHover: vi.fn() } satisfies PickResponse;
    const remove = testHost().registries.pickResponses.register(nativeOwner(`opencop.${id}`), {
        id,
        response,
    });
    disposers.push(remove);
    return { response, remove };
};
const hoverObject = (type: string, key: string) =>
    useMapStore.getState().hoverObject({ type, key });

beforeEach(() => useMapStore.getState().resetHover());
afterEach(() => {
    for (const dispose of disposers.splice(0).reverse()) dispose();
    useMapStore.getState().resetHover();
});

describe("attachHoverResponses", () => {
    it("tells the store's response when the pointer enters and leaves its objects, only on a change", () => {
        const { response } = register("regions");
        disposers.push(attachHoverResponses(testHost().registries.pickResponses));

        hoverObject(REGIONS, "r1");
        expect(response.onHover).toHaveBeenLastCalledWith({ type: REGIONS, key: "r1" });

        hoverObject(REGIONS, "r1");
        expect(response.onHover).toHaveBeenCalledTimes(1);

        hoverObject(REGIONS, "r2");
        expect(response.onHover.mock.calls).toEqual([
            [{ type: REGIONS, key: "r1" }],
            [null],
            [{ type: REGIONS, key: "r2" }],
        ]);

        useMapStore.getState().resetHover();
        expect(response.onHover).toHaveBeenLastCalledWith(null);
    });

    it("sends the leave when the pointer moves to an element or to another store's object", () => {
        const regions = register("regions");
        const zones = register("zones");
        disposers.push(attachHoverResponses(testHost().registries.pickResponses));

        hoverObject(REGIONS, "r1");
        useMapStore.getState().hover("element-key");
        expect(regions.response.onHover).toHaveBeenLastCalledWith(null);

        hoverObject(REGIONS, "r1");
        hoverObject(ZONES, "z1");
        expect(regions.response.onHover).toHaveBeenLastCalledWith(null);
        expect(zones.response.onHover).toHaveBeenLastCalledWith({ type: ZONES, key: "z1" });
    });

    it("sends the leave to a response removed while it holds the hover, and the enter to one registered under it", () => {
        disposers.push(attachHoverResponses(testHost().registries.pickResponses));
        hoverObject(REGIONS, "r1");

        const { response, remove } = register("regions");
        expect(response.onHover).toHaveBeenLastCalledWith({ type: REGIONS, key: "r1" });

        remove();
        expect(response.onHover).toHaveBeenLastCalledWith(null);
    });

    it("sends the leave when detached under the pointer", () => {
        const { response } = register("regions");
        const detach = attachHoverResponses(testHost().registries.pickResponses);
        hoverObject(REGIONS, "r1");

        detach();

        expect(response.onHover).toHaveBeenLastCalledWith(null);
    });
});
