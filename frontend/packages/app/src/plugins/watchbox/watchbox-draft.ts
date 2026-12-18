// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { PipelineDraft } from "@opencop/contributions";
import { watchboxDraftOf, type WatchboxStore } from "./watchbox.store";

/**
 * Hands the watchbox being drawn to `store` while `draft` has one: set on every change,
 * cleared when it ends. Returns the stop, which clears it too.
 */
export function followWatchboxDraft(store: WatchboxStore, draft: PipelineDraft): () => void {
    const sync = () => {
        const current = draft.get();
        if (current) store.setDraft(watchboxDraftOf(current));
        else store.clearDraft();
    };
    sync();
    const unsubscribe = draft.subscribe(sync);
    return () => {
        unsubscribe();
        store.clearDraft();
    };
}
