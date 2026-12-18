// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, ChakraProvider, Input } from "@chakra-ui/react";
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { system } from "../theme/theme";
import { PanelField } from "./PanelField";

// Real styles and layout: computed colours and a narrow row's widths, which happy-dom cannot give.

const MESSAGE = "Name is required";

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(() => {
    root?.unmount();
    container?.remove();
    root = null;
    container = null;
});

async function mount(width: number): Promise<HTMLElement> {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
        root!.render(
            h(ChakraProvider, {
                value: system,
                children: h(
                    Box,
                    { w: `${width}px` },
                    h(PanelField, {
                        label: "Display Name",
                        error: MESSAGE,
                        controlWidth: "wide",
                        inset: false,
                        children: h(Input, { size: "panel", variant: "flushed" }),
                    }),
                ),
            }),
        ),
    );
    return container;
}

const icon = () => document.querySelector<HTMLElement>(`button[aria-label="${MESSAGE}"]`);
const label = (c: HTMLElement) => c.querySelector("label")!;

it("shows the error behind a red icon after the label, whatever the row's width", async () => {
    for (const width of [600, 330]) {
        const c = await mount(width);

        expect(icon()).toBeTruthy();
        expect(label(c).textContent).not.toContain(MESSAGE);
        root!.unmount();
        container!.remove();
        root = null;
        container = null;
    }
});

it("marks the control invalid and describes it with the error", async () => {
    const c = await mount(600);
    const input = c.querySelector("input")!;

    expect(input.getAttribute("aria-invalid")).toBe("true");
    const describedBy = input.getAttribute("aria-describedby")!.split(" ");
    expect(describedBy.map((id) => document.getElementById(id)?.textContent)).toContain(MESSAGE);
});

it("opens the error on click", async () => {
    await mount(600);

    await userEvent.click(icon()!);

    await expect
        .poll(
            () =>
                document.querySelector('[data-scope="tooltip"][data-part="content"]')?.textContent,
        )
        .toBe(MESSAGE);
});

it("keeps a narrow row inside its width instead of overflowing it", async () => {
    const c = await mount(300);

    const row = c.firstElementChild!.getBoundingClientRect();
    const input = c.querySelector("input")!.getBoundingClientRect();
    expect(input.right).toBeLessThanOrEqual(row.right + 0.5);
});
