// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { LabelDialog, type LabelDialogText } from "../overlays/LabelDialog";
import { HistoryGrid } from "./HistoryGrid";
import { HistoryTile, type HistoryTileView } from "./HistoryTile";

export interface RecentsGridLabels {
    search: string;
    empty: string;
    emptyHint?: string;
    noMatches: string;
    /** The favorite control on a tile that is not a favorite. */
    addFavorite: string;
    /** The favorite control on a tile that is a favorite. */
    removeFavorite: string;
    /** The dialog that asks for a favorite's optional label. */
    dialog: LabelDialogText;
}

export interface RecentsGridProps<T extends { id: string; label?: string }> {
    items: readonly T[];
    getSearchText: (item: T) => string;
    describe: (item: T) => HistoryTileView | null;
    isSelected: (item: T) => boolean;
    isFavorited: (item: T) => boolean;
    onPick: (item: T) => void;
    /** Called with the label the operator typed, or `undefined` when they left it blank. */
    onFavorite: (item: T, label: string | undefined) => void;
    onUnfavorite: (item: T) => void;
    labels: RecentsGridLabels;
}

/**
 * A picker's recently used items as a `HistoryGrid`. Each tile's star toggles the item as a
 * favorite; adding one first asks for an optional label, filled with the item's own.
 */
export function RecentsGrid<T extends { id: string; label?: string }>({
    items,
    getSearchText,
    describe,
    isSelected,
    isFavorited,
    onPick,
    onFavorite,
    onUnfavorite,
    labels,
}: RecentsGridProps<T>) {
    const [pending, setPending] = useState<T | null>(null);
    const [label, setLabel] = useState("");

    const close = () => {
        setPending(null);
        setLabel("");
    };

    return (
        <>
            <HistoryGrid
                items={items}
                getKey={(item) => item.id}
                getSearchText={getSearchText}
                searchPlaceholder={labels.search}
                emptyMessage={labels.empty}
                emptyHint={labels.emptyHint}
                noMatchesMessage={labels.noMatches}
                renderItem={(item) => {
                    const view = describe(item);
                    if (!view) return null;
                    const favorited = isFavorited(item);
                    return (
                        <HistoryTile
                            {...view}
                            selected={isSelected(item)}
                            onPick={() => onPick(item)}
                            action={{
                                kind: "favorite",
                                favorited,
                                label: favorited ? labels.removeFavorite : labels.addFavorite,
                                onClick: () => {
                                    if (favorited) {
                                        onUnfavorite(item);
                                    } else {
                                        setLabel(item.label ?? "");
                                        setPending(item);
                                    }
                                },
                            }}
                        />
                    );
                }}
            />
            <LabelDialog
                {...labels.dialog}
                open={pending !== null}
                onClose={close}
                onSubmit={(typed) => {
                    if (pending) onFavorite(pending, typed || undefined);
                    close();
                }}
                label={label}
                onLabelChange={setLabel}
            />
        </>
    );
}
