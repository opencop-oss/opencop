// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { create } from "zustand";
import { persist } from "zustand/middleware";

/** An editor panel's preferences. */
export interface EditorPreferences {
    /** The panel collapses when the pointer leaves it. */
    autoHide: boolean;
    setAutoHide: (autoHide: boolean) => void;
}

/** An editor panel's preferences, saved in `localStorage` under `name` and loaded when created. */
export function createEditorPreferencesStore(name: string) {
    return create<EditorPreferences>()(
        persist((set) => ({ autoHide: false, setAutoHide: (autoHide) => set({ autoHide }) }), {
            name,
            partialize: ({ autoHide }) => ({ autoHide }),
            merge: (persisted, current) => ({
                ...current,
                autoHide: (persisted as Partial<EditorPreferences> | undefined)?.autoHide === true,
            }),
        }),
    );
}
