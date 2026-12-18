// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StorePickTarget } from "@opencop/contributions";
import { watchboxPickResponse } from "./watchbox-click";
import { WATCHBOX_PANEL_ID } from "./watchbox-ids.const";
import { createWatchboxPanelStore, type WatchboxPanelStore } from "./watchbox-panel.store";
import { WATCHBOX_DRAFT_KEY, WATCHBOX_STORE_ID } from "./watchbox.store";

/** A click on the watchbox keyed `key`, as the runtime hands it to the response. */
const clickOn = (key: string): StorePickTarget => ({
    screen: { x: 0, y: 0 },
    hit: { responseId: WATCHBOX_STORE_ID, ref: { type: WATCHBOX_STORE_ID, key } },
    elements: [],
});

let panel: WatchboxPanelStore;

beforeEach(() => {
    panel = createWatchboxPanelStore();
});

describe("watchboxPickResponse", () => {
    const panels = () => ({ open: vi.fn() });

    it("a click on a saved watchbox opens the Watchbox panel on it", () => {
        const control = panels();

        watchboxPickResponse(control, panel).onClick(clickOn("w1"));

        expect(control.open).toHaveBeenCalledWith(WATCHBOX_PANEL_ID);
        expect(panel.getState().selected).toBe("w1");
    });

    it("a click on the watchbox being drawn does nothing", () => {
        const control = panels();

        watchboxPickResponse(control, panel).onClick(clickOn(WATCHBOX_DRAFT_KEY));

        expect(control.open).not.toHaveBeenCalled();
        expect(panel.getState().selected).toBeNull();
    });
});

describe("watchboxPickResponse hover", () => {
    const onHover: ReturnType<typeof watchboxPickResponse>["onHover"] = (ref) =>
        watchboxPickResponse({ open: vi.fn() }, panel).onHover?.(ref);
    const ref = (key: string) => ({ type: WATCHBOX_STORE_ID, key });

    it("labels the hovered saved watchbox, and clears the label on the leave", () => {
        onHover?.(ref("w1"));
        expect(panel.getState().hovered).toBe("w1");

        onHover?.(null);
        expect(panel.getState().hovered).toBeNull();
    });

    it("labels nothing over the watchbox being drawn", () => {
        onHover?.(ref(WATCHBOX_DRAFT_KEY));

        expect(panel.getState().hovered).toBeNull();
    });
});
