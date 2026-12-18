// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { RecentsGrid } from "@opencop/ui";
import type { ReactElement } from "react";
import { historySearchText, useHistoryView } from "./history-view.hook.ts";
import { useMilStdEditor } from "./MilStdEditorContext.tsx";

/**
 * The plugin's recent codes; one can be picked, or favorited with an optional name. `onPicked`
 * runs after a pick.
 */
export function RecentsList({ onPicked }: { onPicked?: () => void }): ReactElement {
    const { history, labels } = useMilStdEditor();
    const { describe, isSelected, onPick } = useHistoryView();

    return (
        <RecentsGrid
            items={history.recents}
            getSearchText={historySearchText}
            describe={describe}
            isSelected={isSelected}
            isFavorited={(entry) => history.favorites.some((f) => f.sidc === entry.sidc)}
            onPick={(entry) => {
                onPick(entry);
                onPicked?.();
            }}
            onFavorite={(entry, label) => {
                history.promoteRecentToFavorite(entry.id, label);
                if (label) history.updateRecentLabel(entry.sidc, label);
            }}
            onUnfavorite={(entry) => history.removeFavoriteByKey(entry.sidc)}
            labels={labels.recents}
        />
    );
}
