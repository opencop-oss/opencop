// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, userEvent, waitFor } from "~/test";
import { RecentsGrid, type RecentsGridLabels } from "../data/RecentsGrid";
import { ToolEditorShell } from "./ToolEditorShell";

const TITLE = "Symbol Editor";
const LABELS = { pin: "Pin", unpin: "Unpin", collapse: "Collapse panel", expand: "Expand panel" };
/** The fade step's length in `ToolEditorShell`. */
const FADE_MS = 150;
/** Longer than the fade and the roll-up together. */
const COLLAPSE_MS = 1_000;
const RECENTS_LABELS: RecentsGridLabels = {
    search: "Search recents",
    empty: "No recents",
    noMatches: "No matches",
    addFavorite: "Add to favorites",
    removeFavorite: "Remove from favorites",
    dialog: { title: "Save favorite", fieldLabel: "Label", submitLabel: "Save" },
};

function renderShell() {
    return render(
        <ToolEditorShell title={TITLE} autoHide onAutoHideChange={vi.fn()} labels={LABELS}>
            <input aria-label="SIDC" />
        </ToolEditorShell>,
    );
}

/** The title bar: the clickable box around the `PanelHeader` that holds the heading. */
const titleBar = () =>
    screen.getByRole("heading", { name: TITLE }).parentElement!.parentElement!.parentElement!;
const panel = () => titleBar().parentElement!;
const isExpanded = () => screen.queryByRole("button", { name: LABELS.collapse }) !== null;

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

describe("ToolEditorShell auto-hide", () => {
    it("collapses when the pointer leaves the panel", () => {
        renderShell();

        fireEvent.mouseLeave(panel());
        act(() => vi.advanceTimersByTime(COLLAPSE_MS));

        expect(isExpanded()).toBe(false);
    });

    it("stays open when the pointer returns to the title bar mid-collapse", () => {
        renderShell();

        fireEvent.mouseLeave(panel());
        act(() => vi.advanceTimersByTime(50));
        fireEvent.mouseEnter(titleBar());
        act(() => vi.advanceTimersByTime(COLLAPSE_MS));

        expect(isExpanded()).toBe(true);
    });

    it("does not collapse while keyboard focus is inside the panel", () => {
        renderShell();
        screen.getByRole("textbox", { name: "SIDC" }).focus();

        fireEvent.mouseLeave(panel());
        act(() => vi.advanceTimersByTime(COLLAPSE_MS));

        expect(isExpanded()).toBe(true);
        expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "SIDC" }));
    });

    it("stays open while keyboard focus is in a dialog the panel opened", async () => {
        vi.useRealTimers();
        const user = userEvent.setup();
        render(
            <ToolEditorShell title={TITLE} autoHide onAutoHideChange={vi.fn()} labels={LABELS}>
                <RecentsGrid
                    items={[{ id: "1", label: "Infantry" }]}
                    getSearchText={(item) => item.label}
                    describe={(item) => ({ label: item.label })}
                    isSelected={() => false}
                    isFavorited={() => false}
                    onPick={vi.fn()}
                    onFavorite={vi.fn()}
                    onUnfavorite={vi.fn()}
                    labels={RECENTS_LABELS}
                />
            </ToolEditorShell>,
        );

        act(() => screen.getByRole("button", { name: "Infantry" }).focus());
        await user.tab();
        const star = screen.getByRole("button", { name: "Add to favorites: Infantry" });
        expect(document.activeElement).toBe(star);

        await user.keyboard("{Enter}");
        await screen.findByRole("textbox", { name: "Label" });
        await user.tab(); // within the dialog, still outside the panel's DOM
        await new Promise((resolve) => setTimeout(resolve, COLLAPSE_MS));
        // The modal dialog hides the rest of the page from the accessibility tree.
        expect(
            screen.queryByRole("button", { name: LABELS.collapse, hidden: true }),
        ).not.toBeNull();
        expect(star.closest("[inert]")).toBeNull();

        await user.keyboard("{Escape}");
        await waitFor(() =>
            expect(document.activeElement).toBe(
                screen.getByRole("button", { name: "Add to favorites: Infantry" }),
            ),
        );
        expect(isExpanded()).toBe(true);
    });

    it("cancels a pending collapse step on unmount", () => {
        const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
        const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");
        const { unmount } = renderShell();

        fireEvent.mouseLeave(panel());
        const fade = setTimeoutSpy.mock.calls.findIndex(([, delay]) => delay === FADE_MS);
        expect(fade).not.toBe(-1);
        unmount();

        expect(clearTimeoutSpy).toHaveBeenCalledWith(setTimeoutSpy.mock.results[fade].value);
    });
});
