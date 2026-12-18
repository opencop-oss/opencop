// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createTestHost } from "@opencop/plugin-sdk/testing";
import { milStdTranslations } from "@opencop/mil-std-core/translations";
import milSymbolsPlugin from "../plugin";
import { EditorShell, HistoryDropdowns } from "@opencop/mil-std-core/editor";
import { EditorKit } from "./EditorKit";
import {
    createMilSymbolsStores,
    MilSymbolsProvider,
    type MilSymbolsStores,
} from "./MilSymbolsContext";
import { SidcProvider } from "./SidcContext";

let stores: MilSymbolsStores;

beforeEach(() => {
    localStorage.clear();
    stores = createMilSymbolsStores();
});

// The test host loads only the plugin's own bundles and the ones it is given, so a string
// still addressed to the host catalog renders as its raw key here. The MIL-STD plugins' shared
// namespaces are the host's to register, so the tests pass them in as the host does.
describe("mil-symbols chrome strings resolve from the plugin's own namespace", () => {
    it("labels the editor shell's panel controls", () => {
        createTestHost({ plugin: milSymbolsPlugin, translations: milStdTranslations }).render(
            <MilSymbolsProvider stores={stores}>
                <EditorKit>
                    <EditorShell title="Symbol" showPreview={false}>
                        <div />
                    </EditorShell>
                </EditorKit>
            </MilSymbolsProvider>,
        );
        expect(screen.getByRole("button", { name: /^(Pin|Unpin) panel$/ })).toBeTruthy();
        expect(screen.getByRole("button", { name: /^(Collapse|Expand) panel$/ })).toBeTruthy();
    });

    it("pins the panel through this plugin's own preferences", () => {
        stores.preferences.setState({ autoHide: true });
        createTestHost({ plugin: milSymbolsPlugin, translations: milStdTranslations }).render(
            <MilSymbolsProvider stores={stores}>
                <EditorKit>
                    <EditorShell title="Symbol" showPreview={false}>
                        <div />
                    </EditorShell>
                </EditorKit>
            </MilSymbolsProvider>,
        );

        fireEvent.click(screen.getByRole("button", { name: "Pin panel" }));

        expect(stores.preferences.getState().autoHide).toBe(false);
    });

    it("names the history dropdowns, each opening its own list", async () => {
        createTestHost({ plugin: milSymbolsPlugin, translations: milStdTranslations }).render(
            <SidcProvider>
                <MilSymbolsProvider stores={stores}>
                    <EditorKit>
                        <HistoryDropdowns />
                    </EditorKit>
                </MilSymbolsProvider>
            </SidcProvider>,
        );

        await userEvent.click(screen.getByRole("button", { name: "Recent" }));
        expect(await screen.findByText("No recent symbols yet")).toBeTruthy();

        await userEvent.click(screen.getByRole("button", { name: "Favorites" }));
        expect(await screen.findByText("No favorite symbols yet")).toBeTruthy();
    });
});
