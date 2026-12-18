// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "~/test";
import { useToolSession } from "@opencop/tools";
import { resetInteractionForTest, setSessionForTest } from "~/test/interaction";
import type { PanelDefinition } from "./mapbar.config";
import { InfoPanel } from "./InfoPanel";

const { mockOpen, mockVisiblePanels } = vi.hoisted(() => ({
    mockOpen: { value: "" },
    mockVisiblePanels: { value: [] as PanelDefinition[] },
}));

vi.mock("./mapbar.hook", () => ({
    useMapbar: () => ({ open: mockOpen.value }),
}));

// Isolates InfoPanel's own lookup logic from the real panel registry (which
// pulls in every panel's content component, including the heavy map/weather
// ones) and from the runtime-feature-flag plumbing `useVisiblePanels` itself
// depends on.
vi.mock("./use-visible-panels.hook", () => ({
    useVisiblePanels: () => mockVisiblePanels.value,
}));

const WATCHBOX_PANEL: PanelDefinition = {
    id: "watchbox",
    translationKey: "watchbox:mapbar.watchbox",
    icon: () => null,
    content: () => <div data-testid="watchbox-panel-content" />,
};

const SETTINGS_PANEL: PanelDefinition = {
    id: "settings",
    translationKey: "mapbar.settings",
    icon: () => null,
    content: () => <div data-testid="settings-panel-content" />,
};

describe("InfoPanel", () => {
    it("mounts the panel whose id is both open and in the visible list", () => {
        mockOpen.value = "settings";
        mockVisiblePanels.value = [SETTINGS_PANEL];

        render(<InfoPanel />);

        expect(screen.getByTestId("settings-panel-content")).toBeInTheDocument();
        expect(screen.getByLabelText("Details panel")).toBeInTheDocument();
    });

    // Regression guard: a runtime flag turning a panel off must not leave a
    // one-paint window where InfoPanel still mounts it. `open` (sourced from
    // the mapbar store) can be stale for a render or two after the flag
    // flips — useMapbarSync's own correction only runs in an effect, after
    // paint. Resolving against the *visible* list (not the raw registry)
    // means that stale render finds nothing and renders null immediately,
    // instead of flashing the now-disabled panel's content.
    it("renders nothing when the stale open panel id is no longer in the visible list", () => {
        mockOpen.value = "watchbox";
        mockVisiblePanels.value = []; // watchbox flag just turned off

        render(<InfoPanel />);

        expect(screen.queryByTestId("watchbox-panel-content")).not.toBeInTheDocument();
        expect(screen.queryByLabelText("Details panel")).not.toBeInTheDocument();
    });

    it("renders nothing when no panel is open", () => {
        mockOpen.value = "";
        mockVisiblePanels.value = [SETTINGS_PANEL, WATCHBOX_PANEL];

        render(<InfoPanel />);

        expect(screen.queryByLabelText("Details panel")).not.toBeInTheDocument();
    });

    it("opens the session of the tool a panel declares to the panel's content", () => {
        const Phase = () => <div data-testid="phase">{useToolSession().phase}</div>;
        mockOpen.value = "tooled";
        mockVisiblePanels.value = [
            { ...SETTINGS_PANEL, id: "tooled", content: Phase, toolId: "acme.tool" },
        ];
        act(() =>
            setSessionForTest({
                kind: "draw",
                descriptorId: "acme.tool",
                epoch: 1,
                params: {},
                custody: false,
                locked: 0,
                draft: null,
            }),
        );

        render(<InfoPanel />);

        expect(screen.getByTestId("phase")).toHaveTextContent("draw");
        act(() => resetInteractionForTest());
    });
});
