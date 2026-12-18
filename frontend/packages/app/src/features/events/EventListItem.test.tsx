// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import { act, render, screen, userEvent } from "~/test";
import { i18n } from "~/i18n/config";
import type { Element } from "@opencop/elements";
import { EventListItem } from "./EventListItem";

function makeElement(name: string): Element {
    return {
        key: `test\0${name}`,
        objectId: name,
        source: "test",
        getDisplayName: () => name,
    } as unknown as Element;
}

const LOCALES = ["en", "fr", "tw"] as const;

describe.each(LOCALES)("EventListItem icon buttons in locale %s", (locale) => {
    it("every icon button has a non-empty accessible name", async () => {
        await act(async () => {
            await i18n.changeLanguage(locale);
        });

        render(
            <EventListItem
                element={makeElement("Alpha")}
                index={0}
                onClick={vi.fn()}
                onFocusOnMap={vi.fn()}
            />,
        );

        const buttons = screen.getAllByRole("button");
        expect(buttons.length).toBeGreaterThan(0);
        for (const button of buttons) {
            const name = button.getAttribute("aria-label") ?? button.textContent;
            expect(name?.trim()).toBeTruthy();
        }

        await act(async () => {
            await i18n.changeLanguage("en");
        });
    });
});

describe("EventListItem layout", () => {
    it("is one line: leading control, name, gray source, then the actions", () => {
        render(
            <EventListItem
                element={makeElement("Alpha")}
                index={0}
                onClick={vi.fn()}
                onFocusOnMap={vi.fn()}
                leading={<input type="checkbox" aria-label="Select Alpha" />}
                actions={<span data-testid="row-actions" />}
                container={{ kind: "layer", name: "Ops layer" }}
            />,
        );

        const order = [
            screen.getByRole("checkbox", { name: "Select Alpha" }),
            screen.getByText("Alpha"),
            screen.getByText("Ops layer"),
            screen.getByRole("button", { name: "Show on map" }),
            screen.getByRole("button", { name: "Copy ID for Alpha" }),
            screen.getByTestId("row-actions"),
        ];
        for (let i = 1; i < order.length; i++) {
            expect(
                order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING,
            ).toBeTruthy();
        }
        // The source is the title line's meta, not a labelled second line.
        expect(screen.getByRole("button", { name: "Alpha" })).toContainElement(
            screen.getByText("Ops layer"),
        );
        expect(screen.queryByText(/^(Layer|Data source|SOURCE):/)).toBeNull();
    });
});

describe("EventListItem source and Copy ID", () => {
    it("copies the object ID", async () => {
        const user = userEvent.setup();
        const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
        render(<EventListItem element={makeElement("Alpha")} index={0} onClick={vi.fn()} />);

        await user.click(screen.getByRole("button", { name: "Copy ID for Alpha" }));
        expect(writeText).toHaveBeenCalledWith("Alpha");
    });

    it("falls back to the source id when the source has no name", () => {
        render(<EventListItem element={makeElement("Alpha")} index={0} onClick={vi.fn()} />);

        expect(screen.getByText("test")).toBeVisible();
    });
});

describe("EventListItem row button", () => {
    function renderRow() {
        const onClick = vi.fn();
        const onFocusOnMap = vi.fn();
        render(
            <EventListItem
                element={makeElement("Alpha")}
                index={0}
                onClick={onClick}
                onFocusOnMap={onFocusOnMap}
                leading={<input type="checkbox" aria-label="Select Alpha" />}
                container={{ kind: "layer", name: "Ops layer" }}
            />,
        );
        // The row button's accessible name is the display name; every other control is named.
        const row = screen
            .getAllByRole("button")
            .find((button) => button.getAttribute("aria-label") === "Alpha");
        if (!row) throw new Error("row button not rendered");
        return { row, onClick, onFocusOnMap };
    }

    it("contains none of the row's other controls", () => {
        const { row } = renderRow();

        expect(row).not.toContainElement(screen.getByRole("button", { name: "Show on map" }));
        expect(row).not.toContainElement(screen.getByRole("button", { name: "Copy ID for Alpha" }));
        expect(row).not.toContainElement(screen.getByRole("checkbox", { name: "Select Alpha" }));
    });

    it("activates from the keyboard and from a click anywhere on the card, but not from its controls", async () => {
        const user = userEvent.setup();
        const { row, onClick, onFocusOnMap } = renderRow();

        row.focus();
        await user.keyboard("{Enter}");
        expect(onClick).toHaveBeenCalledTimes(1);

        await user.click(screen.getByText("Ops layer"));
        expect(onClick).toHaveBeenCalledTimes(2);

        await user.click(screen.getByRole("button", { name: "Show on map" }));
        await user.click(screen.getByRole("checkbox", { name: "Select Alpha" }));
        await user.click(screen.getByRole("button", { name: "Copy ID for Alpha" }));
        expect(onFocusOnMap).toHaveBeenCalledOnce();
        expect(onClick).toHaveBeenCalledTimes(2);
    });
});
