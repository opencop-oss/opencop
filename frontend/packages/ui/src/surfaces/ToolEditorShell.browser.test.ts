// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { ChakraProvider } from "@chakra-ui/react";
import { noop } from "lodash";
import { act, createElement as h, Fragment } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { system } from "../theme/theme";
import { ToolEditorShell } from "./ToolEditorShell";

// Chromium decides what a click focuses and what matches `:focus-visible`; happy-dom
// models neither, so auto-hide's focus rules are tested here.

const LABELS = { pin: "Pin", unpin: "Unpin", collapse: "Collapse panel", expand: "Expand panel" };
const TILE = "Tile";
const FIELD = "SIDC";
const MAP_ID = "map";
/** Longer than the fade and the roll-up together. */
const COLLAPSE_MS = 700;

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(() => {
    root?.unmount();
    container?.remove();
    root = null;
    container = null;
});

async function mount() {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    const shell = h(ToolEditorShell, {
        title: "Editor",
        autoHide: true,
        onAutoHideChange: noop,
        labels: LABELS,
        children: h(
            Fragment,
            null,
            h("button", { type: "button" }, TILE),
            h("input", { "aria-label": FIELD }),
        ),
    });
    const page = h(
        "div",
        { style: { display: "flex", gap: "40px", height: "500px" } },
        shell,
        h("div", { "data-testid": MAP_ID, style: { width: "300px", height: "400px" } }),
    );
    await act(async () => root!.render(h(ChakraProvider, { value: system, children: page })));
}

const byLabel = (label: string) => document.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
const map = () => document.querySelector<HTMLElement>(`[data-testid="${MAP_ID}"]`)!;
const tile = () => [...document.querySelectorAll("button")].find((b) => b.textContent === TILE)!;
const isExpanded = () => document.querySelector(`[aria-label="${LABELS.collapse}"]`) !== null;
const settle = () => new Promise((resolve) => setTimeout(resolve, COLLAPSE_MS));

/** Tab from the chevron into the field, so the field holds keyboard (`:focus-visible`) focus. */
async function tabIntoField() {
    await userEvent.hover(tile());
    byLabel(LABELS.collapse).focus();
    await userEvent.keyboard("{Tab}{Tab}");
    expect(document.activeElement).toBe(byLabel(FIELD));
}

describe("ToolEditorShell auto-hide in a browser", () => {
    it("collapses on leave after a mouse click focused a control inside", async () => {
        await mount();
        await userEvent.click(tile());
        expect(document.activeElement).toBe(tile());

        await userEvent.hover(map());
        await settle();

        expect(isExpanded()).toBe(false);
    });

    it("stays open on leave while keyboard focus is inside, keeping that focus", async () => {
        await mount();
        await tabIntoField();

        await userEvent.hover(map());
        await settle();

        expect(isExpanded()).toBe(true);
        expect(document.activeElement).toBe(byLabel(FIELD));
    });

    it("collapses once keyboard focus leaves while the pointer is outside", async () => {
        await mount();
        await tabIntoField();
        await userEvent.hover(map());
        await settle();
        expect(isExpanded()).toBe(true);

        await userEvent.click(map());
        await settle();

        expect(isExpanded()).toBe(false);
    });
});

describe("width beside the right-hand panel", () => {
    /** The map's chrome row: the editor outlet grows, the right-hand panel is 32rem. */
    async function mountRow(width: number): Promise<{ panel: number; right: number }> {
        container = document.createElement("div");
        document.body.append(container);
        root = createRoot(container);
        const shell = h(ToolEditorShell, {
            title: "Editor",
            autoHide: false,
            onAutoHideChange: noop,
            labels: LABELS,
            children: h("div", { style: { whiteSpace: "nowrap" } }, "A long entity row ".repeat(6)),
        });
        const row = h(
            "div",
            { style: { display: "flex", width: `${width}px`, height: "500px" } },
            h("div", { style: { display: "flex", flex: "1" } }, shell),
            h("aside", { "data-testid": "right", style: { width: "32rem" } }),
        );
        await act(async () => root!.render(h(ChakraProvider, { value: system, children: row })));
        const panel = container
            .querySelector<HTMLElement>("aside")!
            .previousElementSibling!.firstElementChild!.getBoundingClientRect().width;
        const right = container.querySelector("aside")!.getBoundingClientRect().width;
        return { panel, right };
    }

    it("keeps its full width while there is room", async () => {
        expect(await mountRow(1100)).toEqual({ panel: 448, right: 512 });
    });

    it("narrows to its floor before the right-hand panel gives up any width", async () => {
        expect(await mountRow(900)).toEqual({ panel: 388, right: 512 });
    });

    it("holds its floor and lets the right-hand panel narrow below that", async () => {
        expect(await mountRow(700)).toEqual({ panel: 320, right: 380 });
    });
});
