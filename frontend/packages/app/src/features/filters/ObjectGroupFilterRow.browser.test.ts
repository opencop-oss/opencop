// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Real-browser test: a retired row's name is muted only if the colour reaches the name through
// the card's title slot, and only a real stylesheet and real computed styles resolve that. Focus
// is real here too: a browser blurs a focused button that becomes disabled, which happy-dom does
// not.
import { Box } from "@chakra-ui/react";
import { OcThemeProvider } from "@opencop/ui";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import "~/i18n/config";
import { useFilterPanelStore } from "./filter-panel.store";
import { ObjectGroupFilterRow } from "./ObjectGroupFilterRow";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function group(name: string, retired: boolean) {
    return { id: name, key: name, name, locked: false, retired, members: new Set<string>() };
}

function colourOf(element: Element | null | undefined): string {
    if (!element) throw new Error("not rendered");
    return getComputedStyle(element).color;
}

let mounted: { root: Root; container: HTMLElement } | undefined;

afterEach(() => {
    useFilterPanelStore.setState({ hiddenObjectGroups: [] });
    if (!mounted) return;
    const { root, container } = mounted;
    act(() => root.unmount());
    container.remove();
    mounted = undefined;
});

function mount(element: ReactElement): HTMLElement {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    mounted = { root, container };
    act(() => root.render(element));
    return container;
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

describe("ObjectGroupFilterRow", () => {
    it("mutes a retired group's name and leaves an ordinary group's at the default text colour", () => {
        const container = mount(
            createElement(
                OcThemeProvider,
                null,
                createElement(Box, { id: "default-text", color: "fg" }),
                createElement(Box, { id: "muted-text", color: "fg.muted" }),
                createElement(ObjectGroupFilterRow, {
                    sourceId: "s1",
                    group: group("Live", false),
                }),
                createElement(ObjectGroupFilterRow, { sourceId: "s1", group: group("Gone", true) }),
            ),
        );
        const defaultText = colourOf(container.querySelector("#default-text"));
        const mutedText = colourOf(container.querySelector("#muted-text"));
        const nameOf = (name: string) =>
            colourOf(
                [...container.querySelectorAll("bdi")].find((bdi) => bdi.textContent === name),
            );

        expect(defaultText).not.toBe(mutedText);
        expect(nameOf("Live")).toBe(defaultText);
        expect(nameOf("Gone")).toBe(mutedText);
    });

    it("keeps focus on the eye of a hidden retired group after the eye shows it", async () => {
        useFilterPanelStore.setState({ hiddenObjectGroups: [["s1", "Retired"]] });
        mount(
            createElement(
                OcThemeProvider,
                null,
                createElement(ObjectGroupFilterRow, {
                    sourceId: "s1",
                    group: group("Retired", true),
                }),
            ),
        );

        await userEvent.keyboard("{Tab}");
        const eye = document.activeElement;
        expect(eye).toHaveAccessibleName("Show object group Retired");
        await userEvent.keyboard("{Enter}");
        await nextFrame();
        await nextFrame();

        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([]);
        expect(eye).toHaveAccessibleName("Hide object group Retired");
        expect(document.activeElement).not.toBe(document.body);
        expect(document.activeElement).toBe(eye);
    });
});
