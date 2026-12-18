// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ListLayout, PlacementHint } from "./placement.ts";
import type { ComponentType } from "react";
import type { Element } from "@opencop/elements";

/**
 * Where a right-click must land for a context-menu item to show: on empty map
 * ("ground"), or on a map object of one element `type` in one store. `type` is named by
 * the one reference rule: short for the owner's own type, `<ownerId>:<name>` for another
 * owner's, a legacy name as it is.
 * `store` defaults to the element store, and only element-store objects open
 * the menu today, so a target naming another store is refused.
 */
export type ContextMenuTarget =
    | { readonly kind: "ground" }
    | { readonly kind: "object"; readonly store?: string; readonly type: string };

/** What the menu was opened on, as it was when the menu opened. */
export interface ContextMenuSnapshot {
    /** Where the right-click landed, `[lng, lat]`. */
    readonly lngLat: readonly [number, number];
    /** The element under it; absent on ground. */
    readonly element?: Element;
}

/** What a contributed menu body receives. */
export interface ContextMenuContentProps {
    readonly target: ContextMenuSnapshot;
    /** Close the menu. */
    close(): void;
}

interface ContextMenuItemBase {
    /**
     * Short, unique among the owner's items; the host stores it as `<ownerId>:<id>`.
     * Other owners name it by its stored id, so it never changes once shipped.
     */
    readonly id: string;
    /** Where the item goes; after the host's own items (`host`) when omitted. */
    readonly placement?: PlacementHint;
    readonly target: ContextMenuTarget;
    /** The item changes data, so it is hidden in historical mode. */
    readonly mutates?: boolean;
}

/** An item that starts a tool: the host activates it, at the right-click when `placeAt`. */
export interface ContextMenuActionItem extends ContextMenuItemBase {
    /** Translation key of the item's label. */
    readonly labelKey: string;
    readonly activate: { readonly toolId: string; readonly placeAt?: boolean };
}

/**
 * An item that draws its own menu body — a readout, a group of options. It
 * renders inside the menu, so it uses the menu's own item components. Contained:
 * one that throws shows nothing.
 */
export interface ContextMenuContentItem extends ContextMenuItemBase {
    readonly Content: ComponentType<ContextMenuContentProps>;
}

/**
 * The map's right-click menu as a list: the host's own items, as one block, are its landmark,
 * `host`. Contributions go after it unless they say otherwise.
 */
export const CONTEXT_MENU_LAYOUT = {
    layout: [{ item: "host" }],
    defaultHint: { anchor: "host", side: "after" },
} as const satisfies ListLayout;

/**
 * An entry in the map's right-click menu, listed by {@link CONTEXT_MENU_LAYOUT}. The target is fixed when the menu opens.
 */
export type ContextMenuItemContribution = ContextMenuActionItem | ContextMenuContentItem;
