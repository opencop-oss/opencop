// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    adoptLegacyStorage,
    historyEnvelope,
    readHistoryEnvelope,
    readLegacyJson,
} from "@opencop/mil-std-core";

export { adoptLegacyEditorPreferences } from "@opencop/mil-std-core";

/** Where the symbology plugin kept this data before the symbol tool moved into this plugin. */
const SYMBOLOGY_HISTORY = "opencop.plugin.opencop.symbology.symbol-history";

/** The symbol history's key from before plugins existed: a `persist` envelope. */
const PRE_PLUGIN_SYMBOL_HISTORY = "opencop:symbol-history";
/** Older still: favorites and recents as two arrays. */
const PRE_PLUGIN_FAVORITES = "opencop:symbol-favorites";
const PRE_PLUGIN_RECENTS = "opencop:symbol-recents";

/** The pre-plugin history keys. Only this adoption reads them, so it removes them. */
const PRE_PLUGIN_HISTORY_KEYS = [
    PRE_PLUGIN_SYMBOL_HISTORY,
    PRE_PLUGIN_FAVORITES,
    PRE_PLUGIN_RECENTS,
] as const;

/**
 * Adopt the symbol recents and favorites saved before this plugin existed into `key`: the
 * symbology plugin's copy first, then the pre-plugin envelope, then the oldest pair of lists.
 * The symbology plugin's copy is never removed; the pre-plugin keys are, once adopted.
 */
export function adoptLegacyHistory(key: string): void {
    adoptLegacyStorage(key, [
        { read: () => readHistoryEnvelope(SYMBOLOGY_HISTORY) },
        {
            read: () => readHistoryEnvelope(PRE_PLUGIN_SYMBOL_HISTORY),
            clear: PRE_PLUGIN_HISTORY_KEYS,
        },
        {
            read: () =>
                historyEnvelope(
                    readLegacyJson(PRE_PLUGIN_FAVORITES),
                    readLegacyJson(PRE_PLUGIN_RECENTS),
                ),
            clear: PRE_PLUGIN_HISTORY_KEYS,
        },
    ]);
}
