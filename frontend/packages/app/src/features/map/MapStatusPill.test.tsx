// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, userEvent } from "~/test";
import { useMapbarStore } from "../mapbar/mapbar.store";
import { MapStatusPill } from "./MapStatusPill";

const PANEL = "test-panel";

function pill(count: number, onClear = vi.fn()) {
    return (
        <MapStatusPill
            panelId={PANEL}
            count={count}
            countLabel={`${count} things on`}
            clearLabel="Clear things"
            onClear={onClear}
            dismissLabel="Dismiss things"
        />
    );
}

beforeEach(() => {
    useMapbarStore.setState({ sidebarPanel: "" });
});

describe("MapStatusPill", () => {
    it("shows its count while the panel is closed, and nothing for a count of zero", () => {
        const { rerender } = render(pill(0));
        expect(screen.queryByRole("status")).not.toBeInTheDocument();

        rerender(pill(2));

        expect(screen.getByRole("status")).toHaveTextContent("2 things on");
    });

    it("is hidden while its panel is open", () => {
        useMapbarStore.setState({ sidebarPanel: PANEL });
        render(pill(2));

        expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("opens its panel from the count, and clears from the clear button", async () => {
        const user = userEvent.setup();
        const onClear = vi.fn();
        render(pill(2, onClear));

        await user.click(screen.getByRole("button", { name: "Clear things" }));
        expect(onClear).toHaveBeenCalledTimes(1);

        await user.click(screen.getByRole("button", { name: "2 things on" }));
        expect(useMapbarStore.getState().sidebarPanel).toBe(PANEL);
    });

    it("can be dismissed, and comes back when the count changes", async () => {
        const user = userEvent.setup();
        const { rerender } = render(pill(2));

        await user.click(screen.getByRole("button", { name: "Dismiss things" }));
        expect(screen.queryByRole("status")).not.toBeInTheDocument();

        rerender(pill(3));
        expect(screen.getByRole("status")).toHaveTextContent("3 things on");
    });

    it("comes back the next time its panel closes", async () => {
        const user = userEvent.setup();
        render(pill(2));
        await user.click(screen.getByRole("button", { name: "Dismiss things" }));

        act(() => useMapbarStore.setState({ sidebarPanel: PANEL }));
        act(() => useMapbarStore.setState({ sidebarPanel: "" }));

        expect(await screen.findByRole("status")).toHaveTextContent("2 things on");
    });
});
