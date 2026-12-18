// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { FavoritesGrid } from "@opencop/ui";
import type { ReactElement } from "react";
import { historySearchText, useHistoryView } from "./history-view.hook.ts";
import { useMilStdEditor } from "./MilStdEditorContext.tsx";

/**
 * The plugin's favorite codes; one can be picked or removed. `onPicked` runs after a pick.
 */
export function FavoritesList({ onPicked }: { onPicked?: () => void }): ReactElement {
    const { history, labels } = useMilStdEditor();
    const { describe, isSelected, onPick } = useHistoryView();

    return (
        <FavoritesGrid
            items={history.favorites}
            getSearchText={historySearchText}
            describe={describe}
            isSelected={isSelected}
            onPick={(entry) => {
                onPick(entry);
                onPicked?.();
            }}
            onRemove={(entry) => history.removeFavorite(entry.id)}
            labels={labels.favorites}
        />
    );
}
