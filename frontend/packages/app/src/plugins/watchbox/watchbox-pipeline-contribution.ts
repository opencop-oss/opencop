// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { QueryClient } from "@tanstack/react-query";
import type { PipelineContribution } from "@opencop/contributions";
import { WatchboxPipeline } from "./WatchboxPipeline";
import { createWatchboxStore, WATCHBOX_STORE_ID } from "./watchbox.store";
import { followWatchboxDraft } from "./watchbox-draft";
import type { WatchboxPanelStore } from "./watchbox-panel.store";

/**
 * Draws the saved watchboxes, and the one being drawn, through the scene. Initializing
 * connects a store to the watchbox list query on `queryClient`, starts the pipeline over
 * it and hands the store the draft; disposing undoes each, the draft first so the
 * pipeline still hears it go. `panel` says what is selected, hovered and hidden.
 */
export function watchboxPipeline(
    queryClient: QueryClient,
    panel: WatchboxPanelStore,
): PipelineContribution {
    return {
        id: WATCHBOX_STORE_ID,
        create: ({ id, scene, sink, draft }) => {
            const store = createWatchboxStore(queryClient, id);
            const pipeline = new WatchboxPipeline({ scene, store, sink, panel });
            const undo: (() => void)[] = [];
            return {
                initialize() {
                    // Each undo is recorded before the step it undoes can throw part-way.
                    undo.push(store.connect());
                    undo.push(() => pipeline.dispose());
                    pipeline.initialize();
                    undo.push(followWatchboxDraft(store, draft));
                },
                dispose() {
                    // Every step runs even when one throws, so the list query is let go.
                    const errors: unknown[] = [];
                    for (const step of undo.splice(0).reverse()) {
                        try {
                            step();
                        } catch (error) {
                            errors.push(error);
                        }
                    }
                    if (errors.length)
                        throw new AggregateError(errors, "watchbox pipeline dispose");
                },
            };
        },
    };
}
