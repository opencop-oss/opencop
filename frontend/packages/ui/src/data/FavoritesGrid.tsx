// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box } from "@chakra-ui/react";
import { useRef } from "react";
import { HistoryGrid } from "./HistoryGrid";
import { HistoryTile, type HistoryTileView } from "./HistoryTile";

export interface FavoritesGridLabels {
    search: string;
    empty: string;
    emptyHint?: string;
    noMatches: string;
    /** The remove control on each tile. */
    remove: string;
}

export interface FavoritesGridProps<T extends { id: string }> {
    items: readonly T[];
    getSearchText: (item: T) => string;
    describe: (item: T) => HistoryTileView | null;
    isSelected: (item: T) => boolean;
    onPick: (item: T) => void;
    onRemove: (item: T) => void;
    labels: FavoritesGridLabels;
}

/**
 * A picker's saved favorites as a `HistoryGrid`, each tile with a remove control. Removing a
 * favorite moves focus to the grid, because the focused remove control leaves with its tile.
 */
export function FavoritesGrid<T extends { id: string }>({
    items,
    getSearchText,
    describe,
    isSelected,
    onPick,
    onRemove,
    labels,
}: FavoritesGridProps<T>) {
    const gridRef = useRef<HTMLDivElement>(null);

    return (
        <Box
            ref={gridRef}
            tabIndex={-1}
            w="full"
            outline="none"
            _focusVisible={{
                outline: "2px solid",
                outlineColor: "brand.focusRing",
                outlineOffset: "-2px",
            }}
        >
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
                    return (
                        <HistoryTile
                            {...view}
                            selected={isSelected(item)}
                            onPick={() => onPick(item)}
                            action={{
                                kind: "remove",
                                label: labels.remove,
                                onClick: () => {
                                    // Before the tile unmounts, or focus falls to <body>.
                                    gridRef.current?.focus({ preventScroll: true });
                                    onRemove(item);
                                },
                            }}
                        />
                    );
                }}
            />
        </Box>
    );
}
