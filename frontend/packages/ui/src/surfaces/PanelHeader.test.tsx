// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { I18nextProvider } from "react-i18next";
import { i18n } from "~/i18n/config";
import { OcThemeProvider } from "../theme/OcThemeProvider";
import { PanelHeader } from "./PanelHeader";

const renderHeader = (header: ReactNode) =>
    render(
        <I18nextProvider i18n={i18n}>
            <OcThemeProvider>{header}</OcThemeProvider>
        </I18nextProvider>,
    );

const TITLE = "Layers";

/** Whether `a` comes before `b` in document order. */
const precedes = (a: Element, b: Element) =>
    !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

function SearchingHeader({ onChange }: { onChange: (value: string) => void }) {
    const [value, setValue] = useState("");
    return (
        <PanelHeader
            title={TITLE}
            search={{
                value,
                onChange: (next) => {
                    setValue(next);
                    onChange(next);
                },
                placeholder: "Search layers",
            }}
            searchActions={<button type="button">Create</button>}
        />
    );
}

describe("PanelHeader", () => {
    it("renders the title as a heading", () => {
        renderHeader(<PanelHeader title={TITLE} />);
        expect(screen.getByRole("heading", { name: TITLE })).toBeInTheDocument();
        expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
        expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });

    it("runs the back button, named by its label", async () => {
        const onClick = vi.fn();
        renderHeader(<PanelHeader title={TITLE} back={{ label: "Back to filters", onClick }} />);

        const back = screen.getByRole("button", { name: "Back to filters" });
        expect(precedes(back, screen.getByRole("heading", { name: TITLE }))).toBe(true);
        await userEvent.click(back);
        expect(onClick).toHaveBeenCalledOnce();
    });

    it("shows a search field under the title, named by its placeholder, with its actions", async () => {
        const onChange = vi.fn();
        renderHeader(<SearchingHeader onChange={onChange} />);

        const heading = screen.getByRole("heading", { name: TITLE });
        const field = screen.getByRole("searchbox", { name: "Search layers" });
        expect(precedes(heading, field)).toBe(true);

        await userEvent.type(field, "ro");
        expect(onChange).toHaveBeenLastCalledWith("ro");

        const create = screen.getByRole("button", { name: "Create" });
        expect(precedes(field, create)).toBe(true);
    });

    it("renders actions in the title row", () => {
        renderHeader(
            <PanelHeader
                title={TITLE}
                actions={<button type="button">Collapse all</button>}
                search={{ value: "", onChange: vi.fn(), placeholder: "Search layers" }}
            />,
        );

        const action = screen.getByRole("button", { name: "Collapse all" });
        const heading = screen.getByRole("heading", { name: TITLE });
        const field = screen.getByRole("searchbox", { name: "Search layers" });
        expect(precedes(heading, action)).toBe(true);
        expect(precedes(action, field)).toBe(true);
    });
});
