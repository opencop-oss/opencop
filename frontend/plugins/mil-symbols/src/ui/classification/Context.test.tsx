// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { createTestHost } from "@opencop/plugin-sdk/testing";
import milSymbolsPlugin from "../../plugin";
import { SIDC } from "../../core";
import { SidcProvider } from "../SidcContext";
import { Context } from "./Context";

/** Friendly infantry, with the context digit (the third) set to `digit`. */
const withContext = (digit: string) => SIDC.fromString(`10${digit}31000001211000000`);

describe("Context", () => {
    it("shows the edited code's context", () => {
        createTestHost({ plugin: milSymbolsPlugin }).render(
            <SidcProvider defaultValue={withContext("1")}>
                <Context />
            </SidcProvider>,
        );

        expect(screen.getByRole("combobox")).toHaveTextContent("Exercise");
    });

    it("renders a context digit outside Reality, Exercise and Simulation with nothing selected", () => {
        createTestHost({ plugin: milSymbolsPlugin }).render(
            <SidcProvider defaultValue={withContext("5")}>
                <Context />
            </SidcProvider>,
        );

        const select = screen.getByRole("combobox");
        expect(select).not.toHaveTextContent(/Reality|Exercise|Simulation/);
    });
});
