// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, type BoxProps, Flex, Icon, Text, VisuallyHidden, VStack } from "@chakra-ui/react";
import { type KeyboardEvent, type ReactNode, useMemo, useRef, useState } from "react";
import { LuCheck, LuChevronDown, LuChevronRight } from "react-icons/lu";
import {
    type SearchableTreeGroup,
    type TreeSearch,
    type VisibleTreeRow,
    visibleTreeRows,
} from "./searchable-tree.util";
import { SearchHighlight } from "../typography/SearchHighlight.tsx";

export interface SearchableTreeProps
    extends TreeSearch, Omit<BoxProps, "children" | "onSelect" | "role" | "filter"> {
    /** The tree's accessible name. */
    label: string;
    groups: readonly SearchableTreeGroup[];
    /** Ids of the open folders. Ignored while searching, when every folder is open. */
    expanded: ReadonlySet<string>;
    /** Open or close a folder. Never called while searching. */
    onToggleExpanded: (id: string) => void;
    /** The picked node's id: its row shows a check mark and reads as selected. */
    selectedId?: string | null;
    /** A selectable row was picked, by click, Enter or Space. */
    onSelect: (id: string) => void;
    /** Shown, and announced, when a search matches nothing. */
    emptyText?: ReactNode;
}

/**
 * A pick list shaped as a tree, filtered by a search the caller owns.
 *
 * While `filter` is set, only matches and the folders above them show, every folder is
 * open, folders cannot be toggled, and the matched text is highlighted. A group with a
 * label gets a sticky header, so a row read on its own still carries its group.
 *
 * It follows the WAI-ARIA tree pattern with one tab stop: the arrow keys move between
 * rows, Right opens a folder or enters it, Left closes it or returns to its parent, Home
 * and End jump to the ends, and Enter or Space picks the row. A row that is not
 * `selectable` carries no `aria-selected` (it cannot be picked) but stays operable:
 * picking it toggles its folder instead. Keys pressed with Alt, Ctrl or Meta pass through.
 *
 * Rows are a flat list with explicit `aria-level`, `aria-setsize` and `aria-posinset`;
 * a labelled group (`role="group"`) wraps the top-level rows it heads.
 */
export function SearchableTree({
    label,
    groups,
    filter,
    matchFolders,
    matchItems,
    expanded,
    onToggleExpanded,
    selectedId,
    onSelect,
    emptyText,
    ...rest
}: SearchableTreeProps) {
    const treeRef = useRef<HTMLDivElement>(null);
    const [focusedKey, setFocusedKey] = useState<string | null>(null);

    const searchText = filter.toLowerCase();
    const searching = searchText !== "";

    const visibleGroups = useMemo(
        () => visibleTreeRows(groups, { filter, matchFolders, matchItems }, expanded),
        [groups, filter, matchFolders, matchItems, expanded],
    );
    const rows = useMemo(() => visibleGroups.flatMap(({ rows }) => rows), [visibleGroups]);
    const indexOfKey = useMemo(() => new Map(rows.map((row, index) => [row.key, index])), [rows]);
    const nothingFound = searching && rows.length === 0;

    // One tab stop: the row last focused if it is still shown, else the pick, else the first row.
    const tabStopKey =
        (focusedKey !== null && indexOfKey.has(focusedKey) ? focusedKey : undefined) ??
        rows.find((row) => row.node.id === selectedId)?.key ??
        rows[0]?.key;

    function focusRow(index: number) {
        const items = treeRef.current?.querySelectorAll<HTMLElement>('[role="treeitem"]');
        items?.[index]?.focus();
    }

    function toggle(row: VisibleTreeRow) {
        if (row.hasChildren && !searching) onToggleExpanded(row.node.id);
    }

    function activate(row: VisibleTreeRow) {
        if (row.node.selectable === false) toggle(row);
        else onSelect(row.node.id);
    }

    function handleKeyDown(event: KeyboardEvent, row: VisibleTreeRow) {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const index = indexOfKey.get(row.key) ?? 0;
        switch (event.key) {
            case "ArrowDown":
                focusRow(Math.min(index + 1, rows.length - 1));
                break;
            case "ArrowUp":
                focusRow(Math.max(index - 1, 0));
                break;
            case "ArrowRight":
                if (!row.hasChildren) break;
                if (!row.expanded) toggle(row);
                else if (rows[index + 1]?.parentKey === row.key) focusRow(index + 1);
                break;
            case "ArrowLeft":
                if (row.expanded && !searching) toggle(row);
                else if (row.parentKey !== null) focusRow(indexOfKey.get(row.parentKey) ?? index);
                break;
            case "Home":
                focusRow(0);
                break;
            case "End":
                focusRow(rows.length - 1);
                break;
            case "Enter":
            case " ":
                activate(row);
                break;
            default:
                return;
        }
        event.preventDefault();
    }

    return (
        <Box
            bg="bg.elevated"
            w="full"
            overflowY="auto"
            // Keeps a row focused by the keyboard clear of the sticky group header.
            scrollPaddingTop="6"
            scrollbar="hidden"
            borderWidth="1px"
            borderRadius="2px"
            {...rest}
        >
            {emptyText !== undefined && (
                // Always mounted so screen readers catch the text change.
                <VisuallyHidden role="status">{nothingFound ? emptyText : ""}</VisuallyHidden>
            )}
            {nothingFound && emptyText !== undefined && (
                <Text textStyle="xs" color="fg.subtle" px="2" py="2">
                    {emptyText}
                </Text>
            )}
            <VStack ref={treeRef} role="tree" aria-label={label} align="start" w="full" gap="0">
                {visibleGroups.map(({ group, rows: groupRows }) => (
                    <Box
                        key={group.id}
                        w="full"
                        role={group.label ? "group" : undefined}
                        aria-label={group.label}
                    >
                        {group.label && <GroupHeader label={group.label} code={group.code} />}
                        {groupRows.map((row) => (
                            <TreeRow
                                key={row.key}
                                row={row}
                                tabStop={row.key === tabStopKey}
                                selected={row.node.id === selectedId}
                                highlight={searchText}
                                onFocus={() => setFocusedKey(row.key)}
                                onKeyDown={(event) => handleKeyDown(event, row)}
                                onActivate={() => activate(row)}
                                onToggle={() => toggle(row)}
                            />
                        ))}
                    </Box>
                ))}
            </VStack>
        </Box>
    );
}

/** Heads a group of rows; not a row itself, and hidden from assistive tech, which reads the group's name. */
function GroupHeader({ label, code }: { label: string; code?: string }) {
    return (
        <Flex
            aria-hidden
            w="full"
            h="6"
            alignItems="center"
            px="2"
            gap="1"
            pos="sticky"
            top="0"
            zIndex="1"
            bg="bg.subtle"
            borderBottomWidth="1px"
            userSelect="none"
        >
            <Text
                flex="1"
                textStyle="2xs"
                fontWeight="bold"
                color="fg.muted"
                truncate
                title={label}
            >
                {label}
            </Text>
            {code && (
                <Text textStyle="2xs" fontFamily="mono" color="fg.subtle" flexShrink={0}>
                    {code}
                </Text>
            )}
        </Flex>
    );
}

interface TreeRowProps {
    row: VisibleTreeRow;
    tabStop: boolean;
    selected: boolean;
    /** Lower-cased search text to highlight in the label; empty for none. */
    highlight: string;
    onFocus: () => void;
    onKeyDown: (event: KeyboardEvent) => void;
    onActivate: () => void;
    onToggle: () => void;
}

function TreeRow({
    row,
    tabStop,
    selected,
    highlight,
    onFocus,
    onKeyDown,
    onActivate,
    onToggle,
}: TreeRowProps) {
    const { node, level, hasChildren, expanded } = row;
    const selectable = node.selectable !== false;
    // A search opens every folder, so the disclosure control is hidden while one is active.
    const showDisclosure = hasChildren && !highlight;

    return (
        <Flex
            role="treeitem"
            // Named outright: the search highlight splits the label across elements.
            aria-label={node.code ? `${node.label} ${node.code}` : node.label}
            aria-level={level}
            aria-setsize={row.setSize}
            aria-posinset={row.posInSet}
            aria-expanded={hasChildren ? expanded : undefined}
            aria-selected={selectable ? selected : undefined}
            // The look follows the pick even on a row that cannot be picked, so its label
            // matches its check mark; `_selected` reads `data-selected` as well.
            data-selected={selected ? "" : undefined}
            tabIndex={tabStop ? 0 : -1}
            w="full"
            h="7"
            alignItems="center"
            pl={`${(level - 1) * 16 + 4}px`}
            pr="2"
            gap="1"
            cursor={selectable || showDisclosure ? "pointer" : "default"}
            bg="transparent"
            color="fg.muted"
            _hover={{ bg: "bg.subtle" }}
            _selected={{ color: "active" }}
            _focusVisible={{
                outline: "2px solid",
                outlineColor: "brand.focusRing",
                outlineOffset: "-2px",
            }}
            onFocus={onFocus}
            onKeyDown={onKeyDown}
            onClick={onActivate}
            userSelect="none"
        >
            <Box
                w="4"
                h="4"
                flexShrink={0}
                display="flex"
                alignItems="center"
                justifyContent="center"
                onClick={(e) => {
                    if (showDisclosure) {
                        e.stopPropagation();
                        onToggle();
                    }
                }}
            >
                {showDisclosure && (
                    <Icon size="xs" color="fg.muted">
                        {expanded ? <LuChevronDown /> : <LuChevronRight />}
                    </Icon>
                )}
            </Box>

            <Text flex="1" textStyle="xs" color="inherit" truncate>
                <SearchHighlight text={node.label} query={highlight} />
            </Text>

            {selected && (
                <Icon size="xs" color="active" flexShrink={0}>
                    <LuCheck />
                </Icon>
            )}

            {node.code && (
                <Text textStyle="2xs" fontFamily="mono" color="fg.subtle" flexShrink={0}>
                    {node.code}
                </Text>
            )}
        </Flex>
    );
}
