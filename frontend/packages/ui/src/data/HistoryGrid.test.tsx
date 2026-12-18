// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { render, screen, userEvent } from "~/test";
import { HistoryGrid } from "./HistoryGrid";

interface Item {
    id: string;
    name: string;
}

const SEARCH = "Search history";
const EMPTY = "No recent symbols";
const EMPTY_HINT = "Symbols you use appear here";
const NO_MATCHES = "No matches";

const ITEMS: Item[] = [
    { id: "1", name: "Infantry" },
    { id: "2", name: "Armor" },
];

function renderGrid(items: Item[]) {
    return render(
        <HistoryGrid
            items={items}
            getKey={(item) => item.id}
            getSearchText={(item) => item.name}
            renderItem={(item) => <span>{item.name}</span>}
            searchPlaceholder={SEARCH}
            emptyMessage={EMPTY}
            emptyHint={EMPTY_HINT}
            noMatchesMessage={NO_MATCHES}
        />,
    );
}

describe("HistoryGrid", () => {
    it("shows only the empty message and hint when there are no items", () => {
        renderGrid([]);

        expect(screen.getByText(EMPTY)).not.toBeNull();
        expect(screen.getByText(EMPTY_HINT)).not.toBeNull();
        expect(screen.queryByPlaceholderText(SEARCH)).toBeNull();
    });

    it("filters items by their search text, ignoring case", async () => {
        renderGrid(ITEMS);

        await userEvent.type(screen.getByPlaceholderText(SEARCH), "ARM");

        expect(screen.getByText("Armor")).not.toBeNull();
        expect(screen.queryByText("Infantry")).toBeNull();
    });

    it("says so when the search matches nothing", async () => {
        renderGrid(ITEMS);

        await userEvent.type(screen.getByPlaceholderText(SEARCH), "zzz");

        expect(screen.getByText(NO_MATCHES)).not.toBeNull();
        expect(screen.queryByText("Armor")).toBeNull();
    });
});
