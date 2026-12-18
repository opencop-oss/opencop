// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it } from "vitest";
import { Point, toElementRef, type Element } from "@opencop/elements";
import { createActions, ElementStore } from "@opencop/ingest";
import { MapManager } from "~/features/map/MapManager";
import { useMapStore } from "~/features/map/core/map.store";

import { nativeOwner } from "~/features/contributions/contribution-guard";
import { clearWatchboxSelectionOnAct } from "./watchbox-click";
import { createWatchboxPanelStore } from "./watchbox-panel.store";
import { testHost } from "~/test/host";

/**
 * Watchbox's own selection follows every act of the map's selection, through the
 * context the app host hands it: the map manager performs the act, the map store
 * records it, the host's selection acts deliver it.
 */

const disposers: (() => void)[] = [];
let panel = createWatchboxPanelStore();

function setup() {
    panel = createWatchboxPanelStore();
    const elements = new ElementStore();
    const manager = new MapManager(elements, createActions(elements));
    const ctx = testHost().contextFor(nativeOwner("opencop.watchbox"));
    disposers.push(ctx.onSelectionAct(clearWatchboxSelectionOnAct(panel)));
    panel.getState().select("w1");
    return { manager, selected: () => panel.getState().selected };
}

const element = (): Element => Point.create({ position: [0, 0] });

afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose();
    useMapStore.getState().resetSelection();
});

describe("watchbox selection follows the map's selection acts", () => {
    it("clears on selecting an element, even the one already selected", () => {
        const { manager, selected } = setup();
        const point = element();
        manager.selectElement(point);
        expect(selected()).toBeNull();

        panel.getState().select("w1");
        manager.selectElement(point);

        expect(selected()).toBeNull();
    });

    it("clears on an empty-map click, even with nothing selected", () => {
        const { manager, selected } = setup();

        manager.handleEmptyClick();

        expect(selected()).toBeNull();
    });

    it("clears when the map is torn down", () => {
        const { manager, selected } = setup();

        manager.dispose();

        expect(selected()).toBeNull();
    });

    it("clears when anything selects another element in the store, as an alert link does", () => {
        const { selected } = setup();

        useMapStore.getState().select("src\0obj");

        expect(selected()).toBeNull();
    });

    it("clears when the selection is reset, as a live/historical switch does", () => {
        const { manager, selected } = setup();
        manager.selectElement(element());
        panel.getState().select("w1");

        manager.resetInteractionState();

        expect(selected()).toBeNull();
    });

    it("stays open when a restore reapplies the selection it already has", () => {
        const { manager, selected } = setup();
        const point = element();
        manager.selectElement(point);
        panel.getState().select("w1");

        manager.restoreSelection(toElementRef(point));

        expect(selected()).toBe("w1");
    });

    it("stops following once unsubscribed", () => {
        const { manager, selected } = setup();
        disposers.splice(0).forEach((dispose) => dispose());

        manager.handleEmptyClick();

        expect(selected()).toBe("w1");
    });
});
