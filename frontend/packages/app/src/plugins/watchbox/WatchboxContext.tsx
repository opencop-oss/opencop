// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { createContext, use, type ReactElement, type ReactNode } from "react";
import { useStore } from "zustand";
import type { WatchboxMuteStoreState } from "./watchbox-mute.store";
import type { WatchboxPanelState } from "./watchbox-panel.store";
import type { WatchboxStores } from "./watchbox-stores";

const WatchboxContext = createContext<WatchboxStores | null>(null);

/** Gives watchbox's components the state of the current turn on. */
export function WatchboxProvider({
    stores,
    children,
}: {
    readonly stores: WatchboxStores;
    readonly children: ReactNode;
}): ReactElement {
    return <WatchboxContext value={stores}>{children}</WatchboxContext>;
}

/** The current turn on's stores, for reads inside callbacks. Throws outside the provider. */
export function useWatchboxStores(): WatchboxStores {
    const stores = use(WatchboxContext);
    if (!stores) throw new Error("useWatchboxStores must be used within a WatchboxProvider");
    return stores;
}

/** Select from the panel state, re-rendering when the selection changes. */
export function useWatchboxPanel<T>(selector: (state: WatchboxPanelState) => T): T {
    return useStore(useWatchboxStores().panel, selector);
}

/** Select from the mutes, re-rendering when the selection changes. */
export function useWatchboxMutes<T>(selector: (state: WatchboxMuteStoreState) => T): T {
    return useStore(useWatchboxStores().mutes, selector);
}
