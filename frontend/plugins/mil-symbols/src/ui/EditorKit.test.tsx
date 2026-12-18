// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { milStdTranslations } from "@opencop/mil-std-core/translations";
import { act, screen, within } from "@testing-library/react";
import { HistoryDropdowns } from "@opencop/mil-std-core/editor";
import { createTestHost } from "@opencop/plugin-sdk/testing";
import milSymbolsPlugin from "../plugin";
import { Capability } from "../core";
import { EditorKit } from "./EditorKit";
import {
    createMilSymbolsStores,
    MilSymbolsProvider,
    type MilSymbolsStores,
} from "./MilSymbolsContext";
import { SidcProvider } from "./SidcContext";

/** A TAK 2525C code: the Symbol tool draws it, but it is not a 20-digit SIDC. */
const LEGACY = "SFGPUCI----D---";
/** Friendly infantry: a code the Symbol tool draws and edits. */
const INFANTRY = "10031000001211000000";

let stores: MilSymbolsStores;

beforeEach(() => {
    localStorage.clear();
    stores = createMilSymbolsStores();
});

describe("the Symbol editor's history", () => {
    it("shows a saved 2525C code as a tile that cannot be picked", async () => {
        expect(Capability.symbolCapable(LEGACY)).toBe(true);
        stores.history.getState().addRecent({ sidc: LEGACY, modifiers: {}, label: "Legacy" });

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
        expect(await screen.findByRole("button", { name: "Legacy" })).toHaveAttribute(
            "aria-disabled",
            "true",
        );
    });
});

describe("the tool editor the plugin registers", () => {
    it("shows a recent its install's commit records while the editor is open", async () => {
        const host = createTestHost({ plugin: milSymbolsPlugin, translations: milStdTranslations });
        const tool = host.contributions.tools.get("opencop.mil-symbols:symbolTool")!;
        host.render(tool.editor!, {
            capabilities: {
                toolSession: { phase: "draw", params: {}, setParams: vi.fn(), invalidate: vi.fn() },
            },
        });
        await userEvent.click(screen.getByRole("button", { name: "Recent" }));
        expect(screen.getByText("No recent symbols yet")).toBeVisible();

        // After the editor mounted: a store of its own, however made, would not see this write.
        act(() =>
            host.contributions.elementTypes
                .concernsFor("symbol")
                ?.onCommit?.({ getCode: () => INFANTRY, getModifiers: () => ({}) } as never),
        );

        expect(screen.queryByText("No recent symbols yet")).not.toBeInTheDocument();
        expect(
            within(screen.getByRole("dialog", { name: "Recent" })).getByRole("button", {
                name: /^10031000/,
            }),
        ).toBeVisible();
    });
});
