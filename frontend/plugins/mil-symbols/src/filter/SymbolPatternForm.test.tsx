// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createTestHost } from "@opencop/plugin-sdk/testing";
import { milStdTranslations } from "@opencop/mil-std-core/translations";
import milSymbolsPlugin from "../plugin";
import { SymbolPatternForm } from "./SymbolPatternForm";
import { toMask } from "./sidc-pattern.model";

function renderForm(pattern: Parameters<typeof SymbolPatternForm>[0]["pattern"]) {
    const onChange = vi.fn();
    createTestHost({ plugin: milSymbolsPlugin, translations: milStdTranslations }).render(
        <SymbolPatternForm pattern={pattern} onChange={onChange} />,
    );
    return onChange;
}

describe("SymbolPatternForm", () => {
    it("matches a picked entity folder and everything beneath it", async () => {
        const onChange = renderForm({ identity: "6", symbolSet: "10" });

        await userEvent.click(await screen.findByText("Movement and Maneuver"));

        const picked = onChange.mock.calls.at(-1)?.[0];
        expect(picked).toEqual({ identity: "6", symbolSet: "10", entity: "12" });
        // Entity type and subtype stay open in the mask.
        expect(toMask(picked)).toBe("???610????12????????");
    });

    it("explains how to reach the entity tree instead of showing it empty", () => {
        renderForm({});

        expect(screen.getByText(/Choose a symbol set, or search/)).toBeInTheDocument();
        expect(screen.queryByTestId("entity-browser")).not.toBeInTheDocument();
    });

    it("leaves the entity tree's positions unavailable until a symbol set is chosen", () => {
        renderForm({});

        expect(screen.getByRole("combobox", { name: "Modifier 1" })).toBeDisabled();
        // aria-disabled, so a click on it can't drop focus to the page.
        expect(screen.getByRole("button", { name: "Any entity" })).toHaveAttribute(
            "aria-disabled",
            "true",
        );
    });

    it("clears the entity path with Any entity", async () => {
        const onChange = renderForm({ symbolSet: "10", entity: "12", entityType: "11" });

        await userEvent.click(screen.getByRole("button", { name: "Any entity" }));

        expect(onChange).toHaveBeenLastCalledWith({ symbolSet: "10" });
    });
});
