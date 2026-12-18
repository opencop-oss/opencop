// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { subscribeSessionLifecycle } from "~/features/map/interaction-runtime/session/session-lifecycle";
import { localEventSource } from "@opencop/elements";
import { useEventsEditingStore } from "./events-editing.store";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";

/**
 * The editing overlay follows the custody edit session: it opens (empty) the
 * moment a persisted element enters edit — synchronously, so `EventEditForm`
 * reads overlay state on its first render — and clears when that session
 * ends, however it ends. A custody-less edit (a finished measurement, a
 * watchbox polygon) is not an event edit and never opens it.
 *
 * A new local event opens on the session's default layer when `getMyLayerIds`
 * still lists it. A default the user has lost (the layer was deleted, or they
 * left it) is cleared instead; with no list loaded yet, nothing is pre-filled.
 */
export function attachEventsEditingPolicy(
    interaction: InteractionRuntime,
    getMyLayerIds: () => readonly string[] | undefined,
): () => void {
    return subscribeSessionLifecycle(interaction, (event) => {
        const { actions, defaultLayerId } = useEventsEditingStore.getState();
        switch (event.type) {
            case "edit-started": {
                if (!event.session.custody) return;
                const isNew =
                    event.session.isNew && event.session.ref.sourceId === localEventSource;
                if (!isNew || !defaultLayerId) return actions.enterEditMode(isNew);
                const myLayerIds = getMyLayerIds();
                if (!myLayerIds) return actions.enterEditMode(true);
                if (!myLayerIds.includes(defaultLayerId)) {
                    actions.setDefaultLayerId(null);
                    return actions.enterEditMode(true);
                }
                return actions.enterEditMode(true, defaultLayerId);
            }
            case "ended":
                if (event.session.kind === "edit" && event.session.custody) actions.clearOverlay();
                return;
            case "activated":
                return;
        }
    });
}
