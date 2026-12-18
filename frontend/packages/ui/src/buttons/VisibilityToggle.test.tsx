// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { I18nextProvider } from "react-i18next";
import { i18n } from "~/i18n/config";
import { OcTooltip } from "../overlays/OcTooltip";
import { OcThemeProvider } from "../theme/OcThemeProvider";
import { VisibilityToggle } from "./VisibilityToggle";

const renderToggle = (toggle: ReactNode) =>
    render(
        <I18nextProvider i18n={i18n}>
            <OcThemeProvider>{toggle}</OcThemeProvider>
        </I18nextProvider>,
    );

const CUSTOM_LABEL = "Toggle all";
const TOOLTIP = "Visibility";

describe("VisibilityToggle", () => {
    it("is named Hide or Show with the thing's name", () => {
        const { rerender } = renderToggle(
            <VisibilityToggle name="Roads" visible onVisibleChange={vi.fn()} />,
        );
        expect(screen.getByRole("button", { name: "Hide Roads" })).toBeInTheDocument();

        rerender(
            <I18nextProvider i18n={i18n}>
                <OcThemeProvider>
                    <VisibilityToggle name="Roads" visible={false} onVisibleChange={vi.fn()} />
                </OcThemeProvider>
            </I18nextProvider>,
        );
        expect(screen.getByRole("button", { name: "Show Roads" })).toBeInTheDocument();
    });

    it("takes a custom label in place of the built name", () => {
        renderToggle(<VisibilityToggle label={CUSTOM_LABEL} visible onVisibleChange={vi.fn()} />);
        expect(screen.getByRole("button", { name: CUSTOM_LABEL })).toBeInTheDocument();
    });

    it("reports the toggled visibility on click", async () => {
        const onVisibleChange = vi.fn();
        renderToggle(
            <VisibilityToggle name="Roads" visible={false} onVisibleChange={onVisibleChange} />,
        );

        await userEvent.click(screen.getByRole("button", { name: "Show Roads" }));
        expect(onVisibleChange).toHaveBeenCalledWith(true);
    });

    it("still toggles as a tooltip's trigger, which injects its own click handler", async () => {
        const onVisibleChange = vi.fn();
        renderToggle(
            <OcTooltip content={TOOLTIP}>
                <VisibilityToggle name="Roads" visible onVisibleChange={onVisibleChange} />
            </OcTooltip>,
        );

        await userEvent.click(screen.getByRole("button", { name: "Hide Roads" }));
        expect(onVisibleChange).toHaveBeenCalledWith(false);
    });
});
