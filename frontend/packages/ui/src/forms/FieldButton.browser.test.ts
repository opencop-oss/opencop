// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, ChakraProvider } from "@chakra-ui/react";
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { system } from "../theme/theme";
import { FieldButton } from "./FieldButton";

// Real layout: whether the value is cut off is measured, which happy-dom cannot do.

const VALUE = "Hostile/Faker · Land Unit › Movement and Maneuver › Infantry · Present";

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
                    h(FieldButton, {
                        label: "Edit",
                        value: VALUE,
                        placeholder: "Any",
                        onClick: () => {},
                    }),
                ),
            }),
        ),
    );
    return container.querySelector("button")!;
}

const tooltip = () => document.querySelector('[data-scope="tooltip"][data-part="content"]');
const tooltipOpen = () => tooltip()?.getAttribute("data-state") === "open";

it("shows the whole value in a tooltip when it is cut off", async () => {
    const button = await mount(160);

    await userEvent.hover(button);

    await expect.poll(tooltipOpen).toBe(true);
    expect(tooltip()?.textContent).toBe(VALUE);
});

it("shows no tooltip when the whole value fits", async () => {
    const button = await mount(900);

    await userEvent.hover(button);
    // Past the tooltip's open delay.
    await new Promise((resolve) => setTimeout(resolve, 600));

    expect(tooltipOpen()).toBe(false);
});

it("is as tall as the other compact panel fields", async () => {
    const button = await mount(300);

    // `sizes.control.panel`.
    expect(button.getBoundingClientRect().height).toBe(26);
});

it("sits flush with its underline, as the flushed inputs do", async () => {
    const button = await mount(300);

    expect(getComputedStyle(button).paddingLeft).toBe("0px");
    expect(getComputedStyle(button).paddingRight).toBe("0px");
});

it("glows for keyboard focus but not after a click", async () => {
    const button = await mount(300);

    await userEvent.click(button);
    expect(document.activeElement).toBe(button);
    expect(getComputedStyle(button).boxShadow).toBe("none");

    button.blur();
    await userEvent.keyboard("{Tab}");
    expect(document.activeElement).toBe(button);
    expect(getComputedStyle(button).boxShadow).not.toBe("none");
});
