// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { OcThemeProvider } from "../theme/OcThemeProvider";
import { ActionsMenu } from "./ActionsMenu";

const renderMenu = (menu: ReactNode) => render(<OcThemeProvider>{menu}</OcThemeProvider>);

const LABEL = "Actions for Layer 1";

describe("ActionsMenu", () => {
    it("renders nothing when every item is skipped", () => {
        renderMenu(<ActionsMenu label={LABEL} items={[false, null, undefined]} />);
        expect(screen.queryByRole("button", { name: LABEL })).not.toBeInTheDocument();
    });

    it("lists the shown items as menu items when opened", async () => {
        renderMenu(
            <ActionsMenu
                label={LABEL}
                items={[
                    { value: "rename", label: "Rename", onSelect: vi.fn() },
                    false,
                    { value: "zoom", label: "Zoom to", onSelect: vi.fn(), disabled: true },
                ]}
            />,
        );

        await userEvent.click(screen.getByRole("button", { name: LABEL }));
        const items = await screen.findAllByRole("menuitem");
        expect(items.map((item) => item.textContent)).toEqual(["Rename", "Zoom to"]);
        expect(screen.getByRole("menuitem", { name: "Zoom to" })).toHaveAttribute(
            "aria-disabled",
            "true",
        );
    });

    it("runs a destructive item's onSelect", async () => {
        const onDelete = vi.fn();
        renderMenu(
            <ActionsMenu
                label={LABEL}
                items={[
                    { value: "delete", label: "Delete", onSelect: onDelete, destructive: true },
                ]}
            />,
        );

        await userEvent.click(screen.getByRole("button", { name: LABEL }));
        await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
        expect(onDelete).toHaveBeenCalledOnce();
    });
});
