// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, userEvent } from "~/test";
import { FavoritesGrid } from "./FavoritesGrid";

interface Item {
    id: string;
    code: string;
}

const ITEMS: Item[] = [
    { id: "1", code: "1100" },
    { id: "2", code: "1200" },
];

const LABELS = { search: "Search", empty: "None", noMatches: "No matches", remove: "Remove" };

/** The grid over its own list, so a removed favorite really leaves the DOM. */
function Harness({ onPick = vi.fn() }: { onPick?: (item: Item) => void }) {
    const [items, setItems] = useState(ITEMS);
    return (
        <FavoritesGrid
            items={items}
            getSearchText={(item) => item.code}
            describe={(item) => ({ label: item.code })}
            isSelected={() => false}
            onPick={onPick}
            onRemove={(item) => setItems((current) => current.filter((i) => i.id !== item.id))}
            labels={LABELS}
        />
    );
}

describe("FavoritesGrid", () => {
    it("picks a favorite", async () => {
        const onPick = vi.fn();
        render(<Harness onPick={onPick} />);

        await userEvent.click(screen.getByRole("button", { name: "1100" }));

        expect(onPick).toHaveBeenCalledWith(ITEMS[0]);
    });

    it("names each remove control for its favorite, and removes that one", async () => {
        render(<Harness />);

        await userEvent.hover(screen.getByRole("button", { name: "1100" }));
        await userEvent.click(screen.getByRole("button", { name: "Remove: 1100" }));

        expect(screen.queryByRole("button", { name: "1100" })).toBeNull();
        expect(screen.getByRole("button", { name: "1200" })).not.toBeNull();
    });

    it("keeps focus in the grid when the keyboard removes a favorite", async () => {
        render(<Harness />);

        await userEvent.tab();
        await userEvent.tab();
        await userEvent.tab();
        const remove = screen.getByRole("button", { name: "Remove: 1100" });
        expect(document.activeElement).toBe(remove);

        await userEvent.keyboard("{Enter}");

        expect(remove.isConnected).toBe(false);
        expect(document.activeElement).not.toBe(document.body);
        expect(document.activeElement?.getAttribute("tabindex")).toBe("-1");
    });
});
