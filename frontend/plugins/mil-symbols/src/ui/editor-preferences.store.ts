// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { createEditorPreferencesStore } from "@opencop/mil-std-core/editor";
import { adoptLegacyEditorPreferences } from "../storage-adoption";

/** The `localStorage` key of the Symbol editor panel's preferences. */
export const EDITOR_PREFERENCES_STORAGE_KEY = "opencop.mil-symbols:editor-preferences";

/**
 * The Symbol editor panel's preferences: a store
 * {@link createSymbolEditorPreferencesStore} makes.
 */
export type SymbolEditorPreferencesStore = ReturnType<typeof createSymbolEditorPreferencesStore>;

/**
 * Makes the Symbol editor panel's preferences, saved under {@link EDITOR_PREFERENCES_STORAGE_KEY}.
 * It first adopts the preference saved at a legacy location, so the new store loads it.
 */
export function createSymbolEditorPreferencesStore() {
    adoptLegacyEditorPreferences(EDITOR_PREFERENCES_STORAGE_KEY);
    return createEditorPreferencesStore(EDITOR_PREFERENCES_STORAGE_KEY);
}
