// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { render, screen, userEvent } from "~/test";
import { installPlugins } from "~/test/plugins";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { noop } from "lodash";
import { defaultMapSettings, useMapSettingsStore } from "~/features/map/map-settings.store";
import { usePanelSectionsStore } from "~/features/mapbar/panel-sections.store";
import { MapSettings } from "./MapSettings";

/**
 * Characterization: the label toggles the settings panel lists. The list names no
 * element type: it comes from the renderers' `textSetting`, so the shapes and media-icons
 * subjects and the open MIL-STD plugin are installed.
 */
describe("MapSettings — label toggles today", () => {
    let dispose = noop;
    beforeEach(() => {
        dispose = installPlugins(["opencop.shapes", "opencop.media-icons", "opencop.mil-symbols"]);
    });
    afterEach(() => dispose());

    beforeEach(() => {
        useMapSettingsStore.setState({ ...defaultMapSettings });
        usePanelSectionsStore.setState({
            open: Object.fromEntries(
                ["general", "text", "text-visibility", "metrics"].map((id) => [
                    `settings:${id}`,
                    true,
                ]),
            ),
        });
    });

    it("lists one switch per element type the renderers declare, owner by owner", () => {
        render(<MapSettings />);

        const labels = screen
            .getAllByRole("switch")
            // The row's field label names each switch.
            .map((input) =>
                Array.from((input as HTMLInputElement).labels ?? [])
                    .map((label) => label.textContent ?? "")
                    .join("")
                    .trim(),
            )
            .filter((label) => label.endsWith(" Text"));

        expect(labels).toEqual([
            "Polygon Text",
            "Rectangle Text",
            "Ellipse Text",
            "Circle Text",
            "Arrow Text",
            "Angle Text",
            "Point Text",
            "Line Text",
            // Natives first, in the composition root's order; then plugins, by id.
            "Imported Icon Text",
            "Symbol Text",
        ]);
    });
});

describe("MapSettings — search", () => {
    let dispose = noop;
    beforeEach(() => {
        dispose = installPlugins(["opencop.shapes", "opencop.media-icons", "opencop.mil-symbols"]);
    });
    afterEach(() => dispose());

    beforeEach(() => {
        // Every section closed, so a match shows only because search opens it.
        useMapSettingsStore.setState({ ...defaultMapSettings });
        usePanelSectionsStore.setState({ open: {} });
    });

    const searchBox = () => screen.getByPlaceholderText("Search settings");

    it("keeps only the rows whose label matches, opening their sections", async () => {
        const user = userEvent.setup();
        render(<MapSettings />);

        await user.type(searchBox(), "OUTLINE");

        expect(screen.getByRole("region", { name: "General" })).toBeInTheDocument();
        expect(screen.getByText("Outline Color")).toBeInTheDocument();
        expect(screen.queryByText("Symbol Size")).not.toBeInTheDocument();
        expect(screen.queryByRole("region", { name: "Text" })).not.toBeInTheDocument();
        expect(usePanelSectionsStore.getState().open).toEqual({});
    });

    it("keeps every row of a section whose title matches", async () => {
        const user = userEvent.setup();
        render(<MapSettings />);

        await user.type(searchBox(), "general");

        expect(screen.getByText("Outline Color")).toBeInTheDocument();
        expect(screen.getByText("Symbol Size")).toBeInTheDocument();
        expect(screen.queryByRole("region", { name: "Visibility" })).not.toBeInTheDocument();
    });

    it("says so when nothing matches, and restores the sections when cleared", async () => {
        const user = userEvent.setup();
        render(<MapSettings />);

        await user.type(searchBox(), "no such setting");

        expect(screen.getByText("No matching settings")).toBeInTheDocument();
        expect(screen.queryByRole("region")).not.toBeInTheDocument();

        await user.clear(searchBox());

        expect(screen.queryByText("No matching settings")).not.toBeInTheDocument();
        expect(screen.getByRole("region", { name: "General" })).toBeInTheDocument();
        expect(screen.queryByText("Outline Color")).not.toBeInTheDocument();
    });
});
