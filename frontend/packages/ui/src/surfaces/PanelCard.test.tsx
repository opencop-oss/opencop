// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { I18nextProvider } from "react-i18next";
import { i18n } from "~/i18n/config";
import { OcThemeProvider } from "../theme/OcThemeProvider";
import { PanelCard } from "./PanelCard";

function renderCard(card: ReactNode) {
    return render(
        <I18nextProvider i18n={i18n}>
            <OcThemeProvider>{card}</OcThemeProvider>
        </I18nextProvider>,
    );
}

const TITLE = "Alpha";
const BODY = "Details body";

describe("PanelCard", () => {
    it("runs onActivate from the title button", async () => {
        const onActivate = vi.fn();
        renderCard(<PanelCard title={TITLE} onActivate={onActivate} />);

        await userEvent.click(screen.getByRole("button", { name: "Alpha" }));
        expect(onActivate).toHaveBeenCalledOnce();
    });

    it("does not activate when a click lands on one of its own controls", async () => {
        const onActivate = vi.fn();
        renderCard(
            <PanelCard
                title={TITLE}
                onActivate={onActivate}
                actions={<button type="button">Eye</button>}
            />,
        );

        await userEvent.click(screen.getByRole("button", { name: "Eye" }));
        expect(onActivate).not.toHaveBeenCalled();
    });

    it("opens its accordion content from the chevron", async () => {
        renderCard(
            <PanelCard title={TITLE}>
                <span>{BODY}</span>
            </PanelCard>,
        );

        const chevron = screen.getByRole("button", { name: "Toggle Alpha details" });
        expect(chevron).toHaveAttribute("aria-expanded", "false");
        expect(screen.queryByText("Details body")).not.toBeInTheDocument();

        await userEvent.click(chevron);
        expect(chevron).toHaveAttribute("aria-expanded", "true");
        expect(screen.getByText("Details body")).toBeInTheDocument();
    });

    it("runs a menu item without activating the row", async () => {
        const onActivate = vi.fn();
        const onSelect = vi.fn();
        renderCard(
            <PanelCard
                title={TITLE}
                onActivate={onActivate}
                menu={{
                    label: "Actions for Alpha",
                    items: [{ value: "pin", label: "Pin", onSelect }, false],
                }}
            />,
        );

        await userEvent.click(screen.getByRole("button", { name: "Actions for Alpha" }));
        await userEvent.click(await screen.findByRole("menuitem", { name: "Pin" }));
        expect(onSelect).toHaveBeenCalledOnce();
        expect(onActivate).not.toHaveBeenCalled();
    });

    it("renders no meta slot for a false meta", () => {
        renderCard(<PanelCard title={TITLE} meta={false} />);
        expect(screen.getByRole("group", { name: "Alpha" }).textContent).toBe("Alpha");
    });
});
