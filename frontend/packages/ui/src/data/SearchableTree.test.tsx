// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { render, screen, userEvent, within } from "~/test";
import { SearchableTree } from "./SearchableTree";
import type { SearchableTreeGroup } from "./searchable-tree.util";

/**
 * Vehicles is an expand-only folder; Cars and Tools are folders that can also be
 * picked; Bikes is an empty folder.
 */
const GROUPS: SearchableTreeGroup[] = [
    {
        id: "catalog",
        nodes: [
            {
                id: "vehicles",
                label: "Vehicles",
                selectable: false,
                children: [
                    {
                        id: "cars",
                        label: "Cars",
                        children: [
                            { id: "sedan", label: "Sedan" },
                            { id: "coupe", label: "Coupe" },
                        ],
                    },
                    { id: "bikes", label: "Bikes", children: [] },
                ],
            },
            { id: "tools", label: "Tools", children: [{ id: "hammer", label: "Hammer" }] },
        ],
    },
];

const TREE_LABEL = "Catalog";
const EMPTY_TEXT = "Nothing found";

function Harness({
    filter = "",
    initiallyExpanded = [],
    initiallySelected = null,
    onSelect = vi.fn(),
    groups = GROUPS,
}: {
    filter?: string;
    initiallyExpanded?: string[];
    initiallySelected?: string | null;
    onSelect?: (id: string) => void;
    groups?: SearchableTreeGroup[];
}) {
    const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set(initiallyExpanded));
    const [selected, setSelected] = useState(initiallySelected);
    return (
        <SearchableTree
            label={TREE_LABEL}
            groups={groups}
            filter={filter}
            matchFolders
            matchItems
            expanded={expanded}
            onToggleExpanded={(id) =>
                setExpanded((prev) => {
                    const next = new Set(prev);
                    if (next.has(id)) next.delete(id);
                    else next.add(id);
                    return next;
                })
            }
            selectedId={selected}
            onSelect={(id) => {
                setSelected(id);
                onSelect(id);
            }}
            emptyText={EMPTY_TEXT}
        />
    );
}

const row = (name: string) => screen.getByRole("treeitem", { name: new RegExp(`^${name}`) });
const rowNames = () => screen.getAllByRole("treeitem").map((item) => item.textContent);

describe("SearchableTree", () => {
    it("is a named tree whose rows carry their level and expansion state", () => {
        render(<Harness initiallyExpanded={["vehicles"]} />);

        expect(screen.getByRole("tree", { name: TREE_LABEL })).toBeInTheDocument();
        expect(row("Vehicles")).toHaveAttribute("aria-level", "1");
        expect(row("Vehicles")).toHaveAttribute("aria-expanded", "true");
        expect(row("Cars")).toHaveAttribute("aria-level", "2");
        expect(row("Cars")).toHaveAttribute("aria-expanded", "false");
        // An empty folder has nothing to expand.
        expect(row("Bikes")).not.toHaveAttribute("aria-expanded");
    });

    it("has one tab stop, on the first row", async () => {
        const user = userEvent.setup();
        render(<Harness />);

        await user.tab();

        expect(row("Vehicles")).toHaveFocus();
        expect(screen.getAllByRole("treeitem").filter((item) => item.tabIndex === 0)).toHaveLength(
            1,
        );
    });

    it("keeps exactly one tab stop when a search hides the focused row", async () => {
        const user = userEvent.setup();
        const { rerender } = render(<Harness initiallyExpanded={["vehicles", "cars"]} />);
        await user.tab();
        await user.keyboard("{ArrowDown}{ArrowDown}");
        expect(row("Sedan")).toHaveFocus();

        rerender(<Harness initiallyExpanded={["vehicles", "cars"]} filter="hammer" />);

        const tabStops = screen.getAllByRole("treeitem").filter((item) => item.tabIndex === 0);
        expect(tabStops).toHaveLength(1);
    });

    it("tells assistive tech each row's level and place among its siblings", () => {
        render(<Harness initiallyExpanded={["vehicles"]} />);

        expect(row("Vehicles")).toHaveAttribute("aria-level", "1");
        expect(row("Vehicles")).toHaveAttribute("aria-posinset", "1");
        expect(row("Vehicles")).toHaveAttribute("aria-setsize", "2");
        expect(row("Bikes")).toHaveAttribute("aria-level", "2");
        expect(row("Bikes")).toHaveAttribute("aria-posinset", "2");
    });

    it("lets keys pressed with a modifier through (browser shortcuts keep working)", async () => {
        const user = userEvent.setup();
        render(<Harness initiallyExpanded={["vehicles"]} />);
        await user.tab();

        await user.keyboard("{Alt>}{ArrowLeft}{/Alt}");

        expect(row("Vehicles")).toHaveAttribute("aria-expanded", "true");
    });

    it("never marks an expand-only folder as disabled", () => {
        render(<Harness />);

        expect(row("Vehicles")).not.toHaveAttribute("aria-disabled");
        expect(row("Vehicles")).not.toHaveAttribute("aria-selected");
    });

    it("puts the tab stop on the selected row", async () => {
        const user = userEvent.setup();
        render(<Harness initiallySelected="tools" />);

        await user.tab();

        expect(row("Tools")).toHaveFocus();
    });

    it("moves focus with the up, down, Home and End keys", async () => {
        const user = userEvent.setup();
        render(<Harness initiallyExpanded={["vehicles"]} />);

        await user.tab();
        await user.keyboard("{ArrowDown}");
        expect(row("Cars")).toHaveFocus();
        await user.keyboard("{ArrowDown}{ArrowDown}");
        expect(row("Tools")).toHaveFocus();
        await user.keyboard("{ArrowDown}");
        expect(row("Tools")).toHaveFocus();
        await user.keyboard("{ArrowUp}");
        expect(row("Bikes")).toHaveFocus();
        await user.keyboard("{Home}");
        expect(row("Vehicles")).toHaveFocus();
        await user.keyboard("{End}");
        expect(row("Tools")).toHaveFocus();
    });

    it("opens a folder, enters it, returns to its parent and closes it with right and left", async () => {
        const user = userEvent.setup();
        render(<Harness />);

        await user.tab();
        await user.keyboard("{ArrowRight}");
        expect(row("Vehicles")).toHaveAttribute("aria-expanded", "true");
        expect(row("Vehicles")).toHaveFocus();

        await user.keyboard("{ArrowRight}");
        expect(row("Cars")).toHaveFocus();

        await user.keyboard("{ArrowLeft}");
        expect(row("Vehicles")).toHaveFocus();

        await user.keyboard("{ArrowLeft}");
        expect(row("Vehicles")).toHaveAttribute("aria-expanded", "false");
        expect(screen.queryByRole("treeitem", { name: /^Cars/ })).not.toBeInTheDocument();
    });

    it("picks a selectable row with Enter or Space", async () => {
        const user = userEvent.setup();
        const onSelect = vi.fn();
        render(<Harness initiallyExpanded={["vehicles"]} onSelect={onSelect} />);

        await user.tab();
        await user.keyboard("{ArrowDown}{Enter}");
        expect(onSelect).toHaveBeenLastCalledWith("cars");
        expect(row("Cars")).toHaveAttribute("aria-selected", "true");

        await user.keyboard("{End} ");
        expect(onSelect).toHaveBeenLastCalledWith("tools");
        expect(row("Tools")).toHaveAttribute("aria-selected", "true");
        expect(row("Cars")).toHaveAttribute("aria-selected", "false");
    });

    it("toggles an expand-only folder with Enter instead of picking it", async () => {
        const user = userEvent.setup();
        const onSelect = vi.fn();
        render(<Harness onSelect={onSelect} />);

        await user.tab();
        await user.keyboard("{Enter}");
        expect(row("Vehicles")).toHaveAttribute("aria-expanded", "true");

        await user.keyboard(" ");
        expect(row("Vehicles")).toHaveAttribute("aria-expanded", "false");
        expect(onSelect).not.toHaveBeenCalled();
    });

    it("shows only matches and the folders above them while searching, all open", () => {
        render(<Harness filter="sed" />);

        expect(rowNames()).toEqual(["Vehicles", "Cars", "Sedan"]);
        expect(row("Cars")).toHaveAttribute("aria-expanded", "true");
    });

    it("keeps everything under a matching folder", () => {
        render(<Harness filter="car" />);

        expect(rowNames()).toEqual(["Vehicles", "Cars", "Sedan", "Coupe"]);
    });

    it("does not close or toggle folders while searching", async () => {
        const user = userEvent.setup();
        render(<Harness filter="sed" />);

        await user.tab();
        await user.keyboard("{Enter}");
        expect(row("Vehicles")).toHaveAttribute("aria-expanded", "true");

        await user.keyboard("{ArrowRight}");
        expect(row("Cars")).toHaveFocus();
        await user.keyboard("{ArrowLeft}");
        expect(row("Vehicles")).toHaveFocus();
        expect(row("Vehicles")).toHaveAttribute("aria-expanded", "true");
    });

    it("announces when a search matches nothing", () => {
        render(<Harness filter="zzz" />);

        expect(screen.getByRole("status")).toHaveTextContent(EMPTY_TEXT);
        expect(screen.queryByRole("treeitem")).not.toBeInTheDocument();
    });

    it("names each labelled group, and drops a group with no match while searching", () => {
        const groups: SearchableTreeGroup[] = [
            { id: "a", label: "First", code: "1", nodes: [{ id: "a1", label: "Apple" }] },
            { id: "b", label: "Second", code: "2", nodes: [{ id: "b1", label: "Banana" }] },
        ];
        render(<Harness groups={groups} filter="ban" />);

        const tree = screen.getByRole("tree");
        expect(within(tree).getAllByRole("group")).toHaveLength(1);
        expect(within(tree).getByRole("group", { name: "Second" })).toContainElement(row("Banana"));
    });
});
