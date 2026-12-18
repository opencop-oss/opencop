// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { ChakraProvider } from "@chakra-ui/react";
import { createHistoryStore, ocSystem } from "@opencop/ui";
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { isHistoryEntry, type HistoryEntry } from "../history";
import { SIDC } from "../sidc";
import { HistoryDropdowns } from "./HistoryDropdowns";
import { type MilStdEditor, MilStdEditorProvider } from "./MilStdEditorContext";
import { SidcProvider } from "./SidcContext";

// Real layout: happy-dom measures nothing, so where the dropdown opens is tested here.

const useHistory = createHistoryStore<HistoryEntry>({
    name: "test.mil-std-core.history-dropdowns",
    keyOf: (entry) => entry.sidc,
    isItem: isHistoryEntry,
});

const dialog = { title: "Save", fieldLabel: "Label", submitLabel: "Save" };
const LABELS: MilStdEditor["labels"] = {
    code: "Code",
    invalid: "Invalid",
    notFound: "Not found",
    favorite: { add: "Add", remove: "Remove", dialog },
    recents: {
        search: "Search recents",
        empty: "No recents",
        noMatches: "No matches",
        addFavorite: "Add",
        removeFavorite: "Remove",
        dialog,
    },
    favorites: {
        search: "Search",
        empty: "No favorites",
        noMatches: "No matches",
        remove: "Remove",
    },
    panel: { pin: "Pin", unpin: "Unpin", collapse: "Collapse", expand: "Expand" },
    history: { recent: "Recent", favorites: "Favorites" },
    preview: { enlarge: "Show a larger preview", title: "Preview" },
};

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(() => {
    root?.unmount();
    container?.remove();
    root = null;
    container = null;
});

async function renderDropdowns(): Promise<void> {
    container = document.createElement("div");
    container.style.cssText = "position: absolute; top: 200px; left: 500px;";
    document.body.append(container);
    root = createRoot(container);
    const editor: MilStdEditor = {
        refuse: () => null,
        preview: () => null,
        history: useHistory.getState(),
        autoHide: false,
        onAutoHideChange: () => {},
        labels: LABELS,
    };
    await act(async () =>
        root!.render(
            h(ChakraProvider, {
                value: ocSystem,
                children: h(SidcProvider, {
                    defaultValue: new SIDC(),
                    fallback: () => new SIDC(),
                    children: h(MilStdEditorProvider, {
                        value: editor,
                        children: h(HistoryDropdowns),
                    }),
                }),
            }),
        ),
    );
}

const recentTrigger = () => document.querySelector<HTMLElement>('button[aria-label="Recent"]')!;
const recentContent = () =>
    document.querySelector<HTMLElement>('[role="dialog"][aria-label="Recent"]');

it("opens the recents under their button", async () => {
    await renderDropdowns();
    const trigger = recentTrigger();
    await userEvent.click(trigger);
    await expect.poll(recentContent).toBeTruthy();

    const button = trigger.getBoundingClientRect();
    await expect
        .poll(() => recentContent()!.getBoundingClientRect().top)
        .toBeGreaterThanOrEqual(button.bottom);
    // "bottom-end": its right edge lines up with the button's.
    expect(Math.abs(recentContent()!.getBoundingClientRect().right - button.right)).toBeLessThan(
        16,
    );
});

it("closes on Escape and returns focus to its button", async () => {
    await renderDropdowns();
    const trigger = recentTrigger();
    await userEvent.click(trigger);
    await expect.poll(() => recentContent()?.getAttribute("data-state")).toBe("open");

    await userEvent.keyboard("{Escape}");

    // The list unmounts once the close animation ends, so "closed" is only a passing state.
    await expect.poll(recentContent).toBeNull();
    await expect.poll(() => document.activeElement).toBe(trigger);
});

it("keeps the dropdown open under the favorite-name dialog and returns focus to the star", async () => {
    useHistory.getState().addRecent({ sidc: "11031000001211000000", modifiers: {}, label: "Unit" });
    await renderDropdowns();
    await userEvent.click(recentTrigger());
    const tile = () => document.querySelector<HTMLElement>('button[aria-label="Unit"]');
    await expect.poll(tile).toBeTruthy();
    await userEvent.hover(tile()!);
    const star = () => document.querySelector<HTMLElement>('button[aria-label="Add: Unit"]');
    await expect.poll(star).toBeTruthy();
    await userEvent.click(star()!);
    const nameField = () => document.querySelector('[role="dialog"][aria-labelledby] input');
    await expect.poll(nameField).toBeTruthy();
    expect(recentContent()?.getAttribute("data-state")).toBe("open");

    await userEvent.keyboard("{Escape}");

    await expect.poll(nameField).toBeNull();
    expect(recentContent()?.getAttribute("data-state")).toBe("open");
    await expect.poll(() => document.activeElement).toBe(star());
});

it("saves a favorite named from the Recent dropdown", async () => {
    useHistory.setState({ recents: [], favorites: [] });
    useHistory.getState().addRecent({ sidc: "11031000001211000000", modifiers: {}, label: "Unit" });
    await renderDropdowns();
    await userEvent.click(recentTrigger());
    const tile = () => document.querySelector<HTMLElement>('button[aria-label="Unit"]');
    await expect.poll(tile).toBeTruthy();
    await userEvent.hover(tile()!);
    const star = () => document.querySelector<HTMLElement>('button[aria-label="Add: Unit"]');
    await expect.poll(star).toBeTruthy();
    await userEvent.click(star()!);
    const nameField = () =>
        document.querySelector<HTMLInputElement>('[role="dialog"][aria-labelledby] input');
    await expect.poll(nameField).toBeTruthy();

    await userEvent.fill(nameField()!, "Alpha");
    const save = [...document.querySelectorAll<HTMLElement>('[role="dialog"] button')].find(
        (b) => b.textContent === "Save",
    )!;
    await userEvent.click(save);

    await expect.poll(() => useHistory.getState().favorites.map((f) => f.label)).toEqual(["Alpha"]);
});
