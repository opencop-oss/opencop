// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from "vitest";
import { codec } from "@opencop/scene";
import { createActions, ElementStore } from "@opencop/ingest";
import { MapManager } from "~/features/map/MapManager";
import { useMapStore } from "~/features/map/core/map.store";
import { attachHoverResponses } from "~/features/map/hover-responses";

import { nativeOwner } from "~/features/contributions/contribution-guard";
import { watchboxPickResponse } from "./watchbox-click";
import { createWatchboxPanelStore } from "./watchbox-panel.store";
import { WATCHBOX_DRAFT_KEY, WATCHBOX_STORE_ID } from "./watchbox.store";
import { testHost } from "~/test/host";

/**
 * The whole hover chain, end to end: deck's `onHover` on the map manager, the host's
 * hover in the map store, the hover dispatcher, and watchbox's own response labelling
 * the watchbox it is handed.
 */

/** The id the host stores watchbox's pick response under, which its scene's objects answer with. */
const STORED_STORE_ID = `opencop.watchbox:${WATCHBOX_STORE_ID}`;

const disposers: (() => void)[] = [];

function setup() {
    const panel = createWatchboxPanelStore();
    const elements = new ElementStore();
    const manager = new MapManager(elements, createActions(elements));
    const deckProps: Record<string, (...args: unknown[]) => void> = {};
    manager.bindDeck({
        setProps: vi.fn((props: Record<string, (...args: unknown[]) => void>) => {
            Object.assign(deckProps, props);
        }),
    } as never);
    disposers.push(
        testHost().registries.pickResponses.register(nativeOwner("opencop.watchbox"), {
            id: WATCHBOX_STORE_ID,
            response: watchboxPickResponse({ open: vi.fn() }, panel),
        }),
        attachHoverResponses(testHost().registries.pickResponses),
    );
    const hover = (key: string | undefined) =>
        deckProps.onHover({
            x: 0,
            y: 0,
            object: key
                ? {
                      primitiveId: codec.encode({
                          object: { type: STORED_STORE_ID, key },
                          nanoid: "n",
                      }),
                  }
                : undefined,
            layer: key ? { id: "scene" } : null,
        });
    return { manager, hover, panel, label: () => panel.getState().hovered };
}

afterEach(() => {
    for (const dispose of disposers.splice(0).reverse()) dispose();
    useMapStore.getState().resetHover();
});

describe("watchbox hover, end to end", () => {
    it("labels the watchbox under the pointer, and clears the label off it", () => {
        const { hover, label } = setup();

        hover("w1");
        expect(label()).toBe("w1");

        hover(undefined);
        expect(label()).toBeNull();
    });

    it("keeps the label while a surface owns the pointer, and clears it on release", () => {
        const { manager, hover, label } = setup();
        hover("w1");

        manager.suppressHoverClear(true);
        hover(undefined);
        expect(label()).toBe("w1");

        manager.suppressHoverClear(false);
        expect(label()).toBeNull();
    });

    it("clears the label when watchbox's response is removed, and when the map is disposed", () => {
        const { manager, hover, panel, label } = setup();
        hover("w1");
        disposers.shift()?.();
        expect(label()).toBeNull();

        disposers.push(
            testHost().registries.pickResponses.register(nativeOwner("opencop.watchbox"), {
                id: WATCHBOX_STORE_ID,
                response: watchboxPickResponse({ open: vi.fn() }, panel),
            }),
        );
        expect(label()).toBe("w1");
        manager.dispose();
        expect(label()).toBeNull();
    });

    it("labels nothing over the watchbox being drawn", () => {
        const { hover, label } = setup();

        hover(WATCHBOX_DRAFT_KEY);

        expect(label()).toBeNull();
    });
});
