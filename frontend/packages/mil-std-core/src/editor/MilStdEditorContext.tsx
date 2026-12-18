// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type {
    FavoriteToggleLabels,
    FavoritesGridLabels,
    HistoryStore,
    RecentsGridLabels,
    ToolEditorShellLabels,
} from "@opencop/ui";
import { createContext, use, type ReactElement, type ReactNode } from "react";
import type { HistoryEntry } from "../history.ts";

/** Why the editor refuses a typed code: not a SIDC at all, or a SIDC the plugin's tool cannot draw. */
export type CodeRefusal = "invalid" | "not-found";

/** The editor's strings, in the plugin's own language and translation namespace. */
export interface MilStdEditorLabels {
    /** The code field's label. */
    code: string;
    /** Shown for a code that is not a SIDC. */
    invalid: string;
    /** Shown for a SIDC the plugin's tool cannot draw. */
    notFound: string;
    favorite: FavoriteToggleLabels;
    recents: RecentsGridLabels;
    favorites: FavoritesGridLabels;
    /** The editor panel's pin and collapse controls. */
    panel: ToolEditorShellLabels;
    /** The title bar's history dropdowns: the recent codes and the favorites. */
    history: { recent: string; favorites: string };
    /** The footer's preview: its button that opens the larger view, and that view's title. */
    preview: { enlarge: string; title: string };
}

/**
 * What the shared editor parts need from the plugin that mounts them: its own rules for a code,
 * its recents and favorites, its panel preference and its strings. The code being edited comes from the surrounding
 * `SidcProvider`. Nothing here knows which plugin or tool it serves.
 */
export interface MilStdEditor {
    /**
     * `null` when the plugin's tool accepts `code`, otherwise why not. It also decides whether a
     * saved recent or favorite can be picked, so a saved code that is not a 20-digit SIDC (an older
     * 2525C code, say) shows as a disabled tile.
     */
    refuse: (code: string) => CodeRefusal | null;
    /** The image for `code`: the plugin's preview, or its Not Found marker. */
    preview: (code: string) => string | null;
    /** The plugin's recents and favorites, with their actions, keyed by `entry.sidc`. */
    history: HistoryStore<HistoryEntry>;
    /** The editor panel collapses when the pointer leaves it; the plugin persists this. */
    autoHide: boolean;
    /** Called by the panel's pin control; the plugin saves the new value. */
    onAutoHideChange: (autoHide: boolean) => void;
    labels: MilStdEditorLabels;
}

const MilStdEditorContext = createContext<MilStdEditor | null>(null);

/** Provides the plugin's {@link MilStdEditor} to the shared editor parts below it. */
export function MilStdEditorProvider({
    value,
    children,
}: {
    value: MilStdEditor;
    children: ReactNode;
}): ReactElement {
    return <MilStdEditorContext value={value}>{children}</MilStdEditorContext>;
}

/** The plugin's {@link MilStdEditor}. Throws outside a {@link MilStdEditorProvider}. */
export function useMilStdEditor(): MilStdEditor {
    const editor = use(MilStdEditorContext);
    if (!editor) throw new Error("useMilStdEditor must be used within a MilStdEditorProvider");
    return editor;
}
