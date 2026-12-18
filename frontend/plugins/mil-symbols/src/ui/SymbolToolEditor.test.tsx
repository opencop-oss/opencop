// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createTestHost } from "@opencop/plugin-sdk/testing";
import milSymbolsPlugin from "../plugin";
import type { ToolSession } from "@opencop/tools";

/** The symbol tool's editor, as the plugin registers it, under a session. */
function renderSymbolEditor(toolSession: Partial<ToolSession>) {
    const host = createTestHost({ plugin: milSymbolsPlugin });
    return host.render(host.contributions.tools.get("opencop.mil-symbols:symbolTool")!.editor!, {
        capabilities: { toolSession },
    });
}
import { afterEach, describe, expect, it, vi } from "vitest";
import { Symbol } from "@opencop/elements";
import { SIDC, defaultSymbolSidc } from "../core";

/**
 * A code the SIDC editor cannot edit shows a read-only notice in its place, worded for why:
 * a 2525C track code, a code no library draws, or a drawn code outside the catalog.
 */

const MOCK_SYMBOL_EDITOR_LABEL = "Mock Symbol Editor";
/** Not an SIDC at all; no library draws it. */
const NON_SIDC_CODE = "not-a-symbol-code";
/** What the backend builds for a TAK track with no SIDC: friendly ground infantry, 2525C. */
const TAK_2525C_CODE = "sfgpuci--------";
/** 2525C-shaped, but neither library has a symbol for it. */
const UNCONVERTIBLE_2525C_CODE = "sfgpzzzzzz-----";
/** A 2525B-only code TAK sends (sea surface station): no 2525D row, but milsymbol draws it. */
const TAK_2525B_ONLY_CODE = "sfsp-----------";

/** The code the mock editor hands back when the operator picks. */
const pick = vi.hoisted(() => ({ next: "" }));

afterEach(() => {
    pick.next = "";
});

vi.mock("./SymbolEditor", () => ({
    SymbolEditor: ({ onChange }: { onChange?: (sidc: SIDC) => void }) => (
        <button type="button" onClick={() => onChange?.(SIDC.fromString(pick.next))}>
            {MOCK_SYMBOL_EDITOR_LABEL}
        </button>
    ),
}));

/** The session an editor sees while drawing or editing a symbol with this code. */
const drawingSymbol = (phase: "draw" | "edit", sidc: string) => ({
    phase,
    draft: Symbol.create({ position: [0, 0], sidc }),
});

describe("SymbolToolEditor", () => {
    it("shows the SIDC editor for normal symbol codes", () => {
        renderSymbolEditor(drawingSymbol("edit", defaultSymbolSidc().toString()));

        expect(screen.getByText(MOCK_SYMBOL_EDITOR_LABEL)).not.toBeNull();
    });

    it("shows a code that isn't an SIDC as not found", () => {
        renderSymbolEditor(drawingSymbol("edit", NON_SIDC_CODE));

        expect(screen.queryByText(MOCK_SYMBOL_EDITOR_LABEL)).toBeNull();
        expect(screen.getByText(/was not found/i)).not.toBeNull();
    });

    it("shows a 2525C track code read-only as 2525C", () => {
        renderSymbolEditor(drawingSymbol("edit", TAK_2525C_CODE));

        expect(screen.queryByText(MOCK_SYMBOL_EDITOR_LABEL)).toBeNull();
        expect(screen.getByText(/older 2525C format/i)).not.toBeNull();
        expect(screen.queryByText(/was not found/i)).toBeNull();
    });

    it("shows a 2525B-only code that milsymbol draws read-only as 2525C, not as not found", () => {
        renderSymbolEditor(drawingSymbol("edit", TAK_2525B_ONLY_CODE));

        expect(screen.getByText(/older 2525C format/i)).not.toBeNull();
        expect(screen.queryByText(/was not found/i)).toBeNull();
    });

    it("shows a drawn code outside the editor's catalog read-only, not as not found", () => {
        renderSymbolEditor(drawingSymbol("edit", "12031000001211000000"));

        expect(screen.queryByText(MOCK_SYMBOL_EDITOR_LABEL)).toBeNull();
        expect(screen.getByText(/isn't in the Symbol Editor's catalog/i)).not.toBeNull();
        expect(screen.queryByText(/was not found/i)).toBeNull();
    });

    it("shows a 2525C code no library draws as not found", () => {
        renderSymbolEditor(drawingSymbol("edit", UNCONVERTIBLE_2525C_CODE));

        expect(screen.queryByText(MOCK_SYMBOL_EDITOR_LABEL)).toBeNull();
        expect(screen.getByText(/was not found/i)).not.toBeNull();
    });

    it("keeps a 30-digit code's positions 21-30 when the operator edits it", async () => {
        // A 2525E change 1 infantry unit with an installation frame (23 = 5) in country 840.
        const draft = Symbol.create({ position: [0, 0], sidc: "150310000012110000000050000840" });
        pick.next = "15061000001211000000";
        renderSymbolEditor({ phase: "edit", draft, setParams: vi.fn(), invalidate: vi.fn() });

        await userEvent.click(screen.getByRole("button", { name: MOCK_SYMBOL_EDITOR_LABEL }));

        expect(draft.getCode()).toBe("150610000012110000000050000840");
    });

    it("judges positions 21-30 against the code the edit started from, not the last pick", async () => {
        const stored = "150310000012110000000050000840";
        const draft = Symbol.create({ position: [0, 0], sidc: stored });
        renderSymbolEditor({ phase: "edit", draft, setParams: vi.fn(), invalidate: vi.fn() });
        const editor = screen.getByRole("button", { name: MOCK_SYMBOL_EDITOR_LABEL });

        pick.next = "15031500001101000000";
        await userEvent.click(editor);
        expect(draft.getCode()).toBe("150315000011010000000000000840");
        pick.next = "15031000001211000000";
        await userEvent.click(editor);

        expect(draft.getCode()).toBe(stored);
    });
});
