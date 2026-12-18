// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { createStore, type StoreApi } from "zustand/vanilla";

/** What the Watchbox panel and the map share about the saved watchboxes. */
export type WatchboxPanelState = {
    /** The watchbox the panel shows in detail, labelled on the map. */
    readonly selected: string | null;
    /** The saved watchbox under the map's pointer; labelled too. */
    readonly hovered: string | null;
    /**
     * Whether disabled watchboxes are left out of the list and the map. Not persisted:
     * this filters on status, so a watchbox that becomes disabled later would vanish with
     * no cue that a filter, not a deletion, hides it.
     */
    readonly hideDisabled: boolean;
    select(id: string | null): void;
    hover(id: string | null): void;
    setHideDisabled(hideDisabled: boolean): void;
};

export type WatchboxPanelStore = StoreApi<WatchboxPanelState>;

/**
 * A fresh panel state, made each time the `watchbox` feature turns on and dropped with the
 * gate's registrations when it turns off, so a later turn on starts with nothing selected,
 * hovered or hidden.
 */
export function createWatchboxPanelStore(): WatchboxPanelStore {
    return createStore<WatchboxPanelState>()((set) => ({
        selected: null,
        hovered: null,
        hideDisabled: false,
        select: (id) => set({ selected: id }),
        hover: (id) => set({ hovered: id }),
        setHideDisabled: (hideDisabled) => set({ hideDisabled }),
    }));
}
