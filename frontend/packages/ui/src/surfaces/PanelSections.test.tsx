// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { I18nextProvider } from "react-i18next";
import { i18n } from "~/i18n/config";
import { OcThemeProvider } from "../theme/OcThemeProvider";
import { PanelSections, type PanelSection } from "./PanelSections";

function renderSections(sections: PanelSection[]) {
    return render(
        <I18nextProvider i18n={i18n}>
            <OcThemeProvider>
                <PanelSections sections={sections} />
            </OcThemeProvider>
        </I18nextProvider>,
    );
}

const section = (id: string, extra: Partial<PanelSection> = {}): PanelSection => ({
    id,
    title: id,
    children: <span>{`${id} body`}</span>,
    ...extra,
});

const SORT = "Sort";

describe("PanelSections", () => {
    it("toggles a section from a click on its header band", async () => {
        renderSections([section("Layers")]);
        expect(screen.getByText("Layers body")).toBeInTheDocument();

        await userEvent.click(screen.getByRole("heading", { name: "Layers" }));
        expect(screen.queryByText("Layers body")).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Toggle Layers section" })).toHaveAttribute(
            "aria-expanded",
            "false",
        );
    });

    it("does not toggle from a click on a header action", async () => {
        renderSections([section("Layers", { actions: <button type="button">{SORT}</button> })]);

        await userEvent.click(screen.getByRole("button", { name: "Sort" }));
        expect(screen.getByText("Layers body")).toBeInTheDocument();
    });

    it("puts a resize handle between open sections, skipping a collapsed one", () => {
        renderSections([section("A"), section("B", { defaultOpen: false }), section("C")]);

        const handles = screen.getAllByRole("separator");
        expect(handles).toHaveLength(1);
        expect(handles[0]).toHaveAccessibleName(/Resize A/);
    });

    it("does not toggle a section when a header press turns into a drag", () => {
        renderSections([section("A"), section("B")]);
        const header = screen.getByRole("heading", { name: "B" }).parentElement!;
        // jsdom has no pointer capture; stub it so the drag starts.
        let captured = false;
        header.setPointerCapture = () => {
            captured = true;
        };
        header.hasPointerCapture = () => captured;
        header.releasePointerCapture = () => {
            captured = false;
        };

        fireEvent.pointerDown(header, { button: 0, clientY: 100, pointerId: 1 });
        fireEvent.pointerMove(header, { clientY: 120, pointerId: 1 });
        fireEvent.pointerUp(header, { clientY: 120, pointerId: 1 });
        fireEvent.click(header, { detail: 1 });

        expect(screen.getByText("B body")).toBeInTheDocument();
    });
});
