// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import { Polygon, type DraftObject } from "@opencop/elements";
import type { PipelineDraft } from "@opencop/contributions";
import { WATCHBOX_DRAFT_KEY, type WatchboxStore } from "./watchbox.store";
import { followWatchboxDraft } from "./watchbox-draft";

function fakeStore() {
    return { setDraft: vi.fn(), clearDraft: vi.fn() } as unknown as WatchboxStore & {
        setDraft: ReturnType<typeof vi.fn>;
        clearDraft: ReturnType<typeof vi.fn>;
    };
}

/** A draft the test sets, notifying its listener on each set. */
function fakeDraft() {
    let current: DraftObject | null = null;
    let listener: (() => void) | undefined;
    const unsubscribe = vi.fn();
    const draft: PipelineDraft = {
        get: () => current,
        subscribe: (next) => ((listener = next), unsubscribe),
    };
    const set = (next: DraftObject | null) => ((current = next), listener?.());
    return { draft, set, unsubscribe };
}

describe("followWatchboxDraft", () => {
    it("hands the store the draft on every change, and clears it when there is none", () => {
        const store = fakeStore();
        const { draft, set } = fakeDraft();
        followWatchboxDraft(store, draft);

        set(Polygon.create({ positions: [0, 0, 1, 0, 1, 1] }));
        set(null);

        expect(store.setDraft).toHaveBeenCalledWith(
            expect.objectContaining({ key: WATCHBOX_DRAFT_KEY, polygon: [0, 0, 1, 0, 1, 1] }),
        );
        expect(store.clearDraft).toHaveBeenCalledTimes(2);
    });

    it("unsubscribes and clears the draft when it stops following", () => {
        const store = fakeStore();
        const { draft, set, unsubscribe } = fakeDraft();
        set(Polygon.create({ positions: [0, 0, 1, 1] }));
        const stop = followWatchboxDraft(store, draft);
        store.clearDraft.mockClear();

        stop();

        expect(unsubscribe).toHaveBeenCalled();
        expect(store.clearDraft).toHaveBeenCalledTimes(1);
    });
});
