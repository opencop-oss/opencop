// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Checkbox, Field, Input } from "@chakra-ui/react";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { I18nextProvider } from "react-i18next";
import { i18n } from "~/i18n/config";
import { OcThemeProvider } from "../theme/OcThemeProvider";
import { PanelField } from "./PanelField";

const renderField = (field: ReactNode) =>
    render(
        <I18nextProvider i18n={i18n}>
            <OcThemeProvider>{field}</OcThemeProvider>
        </I18nextProvider>,
    );

const LABEL = "Display name";
const WIDE = "Wide";
const NARROW = "Narrow";
const FREE = "Free";

/** The flex cell that directly holds the control. */
const cellOf = (control: HTMLElement) => control.parentElement!;

/** The declared `width` of an element's styles; jsdom drops `var()` from computed style. */
function declaredWidth(el: Element) {
    let width = "";
    for (const sheet of Array.from(document.styleSheets)) {
        for (const rule of Array.from(sheet.cssRules)) {
            if (rule instanceof CSSStyleRule && el.matches(rule.selectorText)) {
                width = rule.style.getPropertyValue("width") || width;
            }
        }
    }
    return width;
}

describe("PanelField", () => {
    it("names its control with the label", () => {
        renderField(
            <PanelField label={LABEL}>
                <Input />
            </PanelField>,
        );
        expect(screen.getByRole("textbox", { name: LABEL })).toBeInTheDocument();
    });

    it("uses an enclosing Field.Root instead of nesting its own", () => {
        renderField(
            <Field.Root invalid>
                <PanelField label={LABEL}>
                    <Field.Context>{(field) => <input {...field.getInputProps()} />}</Field.Context>
                </PanelField>
            </Field.Root>,
        );
        const input = screen.getByRole("textbox", { name: LABEL });
        // The outer field's state reaches the control, so no inner field shadows it.
        expect(input).toHaveAttribute("aria-invalid", "true");
        expect(document.querySelectorAll("label")).toHaveLength(1);
    });

    it("renders a plain-text label that names nothing when field is off", () => {
        renderField(
            <PanelField label={LABEL} field={false}>
                <Input />
            </PanelField>,
        );
        expect(screen.getByText(LABEL)).toBeInTheDocument();
        expect(screen.queryByRole("textbox", { name: LABEL })).not.toBeInTheDocument();
        expect(screen.getByRole("textbox")).toBeInTheDocument();
    });

    it("puts the control under the label when stacked", () => {
        renderField(
            <PanelField label={LABEL} layout="stacked" labelEnd={<span>50%</span>}>
                <Input />
            </PanelField>,
        );
        const input = screen.getByRole("textbox", { name: LABEL });
        const column = cellOf(input);
        expect(getComputedStyle(column).flexDirection).toBe("column");
        // The label line comes first in the column, the control after it.
        expect(column.firstElementChild).toContainElement(screen.getByText(LABEL));
        expect(column.lastElementChild).toBe(input);
    });

    it("fixes the control cell's width with controlWidth", () => {
        renderField(
            <>
                <PanelField label={WIDE} controlWidth="wide">
                    <Input />
                </PanelField>
                <PanelField label={NARROW} controlWidth="narrow">
                    <Input />
                </PanelField>
                <PanelField label={FREE}>
                    <Input />
                </PanelField>
            </>,
        );
        const width = (name: string) =>
            declaredWidth(cellOf(screen.getByRole("textbox", { name })));
        expect(width(WIDE)).toBe("var(--chakra-sizes-56)");
        expect(width(NARROW)).toBe("var(--chakra-sizes-36)");
        expect(width(FREE)).toBe("");
    });

    it("renders a hint under the row whose own checkbox keeps its own name", () => {
        renderField(
            <PanelField
                label={LABEL}
                hint={
                    <Checkbox.Root>
                        <Checkbox.HiddenInput />
                        <Checkbox.Control />
                        <Checkbox.Label>Apply to all</Checkbox.Label>
                    </Checkbox.Root>
                }
            >
                <Input />
            </PanelField>,
        );
        const input = screen.getByRole("textbox", { name: LABEL });
        const checkbox = screen.getByRole("checkbox", { name: "Apply to all" });
        expect(checkbox).not.toHaveAccessibleName(LABEL);
        expect(
            input.compareDocumentPosition(checkbox) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
    });
});
