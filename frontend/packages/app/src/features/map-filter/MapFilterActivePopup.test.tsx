// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it } from "vitest";
import { render, screen, userEvent } from "~/test";
import { useMapbarStore } from "../mapbar/mapbar.store";
import { MapFilterActivePopup } from "./MapFilterActivePopup";
import { MAP_FILTERS_PANEL_ID, useMapFilterStore } from "./map-filter.store";

beforeEach(() => {
    useMapbarStore.setState({ sidebarPanel: "" });
    useMapFilterStore.setState({ filters: [], activeNames: [], active: [] });
});

function turnOn(...names: string[]) {
    useMapFilterStore.setState({
        filters: names.map((name) => ({ name, combine: "ALL", predicates: [] })),
    });
    for (const name of names) useMapFilterStore.getState().actions.activateFilter(name);
}

describe("MapFilterActivePopup", () => {
    it("says how many filters are on while the Map Filter panel is closed", () => {
        turnOn("one", "two");
        render(<MapFilterActivePopup />);

        expect(screen.getByRole("status")).toHaveTextContent("2 filters active");
    });

    it("says nothing with no filter on, or while its panel is open", () => {
        const { unmount } = render(<MapFilterActivePopup />);
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
        unmount();

        turnOn("one");
        useMapbarStore.setState({ sidebarPanel: MAP_FILTERS_PANEL_ID });
        render(<MapFilterActivePopup />);
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("clears the active filters, and opens the Map Filter panel from the count", async () => {
        const user = userEvent.setup();
        turnOn("one");
        render(<MapFilterActivePopup />);

        await user.click(screen.getByRole("button", { name: "1 filter active" }));
        expect(useMapbarStore.getState().sidebarPanel).toBe(MAP_FILTERS_PANEL_ID);

        useMapbarStore.setState({ sidebarPanel: "" });
        await user.click(await screen.findByRole("button", { name: "Clear filters" }));
        expect(useMapFilterStore.getState().activeNames).toEqual([]);
    });
});
