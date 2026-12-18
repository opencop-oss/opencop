// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Real-browser test: whether a row reads as muted is the product of the theme's `text` recipe,
// the row's own colour and the colour of the drawer around the list, and only a real stylesheet
// and real computed styles resolve all three. The `~/test` harness needs Node-only modules, so
// the section is mounted with React directly.
import { Box } from "@chakra-ui/react";
import type { ElementTypeSource } from "@opencop/elements";
import { useObjectGroupActions } from "@opencop/ingest";
import { IngestProvider } from "@opencop/ingest/provider";
import { OcThemeProvider } from "@opencop/ui";
import { act, createElement, useEffect, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import "~/i18n/config";
import { DataSourceObjectGroupsSection } from "./DataSourceObjectGroupsSection";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SOURCE_ID = "source-1";

/** The section reads object groups only, so no element type decodes. */
const NO_ELEMENT_TYPES: ElementTypeSource = {
    decodersFor: () => undefined,
    types: () => [],
    subscribe: () => () => undefined,
};

function group(name: string, retired: boolean) {
    return { id: name, key: name, name, locked: false, retired, members: new Set<string>() };
}

/** Delivers a snapshot the way the source that owns the topic would. */
function Snapshot() {
    const { replace } = useObjectGroupActions();
    useEffect(() => {
        replace(SOURCE_ID, {
            revision: 1,
            groups: [group("Live", false), group("Gone", true)],
        });
    }, [replace]);
    return null;
}

function colourOf(element: Element | null | undefined): string {
    if (!element) throw new Error("not rendered");
    return getComputedStyle(element).color;
}

let mounted: { root: Root; container: HTMLElement } | undefined;

afterEach(() => {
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

/** Renders the section inside a drawer whose own text is muted, as the real drawer's is. */
function renderSection() {
    const container = mount(
        createElement(
            OcThemeProvider,
            null,
            createElement(
                IngestProvider,
                { elementTypes: NO_ELEMENT_TYPES },
                createElement(Box, { id: "default-text", color: "fg" }),
                createElement(Box, { id: "muted-text", color: "fg.muted" }),
                createElement(
                    Box,
                    { color: "fg.muted" },
                    createElement(Snapshot),
                    createElement(DataSourceObjectGroupsSection, { sourceId: SOURCE_ID }),
                ),
            ),
        ),
    );
    return {
        defaultText: colourOf(container.querySelector("#default-text")),
        mutedText: colourOf(container.querySelector("#muted-text")),
        /** The colour of the span that holds the group's name. */
        nameOf: (name: string) =>
            colourOf(
                [...container.querySelectorAll("bdi")].find((bdi) => bdi.textContent === name)
                    ?.parentElement,
            ),
    };
}

describe("DataSourceObjectGroupsSection", () => {
    it("mutes a retired group's name and leaves an ordinary group's at the default text colour", () => {
        const { defaultText, mutedText, nameOf } = renderSection();

        expect(defaultText).not.toBe(mutedText);
        expect(nameOf("Live")).toBe(defaultText);
        expect(nameOf("Gone")).toBe(mutedText);
    });
});
