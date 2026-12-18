// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { createHistoryStore } from "@opencop/ui";
import { adoptLegacyHistory } from "../storage-adoption";
import { isHistoryEntry, type HistoryEntry } from "@opencop/mil-std-core";
import { SYMBOL_HISTORY_STORAGE_KEY } from "./history.util";

/** Symbol recents and favorites: a store {@link createSymbolHistoryStore} makes. */
export type SymbolHistoryStore = ReturnType<typeof createSymbolHistoryStore>;

/**
 * Makes the symbol recents and favorites, one entry per code, saved under
 * {@link SYMBOL_HISTORY_STORAGE_KEY}. It first adopts history saved at a legacy location,
 * then loads what is saved, synchronously: each store made holds what the last one saved.
 */
export function createSymbolHistoryStore() {
    adoptLegacyHistory(SYMBOL_HISTORY_STORAGE_KEY);
    return createHistoryStore<HistoryEntry>({
        name: SYMBOL_HISTORY_STORAGE_KEY,
        keyOf: (entry) => entry.sidc,
        isItem: isHistoryEntry,
    });
}
