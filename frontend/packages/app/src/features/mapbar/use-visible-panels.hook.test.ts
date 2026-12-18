// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { PlacementHint } from "@opencop/contributions";
import { afterEach, describe, expect, it } from "vitest";
import { act, renderHook } from "~/test";
import { nativeOwner } from "~/features/contributions/contribution-guard";

import { useVisiblePanels } from "./use-visible-panels.hook";
import { panels } from "./mapbar.config";
import { HOST_PANEL_IDS } from "./host-panel-ids.const";
import { testHost } from "~/test/host";

const removals: (() => void)[] = [];
const register = (id: string, placement?: PlacementHint) => {
    const remove = testHost().registries.panels.register(nativeOwner("opencop.test"), {
        id,
        labelKey: "mapbar.settings",
        Icon: () => null,
        Content: () => null,
        placement,
    });
    removals.push(remove);
    return remove;
};
const ids = (panels: { id: string }[]) => panels.map((panel) => panel.id);

afterEach(() => removals.splice(0).forEach((remove) => remove()));

describe("useVisiblePanels", () => {
    it("lists the mapbar's own panels in their layout's order", () => {
        const { result } = renderHook(() => useVisiblePanels());

        expect(ids(result.current)).toEqual([
            "overlays",
            "captures",
            "events",
            "map-filters",
            "filters",
            "notifications",
            "settings",
        ]);
    });

    it("places a registered panel before settings by default, and drops it when it is removed", () => {
        const { result } = renderHook(() => useVisiblePanels());

        let remove = () => {};
        act(() => {
            remove = register("contributed");
        });
        expect(ids(result.current).slice(-3)).toEqual([
            "notifications",
            "opencop.test:contributed",
            "settings",
        ]);

        act(remove);
        expect(ids(result.current)).not.toContain("opencop.test:contributed");
    });

    it("reserves exactly the mapbar's own panel ids", () => {
        expect(new Set(panels.map((panel) => panel.id))).toEqual(HOST_PANEL_IDS);
    });
});
