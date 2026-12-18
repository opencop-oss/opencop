// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ContributionContext } from "@opencop/contributions";
import { watchboxDescriptor } from "./watchbox.descriptor";
import { watchboxFeature } from "./watchbox.feature";
import { clearWatchboxSelectionOnAct, watchboxPickResponse } from "./watchbox-click";
import { WATCHBOX_PANEL_ID, WATCHBOX_TOOL_ID } from "./watchbox-ids.const";
import { TbRadar } from "react-icons/tb";
import { WatchboxPanel } from "./WatchboxPanel";
import { WatchboxProvider } from "./WatchboxContext";
import { createWatchboxStores } from "./watchbox-stores";
import { WATCHBOX_STORE_ID } from "./watchbox.store";
import { watchboxPipeline } from "./watchbox-pipeline-contribution";
import { WatchboxAlerts } from "./WatchboxAlerts";
import { watchboxTranslations } from "./watchbox-translations";

/** The id the watchbox alerts service registers under. */
export const WATCHBOX_ALERTS_SERVICE_ID = "watchbox-alerts";

/**
 * Availability is registration: the alert toasts, the pipeline drawing the
 * watchboxes, the click on a saved watchbox, the mapbar panel and the watchbox
 * tool are registered through `ctx.whileAvailable`, so they exist exactly while
 * the `watchbox` feature is available to this caller: a caller outside its
 * audience gets no alert toasts, and nor does anyone while app metadata has not
 * loaded (the gate reads that as off). The detections themselves stay on the
 * server, where the watchbox's detail lists them. The gate removes them in
 * reverse, so the tool goes first and the runtime exits a running session before
 * its drawing goes: a flag flip mid-draw cannot strand a draft.
 *
 * Each turn on makes its own state, the panel's (what is selected, hovered and
 * hidden), the mutes, the alerts already handled and the detection recorder, and
 * hands it to what it registers; a turn off drops it
 * with them, so a later turn on starts with nothing selected. The mutes are
 * persisted, so each turn on loads the ones saved before.
 *
 * Watchbox has no toolbar button (it registers no toolbar item for its tool);
 * its "Create watchbox" controls live in `WatchboxPanel` and call `activate()`
 * unconditionally. They are unreachable while the flag is off because the panel
 * is not registered then, so the mapbar lists no toggle for it. `activate()`
 * also refuses an unregistered id, as defense in depth.
 *
 * Returns a disposer that closes the gate and removes the translations.
 */
export function installWatchbox(ctx: ContributionContext): () => void {
    // Before the gated contributions, whose keys it holds.
    const removeTranslations = ctx.registerTranslations(watchboxTranslations);
    const closeGate = ctx.whileAvailable(watchboxFeature.id, (gated) => {
        const stores = createWatchboxStores(ctx.queryClient);
        const { panel } = stores;
        // Each made once per turn on, not per render: its identity holds for the whole turn on.
        const Alerts = () => (
            <WatchboxProvider stores={stores}>
                <WatchboxAlerts />
            </WatchboxProvider>
        );
        const Content = () => (
            <WatchboxProvider stores={stores}>
                <WatchboxPanel />
            </WatchboxProvider>
        );
        gated.registerBackgroundService({ id: WATCHBOX_ALERTS_SERVICE_ID, Component: Alerts });
        gated.onSelectionAct(clearWatchboxSelectionOnAct(panel));
        gated.registerPipeline(watchboxPipeline(ctx.queryClient, panel));
        gated.registerPickResponse(WATCHBOX_STORE_ID, watchboxPickResponse(gated.panels, panel));
        gated.registerPanel({
            id: WATCHBOX_PANEL_ID,
            labelKey: "watchbox:mapbar.watchbox",
            Icon: TbRadar,
            Content,
            // No placement: last before the mapbar's own settings, every panel's default.
            // Its controls start and save the watchbox draw; closing it ends the draw.
            toolId: WATCHBOX_TOOL_ID,
        });
        gated.registerTool(watchboxDescriptor);
    });

    return () => {
        closeGate();
        removeTranslations();
    };
}
