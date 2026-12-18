// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Tabs } from "@chakra-ui/react";
import { render, screen, userEvent } from "~/test";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { EventsTabs } from "./EventsTabs";
import { isEventsTab, type EventsTab } from "./events-tab.util";

function Harness() {
    const [tab, setTab] = useState<EventsTab>("information");
    return (
        <Tabs.Root
            value={tab}
            onValueChange={(e) => {
                if (isEventsTab(e.value)) setTab(e.value);
            }}
        >
            <EventsTabs />
            <Tabs.Content value="information" data-testid="information-panel" />
            <Tabs.Content value="remarks" data-testid="remarks-panel" />
        </Tabs.Root>
    );
}

describe("EventsTabs", () => {
    it("names each icon-only tab and shows no visible label", () => {
        render(<Harness />);
        const tabs = screen.getAllByRole("tab");
        expect(tabs.map((tab) => tab.getAttribute("aria-label"))).toEqual([
            "Info",
            "Media",
            "Remarks",
            "History",
        ]);
        expect(tabs.every((tab) => tab.textContent === "")).toBe(true);
        expect(screen.getByRole("tablist", { name: "Event details" })).toBeInTheDocument();
    });

    it("selects a tab by click and moves between tabs with the arrow keys", async () => {
        render(<Harness />);
        expect(screen.getByRole("tab", { name: "Info" })).toHaveAttribute("aria-selected", "true");

        await userEvent.click(screen.getByRole("tab", { name: "Remarks" }));
        expect(screen.getByRole("tab", { name: "Remarks" })).toHaveAttribute(
            "aria-selected",
            "true",
        );
        expect(screen.getByTestId("remarks-panel")).toBeVisible();
        expect(screen.getByTestId("information-panel")).not.toBeVisible();

        await userEvent.keyboard("{ArrowLeft}");
        expect(screen.getByRole("tab", { name: "Media" })).toHaveFocus();
    });

    it("shows the tab's name on hover", async () => {
        render(<Harness />);
        await userEvent.hover(screen.getByRole("tab", { name: "History" }));
        expect(await screen.findByText("HISTORY")).toBeInTheDocument();
    });
});
