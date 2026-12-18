// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, ChakraProvider, Field, Input } from "@chakra-ui/react";
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { system } from "./theme";

// Real computed styles: happy-dom resolves no theme CSS, so the focus underline is tested here.

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(() => {
    root?.unmount();
    container?.remove();
    root = null;
    container = null;
});

async function mount(
    invalid: boolean,
    via: "field" | "aria" = "field",
): Promise<{ input: HTMLInputElement; red: string }> {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
        root!.render(
            h(ChakraProvider, {
                value: system,
                children: h(
                    Box,
                    null,
                    via === "field"
                        ? h(
                              Field.Root,
                              { invalid },
                              h(Input, {
                                  size: "panel",
                                  variant: "flushed",
                                  "aria-label": "Field",
                              }),
                          )
                        : h(Input, {
                              size: "panel",
                              variant: "flushed",
                              "aria-label": "Field",
                              "aria-invalid": invalid || undefined,
                          }),
                    h(Box, { id: "red-reference", color: "red.focusRing" }, "x"),
                ),
            }),
        ),
    );
    const input = container.querySelector("input")!;
    const red = getComputedStyle(container.querySelector("#red-reference")!).color;
    return { input, red };
}

it("draws a focused flushed field invalid through Field.Root with the red underline", async () => {
    const { input, red } = await mount(true);
    input.focus();

    const style = getComputedStyle(input);
    expect(style.borderBottomColor).toBe(red);
    expect(style.boxShadow).toContain(red);
});

it("draws a focused flushed field marked aria-invalid with the red underline", async () => {
    const { input, red } = await mount(true, "aria");
    input.focus();

    const style = getComputedStyle(input);
    expect(style.borderBottomColor).toBe(red);
    expect(style.boxShadow).toContain(red);
});

it("glows a focused flushed field only below its underline", async () => {
    const { input, red } = await mount(false);
    input.focus();

    const style = getComputedStyle(input);
    expect(style.borderBottomColor).not.toBe(red);
    // The two shadows the underline glow is made of, both pushed downward.
    expect(style.boxShadow).toMatch(/0px 1px 0px 0px.*0px 2px 6px 0px/);
    // The blur spreads sideways too; clipping to the field's sides keeps it off them.
    expect(style.clipPath).toBe("inset(0px 0px -8px)");
});
