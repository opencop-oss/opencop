// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { createContext, use, type ReactElement, type ReactNode } from "react";
import {
    createSymbolEditorPreferencesStore,
    type SymbolEditorPreferencesStore,
} from "./editor-preferences.store";
import { createSymbolHistoryStore, type SymbolHistoryStore } from "./symbol-history.store";

/** The state one install of the symbols subject makes, shared by what it registers. */
export interface MilSymbolsStores {
    /** The symbol recents and favorites. */
    readonly history: SymbolHistoryStore;
    /** The Symbol editor panel's preferences. */
    readonly preferences: SymbolEditorPreferencesStore;
}

/** Makes the symbols subject's state. Each store loads what was saved before. */
export function createMilSymbolsStores(): MilSymbolsStores {
    return {
        history: createSymbolHistoryStore(),
        preferences: createSymbolEditorPreferencesStore(),
    };
}

const MilSymbolsContext = createContext<MilSymbolsStores | null>(null);

/** Gives the symbols subject's components the state of the current install. */
export function MilSymbolsProvider({
    stores,
    children,
}: {
    readonly stores: MilSymbolsStores;
    readonly children: ReactNode;
}): ReactElement {
    return <MilSymbolsContext value={stores}>{children}</MilSymbolsContext>;
}

/** The current install's stores. Throws outside a {@link MilSymbolsProvider}. */
export function useMilSymbolsStores(): MilSymbolsStores {
    const stores = use(MilSymbolsContext);
    if (!stores) throw new Error("useMilSymbolsStores must be used within a MilSymbolsProvider");
    return stores;
}
