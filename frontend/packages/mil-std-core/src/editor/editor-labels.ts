// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { TFunction } from "i18next";
import type { MilStdEditorLabels } from "./MilStdEditorContext.tsx";

/**
 * The keys the shared editor reads from a plugin's own translation namespace: the history
 * labels that name its subject ("No recent symbols yet"). Each plugin's bundle must hold every
 * one of them; the rest of the editor's strings are in the core's `mil-std` namespace.
 */
export const MIL_STD_OWN_LABEL_KEYS = [
    "history.enterLabel",
    "history.labelHelper",
    "history.noFavorites",
    "history.noFavoritesHint",
    "history.noRecents",
    "history.noRecentsHint",
    "history.noSearchResults",
] as const;

/** One of {@link MIL_STD_OWN_LABEL_KEYS}. */
export type MilStdOwnLabelKey = (typeof MIL_STD_OWN_LABEL_KEYS)[number];

/** The editor's labels a plugin's code rule does not decide: panel, history and preview. */
export type MilStdChromeLabels = Pick<
    MilStdEditorLabels,
    "favorite" | "recents" | "favorites" | "panel" | "history" | "preview"
>;

/**
 * The shared editor's panel, history and preview labels. The strings every plugin shares are read
 * from the core's `mil-std` namespace through `t`; `own` reads the plugin's own, named by
 * {@link MIL_STD_OWN_LABEL_KEYS} relative to its namespace. `save` labels the favorite
 * dialog's submit button.
 */
export function milStdChromeLabels(
    t: TFunction,
    own: (key: MilStdOwnLabelKey) => string,
    save: string,
): MilStdChromeLabels {
    const dialog = {
        title: t("mil-std:history.saveFavorite"),
        submitLabel: save,
        fieldLabel: t("mil-std:history.labelOptional"),
        placeholder: own("history.enterLabel"),
        helperText: own("history.labelHelper"),
    };
    return {
        recents: {
            search: t("mil-std:history.searchRecents"),
            empty: own("history.noRecents"),
            emptyHint: own("history.noRecentsHint"),
            noMatches: own("history.noSearchResults"),
            addFavorite: t("mil-std:history.addToFavorites"),
            removeFavorite: t("mil-std:history.removeFavorite"),
            dialog,
        },
        favorites: {
            search: t("mil-std:history.searchFavorites"),
            empty: own("history.noFavorites"),
            emptyHint: own("history.noFavoritesHint"),
            noMatches: own("history.noSearchResults"),
            remove: t("mil-std:history.removeFavorite"),
        },
        favorite: {
            add: t("mil-std:history.saveFavorite"),
            remove: t("mil-std:history.removeFavorite"),
            dialog,
        },
        panel: {
            pin: t("mil-std:editorPanel.pin"),
            unpin: t("mil-std:editorPanel.unpin"),
            collapse: t("mil-std:editorPanel.collapse"),
            expand: t("mil-std:editorPanel.expand"),
        },
        history: {
            recent: t("mil-std:history.recent"),
            favorites: t("mil-std:history.favorites"),
        },
        preview: {
            enlarge: t("mil-std:preview.enlarge"),
            title: t("mil-std:preview.title"),
        },
    };
}
