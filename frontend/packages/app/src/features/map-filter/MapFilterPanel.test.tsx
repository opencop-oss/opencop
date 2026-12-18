// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it } from "vitest";
import { withPlugins } from "~/test/plugins";
import { act, render, screen, userEvent } from "~/test";
import { MapFilterPanel } from "./MapFilterPanel";
import { useMapFilterStore, type MapFilter } from "./map-filter.store";
import { useHistoricalStore } from "../historical/data-plane/historical.store";

// The SIDC fields come from the MIL-STD symbols plugin, installed the way the app's loader does.
withPlugins(["opencop.mil-symbols"]);

const SYMBOL_PATH = "properties.opencop.element.symbol";
const DISPLAY_NAME_PATH = "properties.opencop.displayName";

function displayNameFilter(name: string, values: string[]): MapFilter {
    return {
        name,
        combine: "ALL",
        predicates: [
            {
                path: DISPLAY_NAME_PATH,
                operation: "IN",
                values,
                negate: false,
                caseInsensitive: false,
            },
        ],
    };
}

// Pins what the Map Filters panel offers and saves, through what the operator sees.
describe("MapFilterPanel", () => {
    afterEach(() => {
        act(() => {
            useMapFilterStore.setState({ filters: [], activeNames: [], active: [] });
            useHistoricalStore.setState({ mode: "live" });
        });
    });

    it("filters the list by name from the header search", async () => {
        act(() =>
            useMapFilterStore.setState({
                filters: [
                    { name: "Hostiles", combine: "ALL", predicates: [] },
                    { name: "Friendlies", combine: "ALL", predicates: [] },
                ],
            }),
        );
        const user = userEvent.setup();
        render(<MapFilterPanel />);

        await user.type(screen.getByPlaceholderText("Search filters"), "host");

        expect(screen.getByRole("group", { name: "Hostiles" })).toBeInTheDocument();
        expect(screen.queryByRole("group", { name: "Friendlies" })).not.toBeInTheDocument();

        await user.type(screen.getByPlaceholderText("Search filters"), "zzz");
        expect(screen.getByText("No results")).toBeInTheDocument();
    });

    it("offers only the fields the map can evaluate, and no way to add one", async () => {
        const user = userEvent.setup();
        render(<MapFilterPanel />);

        await user.click(screen.getByRole("button", { name: "Create filter" }));
        await user.click(screen.getByPlaceholderText("Select a field"));

        const options = await screen.findAllByRole("option");
        expect(options.map((option) => option.textContent)).toEqual([
            "Display Name",
            "Symbol (2525D/E)",
            "SIDC",
            "SIDC: Standard Identity",
            "SIDC: Symbol Set",
        ]);

        await user.clear(screen.getByPlaceholderText("Select a field"));
        await user.paste("callsign");
        expect(await screen.findByText("No matching fields")).toBeInTheDocument();
        expect(screen.queryByRole("option", { name: /callsign/ })).not.toBeInTheDocument();
    });

    it("saves a symbol condition as its 2525D predicate and 2525C companion", async () => {
        const user = userEvent.setup();
        render(<MapFilterPanel />);

        await user.click(screen.getByRole("button", { name: "Create filter" }));
        await user.click(screen.getByPlaceholderText("Select a field"));
        await user.click(await screen.findByRole("option", { name: "SIDC: Standard Identity" }));
        await user.click(screen.getByPlaceholderText("Select a value"));
        await user.click(await screen.findByRole("option", { name: /Hostile\/Faker/ }));
        await user.type(screen.getByRole("textbox", { name: "Name" }), "Hostiles");
        await user.click(screen.getByRole("button", { name: "Save" }));

        expect(useMapFilterStore.getState().filters).toEqual([
            {
                name: "Hostiles",
                // Picking a symbol field switches the combinator to Any.
                combine: "ANY",
                predicates: [
                    {
                        path: SYMBOL_PATH,
                        operation: "SUBSTRING_IN",
                        values: ["6"],
                        offset: 3,
                        length: 1,
                        negate: false,
                        caseInsensitive: false,
                    },
                    {
                        path: SYMBOL_PATH,
                        operation: "SUBSTRING_IN",
                        values: ["H", "K"],
                        offset: 1,
                        length: 1,
                        negate: false,
                        caseInsensitive: false,
                    },
                ],
            },
        ]);
        expect(await screen.findByText("Hostiles")).toBeInTheDocument();
    });

    describe("editing a saved filter", () => {
        it("opens the builder pre-filled and saves the change in place", async () => {
            act(() => {
                useMapFilterStore
                    .getState()
                    .actions.addFilter(displayNameFilter("Alphas", ["Alpha"]));
                useMapFilterStore
                    .getState()
                    .actions.addFilter(displayNameFilter("Bravos", ["Bravo"]));
            });
            const user = userEvent.setup();
            render(<MapFilterPanel />);

            await user.click(screen.getByRole("button", { name: "Edit Alphas" }));

            expect(screen.getByText("Edit filter")).toBeInTheDocument();
            expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Alphas");
            await user.clear(screen.getByRole("textbox", { name: "Name" }));
            await user.type(screen.getByRole("textbox", { name: "Name" }), "Renamed");
            await user.click(screen.getByRole("button", { name: "Save" }));

            expect(useMapFilterStore.getState().filters).toEqual([
                displayNameFilter("Renamed", ["Alpha"]),
                displayNameFilter("Bravos", ["Bravo"]),
            ]);
        });

        it("keeps an active filter active across a rename", async () => {
            act(() => {
                const { addFilter, activateFilter } = useMapFilterStore.getState().actions;
                addFilter(displayNameFilter("Alphas", ["Alpha"]));
                activateFilter("Alphas");
            });
            const user = userEvent.setup();
            render(<MapFilterPanel />);

            await user.click(screen.getByRole("button", { name: "Edit Alphas" }));
            await user.type(screen.getByRole("textbox", { name: "Name" }), " two");
            await user.click(screen.getByRole("button", { name: "Save" }));

            expect(useMapFilterStore.getState().activeNames).toEqual(["Alphas two"]);
            expect(screen.getByRole("switch", { name: "Activate Alphas two" })).toBeChecked();
        });

        it("saves under its own name but refuses another filter's", async () => {
            act(() => {
                useMapFilterStore
                    .getState()
                    .actions.addFilter(displayNameFilter("Alphas", ["Alpha"]));
                useMapFilterStore
                    .getState()
                    .actions.addFilter(displayNameFilter("Bravos", ["Bravo"]));
            });
            const user = userEvent.setup();
            render(<MapFilterPanel />);

            await user.click(screen.getByRole("button", { name: "Edit Alphas" }));
            await user.clear(screen.getByRole("textbox", { name: "Name" }));
            await user.type(screen.getByRole("textbox", { name: "Name" }), "Bravos");
            await user.click(screen.getByRole("button", { name: "Save" }));
            expect(screen.getByText("A filter with that name already exists")).toBeInTheDocument();

            await user.clear(screen.getByRole("textbox", { name: "Name" }));
            await user.type(screen.getByRole("textbox", { name: "Name" }), "Alphas");
            await user.click(screen.getByRole("button", { name: "Save" }));
            expect(screen.queryByText("Edit filter")).not.toBeInTheDocument();
            expect(useMapFilterStore.getState().filters.map((f) => f.name)).toEqual([
                "Alphas",
                "Bravos",
            ]);
        });

        it("reads a symbol condition back as one row and re-saves it unchanged", async () => {
            const user = userEvent.setup();
            render(<MapFilterPanel />);
            await user.click(screen.getByRole("button", { name: "Create filter" }));
            await user.click(screen.getByPlaceholderText("Select a field"));
            await user.click(
                await screen.findByRole("option", { name: "SIDC: Standard Identity" }),
            );
            await user.click(screen.getByPlaceholderText("Select a value"));
            await user.click(await screen.findByRole("option", { name: /Hostile\/Faker/ }));
            await user.type(screen.getByRole("textbox", { name: "Name" }), "Hostiles");
            await user.click(screen.getByRole("button", { name: "Save" }));
            const [saved] = useMapFilterStore.getState().filters;

            await user.click(await screen.findByRole("button", { name: "Edit Hostiles" }));

            // The 2525C companion folds into the 2525D row rather than showing as a second one.
            expect(screen.getAllByRole("button", { name: /remove condition/i })).toHaveLength(1);
            await user.click(screen.getByRole("button", { name: "Save" }));
            expect(useMapFilterStore.getState().filters).toEqual([saved]);
        });

        it("disables Edit in historical mode", () => {
            act(() => {
                useMapFilterStore
                    .getState()
                    .actions.addFilter(displayNameFilter("Alphas", ["Alpha"]));
                useHistoricalStore.setState({ mode: "historical" });
            });
            render(<MapFilterPanel />);

            expect(screen.getByRole("button", { name: "Edit Alphas" })).toBeDisabled();
        });

        it("focuses the name on open and returns focus to the panel on Back", async () => {
            act(() =>
                useMapFilterStore
                    .getState()
                    .actions.addFilter(displayNameFilter("Alphas", ["Alpha"])),
            );
            const user = userEvent.setup();
            render(<MapFilterPanel />);

            await user.click(screen.getByRole("button", { name: "Edit Alphas" }));
            expect(screen.getByRole("textbox", { name: "Name" })).toHaveFocus();

            await user.click(screen.getByRole("button", { name: "Back" }));
            expect(document.activeElement).not.toBe(document.body);
            expect(document.activeElement).toContainElement(
                screen.getByRole("button", { name: "Edit Alphas" }),
            );
        });

        it("keeps a condition no field claims and saves it verbatim", async () => {
            const unclaimed: MapFilter = {
                name: "Legacy",
                combine: "ALL",
                predicates: [
                    {
                        path: "properties.custom.callsign",
                        operation: "EQUALS",
                        values: ["X"],
                        negate: false,
                        caseInsensitive: false,
                    },
                ],
            };
            act(() => useMapFilterStore.getState().actions.addFilter(unclaimed));
            const user = userEvent.setup();
            render(<MapFilterPanel />);

            await user.click(screen.getByRole("button", { name: "Edit Legacy" }));
            await user.click(screen.getByRole("button", { name: "Save" }));

            expect(useMapFilterStore.getState().filters).toEqual([unclaimed]);
        });
    });
});
