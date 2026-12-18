// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, Text, VStack } from "@chakra-ui/react";
import { Fragment, type ReactNode, useState } from "react";
import { SearchInput } from "./SearchInput";

export interface HistoryGridProps<T> {
    items: readonly T[];
    getKey: (item: T) => string;
    /** The text the search box matches, case-insensitively. */
    getSearchText: (item: T) => string;
    /** One tile; `HistoryTile` is the usual choice. */
    renderItem: (item: T) => ReactNode;
    searchPlaceholder: string;
    /** Shown in place of the grid when there are no items. */
    emptyMessage: string;
    emptyHint?: string;
    /** Shown in place of the grid when the search matches no item. */
    noMatchesMessage: string;
}

/**
 * A picker's history — recent or favorite items — as a wrapping grid of tiles under a
 * search box. With no items it shows only `emptyMessage` and `emptyHint`.
 */
export function HistoryGrid<T>({
    items,
    getKey,
    getSearchText,
    renderItem,
    searchPlaceholder,
    emptyMessage,
    emptyHint,
    noMatchesMessage,
}: HistoryGridProps<T>) {
    const [searchTerm, setSearchTerm] = useState("");

    if (items.length === 0) {
        return <EmptyMessage message={emptyMessage} hint={emptyHint} />;
    }

    const needle = searchTerm.toLowerCase();
    const shown = needle
        ? items.filter((item) => getSearchText(item).toLowerCase().includes(needle))
        : items;

    return (
        <VStack w="full" gap={3} align="start">
            <SearchInput
                value={searchTerm}
                onChange={setSearchTerm}
                placeholder={searchPlaceholder}
                size="xs"
                fill
            />
            {shown.length === 0 ? (
                <EmptyMessage message={noMatchesMessage} />
            ) : (
                <Box display="flex" gap={3} flexWrap="wrap">
                    {shown.map((item) => (
                        <Fragment key={getKey(item)}>{renderItem(item)}</Fragment>
                    ))}
                </Box>
            )}
        </VStack>
    );
}

function EmptyMessage({ message, hint }: { message: string; hint?: string }) {
    return (
        <Box p={4} textAlign="center" w="full">
            <Text color="fg.muted" fontSize="sm">
                {message}
            </Text>
            {hint && (
                <Text color="fg.muted" fontSize="xs" mt={2}>
                    {hint}
                </Text>
            )}
        </Box>
    );
}
