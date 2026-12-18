// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { exit } from "~/features/map/interaction-runtime/session/commands";
import { getInteractionState } from "~/features/map/interaction-runtime/session/selectors";
import type { PanelRegistry } from "@opencop/contributions/host";
import { useMapbarStore } from "./mapbar.store";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";

/**
 * A panel that declares the tool whose controls it holds takes that tool's session with it:
 * when it stops being the open panel — closed, or replaced by another — while its tool's
 * draw or edit runs, the session ends. Left alone, the draft would sit behind a panel the
 * operator can no longer see, with no control left to reach it. A panel about to be
 * unregistered while it is open is closed first, while its registration still names its
 * tool, so its tool's session ends with it. Attached once per host, over its panels.
 */
export function attachPanelToolPolicy(
    interaction: InteractionRuntime,
    panelRegistry: PanelRegistry,
): () => void {
    const offRemoval = panelRegistry.onBeforeRemove(({ panel }) => {
        const mapbar = useMapbarStore.getState();
        if (mapbar.sidebarPanel === panel.id) mapbar.closePanel();
    });
    const offSwitch = useMapbarStore.subscribe((state, previous) => {
        if (state.sidebarPanel === previous.sidebarPanel || !previous.sidebarPanel) return;
        const toolId = panelRegistry
            .getEntries()
            .find(({ panel }) => panel.id === previous.sidebarPanel)?.panel.toolId;
        if (!toolId) return;
        const { session } = getInteractionState(interaction);
        if (session.kind !== "idle" && session.descriptorId === toolId) exit(interaction);
    });
    return () => {
        offRemoval();
        offSwitch();
    };
}
