// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import { render, screen, userEvent, waitFor } from "~/test";
import { RecentsGrid, type RecentsGridLabels } from "./RecentsGrid";

interface Item {
    id: string;
    code: string;
    label?: string;
}

const LABELS: RecentsGridLabels = {
    search: "Search recents",
    empty: "No recents",
    noMatches: "No matches",
    addFavorite: "Add to favorites",
    removeFavorite: "Remove from favorites",
    dialog: { title: "Save favorite", fieldLabel: "Label", submitLabel: "Save" },
};

const ITEMS: Item[] = [
    { id: "1", code: "1100", label: "Infantry" },
    { id: "2", code: "1200" },
    { id: "3", code: "bad" },
];

function renderGrid(props: { favorited?: string[] } = {}) {
    const onPick = vi.fn();
    const onFavorite = vi.fn();
    const onUnfavorite = vi.fn();
    render(
        <RecentsGrid
            items={ITEMS}
            getSearchText={(item) => item.label ?? item.code}
            describe={(item) =>
                item.code === "bad"
                    ? null
                    : { label: item.label ?? item.code, disabled: item.code === "1200" }
            }
            isSelected={(item) => item.id === "1"}
            isFavorited={(item) => (props.favorited ?? []).includes(item.id)}
            onPick={onPick}
            onFavorite={onFavorite}
            onUnfavorite={onUnfavorite}
            labels={LABELS}
        />,
    );
    return { onPick, onFavorite, onUnfavorite };
}

describe("RecentsGrid", () => {
    it("shows a tile per item it can describe, and picks an enabled one", async () => {
        const { onPick } = renderGrid();

        expect(screen.queryByRole("button", { name: "bad" })).toBeNull();
        await userEvent.click(screen.getByRole("button", { name: "Infantry" }));
        expect(onPick).toHaveBeenCalledWith(ITEMS[0]);

        await userEvent.click(screen.getByRole("button", { name: "1200" }));
        expect(onPick).toHaveBeenCalledTimes(1);
    });

    it("asks for a label, filled with the item's own, before adding a favorite", async () => {
        const { onFavorite } = renderGrid();

        await userEvent.hover(screen.getByRole("button", { name: "Infantry" }));
        await userEvent.click(screen.getAllByRole("button", { name: /^Add to favorites: / })[0]);
        const field = await screen.findByRole("textbox", { name: "Label" });
        expect((field as HTMLInputElement).value).toBe("Infantry");

        await userEvent.clear(field);
        await userEvent.type(field, "Alpha");
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(onFavorite).toHaveBeenCalledWith(ITEMS[0], "Alpha");
    });

    it("adds a favorite with no label when the operator leaves it blank", async () => {
        const { onFavorite } = renderGrid();

        await userEvent.hover(screen.getByRole("button", { name: "1200" }));
        await userEvent.click(screen.getByRole("button", { name: /^Add to favorites: / }));
        await screen.findByRole("textbox", { name: "Label" });
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(onFavorite).toHaveBeenCalledWith(ITEMS[1], undefined);
    });

    it("returns keyboard focus to the star when the label dialog is dismissed", async () => {
        renderGrid();

        await userEvent.tab(); // the search field
        await userEvent.tab(); // the first tile
        expect(document.activeElement).toBe(screen.getByRole("button", { name: "Infantry" }));
        await userEvent.tab();
        const star = screen.getByRole("button", { name: "Add to favorites: Infantry" });
        expect(document.activeElement).toBe(star);

        await userEvent.keyboard("{Enter}");
        await screen.findByRole("textbox", { name: "Label" });
        await userEvent.keyboard("{Escape}");

        await waitFor(() => expect(screen.queryByRole("textbox", { name: "Label" })).toBeNull());
        await waitFor(() =>
            expect(document.activeElement).toBe(
                screen.getByRole("button", { name: "Add to favorites: Infantry" }),
            ),
        );
    });

    it("removes a favorite without asking", async () => {
        const { onUnfavorite } = renderGrid({ favorited: ["1"] });

        await userEvent.click(screen.getByRole("button", { name: /^Remove from favorites: / }));
        expect(onUnfavorite).toHaveBeenCalledWith(ITEMS[0]);
        expect(screen.queryByRole("textbox", { name: "Label" })).toBeNull();
    });
});
