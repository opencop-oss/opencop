// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useDebouncedState } from "@tanstack/react-pacer";
import { useState } from "react";
import { EMPTY_TREE_SEARCH, type TreeSearch } from "./searchable-tree.util";

export interface DebouncedTreeSearch {
    /** What the `TreeSearchBar` shows: every keystroke at once. */
    search: TreeSearch;
    /** The text the `SearchableTree` filters by: `search.filter`, settled for `wait` ms. */
    filter: string;
    /** The `TreeSearchBar`'s `onChange`. */
    change: (next: TreeSearch) => void;
}

/**
 * A `TreeSearchBar`'s search with its text debounced for the `SearchableTree`, so a large tree
 * filters once the typing pauses. A cleared search applies at once: typing again can never
 * show the previous text's results.
 */
export function useDebouncedTreeSearch(wait = 150): DebouncedTreeSearch {
    const [search, setSearch] = useState<TreeSearch>(EMPTY_TREE_SEARCH);
    const [filter, setFilter, debouncer] = useDebouncedState(search.filter, { wait });

    function change(next: TreeSearch) {
        setSearch(next);
        setFilter(next.filter);
        if (next.filter === "") debouncer.flush();
    }

    return { search, filter, change };
}
