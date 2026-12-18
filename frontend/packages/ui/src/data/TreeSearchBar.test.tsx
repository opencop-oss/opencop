// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render, screen, userEvent } from "~/test";
import type { TreeSearch } from "./searchable-tree.util";
import { TreeSearchBar } from "./TreeSearchBar";

const LABELS = { search: "Search", matchFolders: "Folders", matchItems: "Items" };

function Harness({ onSearch }: { onSearch: (search: TreeSearch) => void }) {
    const [search, setSearch] = useState<TreeSearch>({
        filter: "",
        matchFolders: true,
        matchItems: true,
    });
    return (
        <TreeSearchBar
            search={search}
            onChange={(next) => {
                setSearch(next);
                onSearch(next);
            }}
            labels={LABELS}
        />
    );
}

describe("TreeSearchBar", () => {
    it("shows the match checkboxes only while there is search text, and reports each change", async () => {
        const searches: TreeSearch[] = [];
        render(<Harness onSearch={(search) => searches.push(search)} />);
        expect(screen.queryByRole("checkbox", { name: "Folders" })).toBeNull();

        await userEvent.type(screen.getByPlaceholderText("Search"), "ap");
        await userEvent.click(screen.getByRole("checkbox", { name: "Folders" }));

        expect(searches.at(-1)).toEqual({ filter: "ap", matchFolders: false, matchItems: true });
        expect(screen.getByRole("checkbox", { name: "Items" })).toBeChecked();
    });
});
