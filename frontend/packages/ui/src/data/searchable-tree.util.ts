// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/** One node of a `SearchableTree`. */
export interface SearchableTreeNode {
    /** Unique across the tree: the key for expansion and selection. */
    id: string;
    label: string;
    /** Secondary text at the end of the row, such as a code. */
    code?: string;
    /**
     * Present on a folder, even an empty one; absent on an item. Search matches folders
     * and items separately (`matchFolders`, `matchItems`).
     */
    children?: readonly SearchableTreeNode[];
    /**
     * `false` makes the row expand-only: Enter and click toggle its folder instead of picking
     * it, and the row carries no `aria-selected`. Default `true`.
     */
    selectable?: boolean;
}

/** A run of top-level nodes, optionally under a header. */
export interface SearchableTreeGroup {
    id: string;
    /** Header above the group's rows, and the group's accessible name; without one the rows stand alone. */
    label?: string;
    /** Secondary text at the end of the header. */
    code?: string;
    nodes: readonly SearchableTreeNode[];
}

export interface TreeSearch {
    /** Search text; empty shows the whole tree. */
    filter: string;
    /** A folder whose label holds the text matches, and so does everything beneath it. */
    matchFolders: boolean;
    /** An item whose label holds the text matches. */
    matchItems: boolean;
}

/** No search text, and both folders and items may match: a tree's starting search. */
export const EMPTY_TREE_SEARCH: TreeSearch = { filter: "", matchFolders: true, matchItems: true };

/** A node as displayed: one row of the flattened, visible tree. */
export interface VisibleTreeRow {
    /** Unique per row; it also carries the group, so rows stay distinct across groups. */
    key: string;
    node: SearchableTreeNode;
    /** 1 for a top-level node. */
    level: number;
    parentKey: string | null;
    hasChildren: boolean;
    expanded: boolean;
    /** Position among the visible siblings, from 1. */
    posInSet: number;
    setSize: number;
}

interface VisibleTreeGroup {
    group: SearchableTreeGroup;
    rows: VisibleTreeRow[];
}

/**
 * The ids of the nodes a search keeps: a match, or a folder above one. A folder matches
 * on its own label; an item matches on its own label or by sitting under a folder that
 * matched. Returns `null` when there is no search, meaning every node is kept.
 */
function matchingNodeIds(
    groups: readonly SearchableTreeGroup[],
    { filter, matchFolders, matchItems }: TreeSearch,
): Set<string> | null {
    const needle = filter.toLowerCase();
    if (!needle) return null;
    const kept = new Set<string>();
    const includes = (node: SearchableTreeNode) => node.label.toLowerCase().includes(needle);

    function walk(nodes: readonly SearchableTreeNode[], underMatchedFolder: boolean): boolean {
        let anyKept = false;
        for (const node of nodes) {
            let keep: boolean;
            if (node.children) {
                const labelMatch = matchFolders && includes(node);
                const childKept = walk(node.children, underMatchedFolder || labelMatch);
                keep = labelMatch || childKept;
            } else {
                keep = (matchItems && includes(node)) || underMatchedFolder;
            }
            if (keep) {
                kept.add(node.id);
                anyKept = true;
            }
        }
        return anyKept;
    }

    for (const group of groups) walk(group.nodes, false);
    return kept;
}

/**
 * The rows on screen, in order, per group. While searching, only kept nodes show, every
 * folder is open, and a group with nothing kept is dropped; otherwise a folder is open
 * when `expanded` holds its id.
 */
export function visibleTreeRows(
    groups: readonly SearchableTreeGroup[],
    search: TreeSearch,
    expanded: ReadonlySet<string>,
): VisibleTreeGroup[] {
    const kept = matchingNodeIds(groups, search);
    const searching = kept !== null;

    function flatten(
        nodes: readonly SearchableTreeNode[],
        level: number,
        parentKey: string | null,
        keyPrefix: string,
        out: VisibleTreeRow[],
    ) {
        const shown = searching ? nodes.filter((node) => kept.has(node.id)) : nodes;
        shown.forEach((node, index) => {
            const key = `${keyPrefix}/${node.id}`;
            const hasChildren = !!node.children && node.children.length > 0;
            const isExpanded = hasChildren && (searching || expanded.has(node.id));
            out.push({
                key,
                node,
                level,
                parentKey,
                hasChildren,
                expanded: isExpanded,
                posInSet: index + 1,
                setSize: shown.length,
            });
            if (isExpanded && node.children) flatten(node.children, level + 1, key, key, out);
        });
    }

    return groups.flatMap((group) => {
        const rows: VisibleTreeRow[] = [];
        flatten(group.nodes, 1, null, group.id, rows);
        return searching && rows.length === 0 ? [] : [{ group, rows }];
    });
}
