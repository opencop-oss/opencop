// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { queryClient } from "~/queryClient";
import { layerQueries } from "~/features/layers/layers.queries";
import { attachEventsEditingPolicy } from "./events-editing.policy";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";

/**
 * The events feature's install-time act. Events is a host feature, not a
 * subject — it registers no tool and no renderer — but it does react to the
 * interaction session (the editing overlay follows a custody edit), and that
 * reaction is the feature's to attach where it composes, as the host attaches
 * its panel-tool policy (`attachPanelToolPolicy`). The runtime attaches no
 * feature policy.
 *
 * Returns the detach; the composition root does not call it today (native
 * installers live for the app's lifetime), but the shape is the one an
 * HMR-safe root will need.
 */
export function installEvents(interaction: InteractionRuntime): () => void {
    // No role filter: the layer combobox allows viewer-only layers too, so the default matches it.
    return attachEventsEditingPolicy(interaction, () =>
        queryClient.getQueryData(layerQueries.myList().queryKey)?.map((l) => l.layerId),
    );
}
