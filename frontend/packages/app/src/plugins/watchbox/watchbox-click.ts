// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { PanelControl, PickResponse, SelectionAct } from "@opencop/contributions";
import { WATCHBOX_PANEL_ID } from "./watchbox-ids.const";
import type { WatchboxPanelStore } from "./watchbox-panel.store";
import { WATCHBOX_DRAFT_KEY } from "./watchbox.store";

/**
 * What a click on a saved watchbox does — open the Watchbox panel on it — and what
 * hovering one does — label it. Registered by `installWatchbox` under the watchbox
 * store's id, so the click reaches here only while nothing owns the pointer and no
 * element sits under it — a symbol inside a watchbox is still the symbol's click.
 * Hover follows the pointer's nearest hit. Both write the install's `panel` state.
 */
export function watchboxPickResponse(
    panels: PanelControl,
    panel: WatchboxPanelStore,
): PickResponse {
    return {
        onClick: (target) => {
            const watchboxId = target.hit.ref.key;
            // The watchbox being drawn is not a saved one: there is nothing to open.
            if (watchboxId === WATCHBOX_DRAFT_KEY) return;
            panels.open(WATCHBOX_PANEL_ID);
            panel.getState().select(watchboxId);
        },
        onHover: (ref) => {
            // Nor anything to label.
            const watchboxId = ref && ref.key !== WATCHBOX_DRAFT_KEY ? ref.key : null;
            panel.getState().hover(watchboxId);
        },
    };
}

/**
 * Keeps the panel's selected watchbox in step with the rest of map selection:
 * any act of the map's selection — picking an element, even the one already
 * selected, an empty-map click, a clear — clears it, so one thing is selected
 * on the map at a time. A watchbox's own click is not a map selection act, so
 * opening one leaves it selected until something else acts. Returns the selection-act
 * listener for the install's `panel` state.
 */
export function clearWatchboxSelectionOnAct(
    panel: WatchboxPanelStore,
): (act: SelectionAct) => void {
    return () => panel.getState().select(null);
}
