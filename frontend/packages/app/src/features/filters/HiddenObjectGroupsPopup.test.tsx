// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useObjectGroupActions } from "@opencop/ingest";
import { useEffect } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { act, render, screen, userEvent } from "~/test";
import { useMapbarStore } from "../mapbar/mapbar.store";
import { HiddenObjectGroupsNotice } from "./HiddenObjectGroupsNotice";
import { HiddenObjectGroupsPopup } from "./HiddenObjectGroupsPopup";
import { LAYERS_AND_SOURCES_PANEL_ID, useFilterPanelStore } from "./filter-panel.store";

// The pill above the map and the notice in the Events list both report the Object Groups the user
// has hidden, as the Map Filter pill reports active filters. These tests use the real ingest
// providers and a real ObjectGroupStore.

type Actions = ReturnType<typeof useObjectGroupActions>;
let actions: Actions;

function Writer() {
    const handle = useObjectGroupActions();
    useEffect(() => {
        actions = handle;
    }, [handle]);
    return null;
}

const group = (key: string) => ({
    id: `id-${key}`,
    key,
    name: key,
    locked: false,
    retired: false,
    members: new Set(["a"]),
});

function deliver(...keys: string[]) {
    act(() => actions.replace("s1", { revision: 1, groups: keys.map(group) }));
}

beforeEach(() => {
    useFilterPanelStore.setState(useFilterPanelStore.getInitialState(), true);
    useMapbarStore.setState({ sidebarPanel: "" });
});

describe("HiddenObjectGroupsPopup", () => {
    it("says how many groups are hidden while Layers & Sources is closed", async () => {
        useFilterPanelStore.setState({
            hiddenObjectGroups: [
                ["s1", "id-alpha"],
                ["s1", "id-bravo"],
            ],
        });
        render(
            <>
                <Writer />
                <HiddenObjectGroupsPopup />
            </>,
        );
        deliver("alpha", "bravo", "charlie");

        expect(await screen.findByRole("status")).toHaveTextContent("2 object groups hidden");
    });

    it("does not count a hidden group the source no longer holds", async () => {
        useFilterPanelStore.setState({
            hiddenObjectGroups: [
                ["s1", "id-alpha"],
                ["s1", "id-gone"],
            ],
        });
        render(
            <>
                <Writer />
                <HiddenObjectGroupsPopup />
            </>,
        );
        deliver("alpha");

        expect(await screen.findByRole("status")).toHaveTextContent("1 object group hidden");
    });

    it("hides while Layers & Sources is open and returns when it closes", async () => {
        useFilterPanelStore.setState({ hiddenObjectGroups: [["s1", "id-alpha"]] });
        render(
            <>
                <Writer />
                <HiddenObjectGroupsPopup />
            </>,
        );
        deliver("alpha");
        expect(await screen.findByRole("status")).toBeInTheDocument();

        act(() => useMapbarStore.setState({ sidebarPanel: LAYERS_AND_SOURCES_PANEL_ID }));
        expect(screen.queryByRole("status")).not.toBeInTheDocument();

        act(() => useMapbarStore.setState({ sidebarPanel: "" }));
        expect(await screen.findByRole("status")).toBeInTheDocument();
    });

    it("opens Layers & Sources from the count, and shows every group again from the clear button", async () => {
        const user = userEvent.setup();
        useFilterPanelStore.setState({
            hiddenObjectGroups: [
                ["s1", "id-alpha"],
                ["s9", "id-elsewhere"],
            ],
        });
        render(
            <>
                <Writer />
                <HiddenObjectGroupsPopup />
            </>,
        );
        deliver("alpha");

        await user.click(await screen.findByRole("button", { name: "1 object group hidden" }));
        expect(useMapbarStore.getState().sidebarPanel).toBe(LAYERS_AND_SOURCES_PANEL_ID);

        act(() => useMapbarStore.setState({ sidebarPanel: "" }));
        await user.click(await screen.findByRole("button", { name: "Show all object groups" }));
        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([]);
    });
});

describe("HiddenObjectGroupsNotice", () => {
    it("is empty with nothing hidden, then says how many groups are hidden", async () => {
        render(
            <>
                <Writer />
                <HiddenObjectGroupsNotice />
            </>,
        );
        deliver("alpha", "bravo");
        // The live region is in the accessibility tree, and empty, before anything is hidden.
        const region = screen.getByRole("status");
        expect(region).toBeEmptyDOMElement();
        expect(screen.getByText("", { selector: "p" })).not.toBeVisible();

        act(() => useFilterPanelStore.getState().toggleHiddenObjectGroup("s1", "id-alpha"));
        act(() => useFilterPanelStore.getState().toggleHiddenObjectGroup("s1", "id-bravo"));

        expect(
            await screen.findByText("2 object groups hidden", { selector: "p" }),
        ).toBeInTheDocument();
        expect(screen.getByRole("status")).toBe(region);
        expect(region).toHaveTextContent("2 object groups hidden");
    });
});
