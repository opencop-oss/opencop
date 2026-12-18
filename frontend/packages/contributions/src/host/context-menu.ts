// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { CONTEXT_MENU_LAYOUT, type ContextMenuItemContribution } from "../context-menu.ts";
import { resolveLayout, type OwnerPrecedence, type ResolvedEntry } from "./layout.ts";
import {
    containContextMenuItem,
    type Containment,
    type ContributionOwner,
} from "../containment/index.ts";
import { resolveReference, scopedId, validateContextMenuItem } from "../validation/index.ts";
import { storedElementType } from "./element-types.ts";
import { createSurfaceRegistry, type SurfaceDescriptor } from "./surface.ts";

/** A registration, with its owner and its `Content` contained. */
export interface ContextMenuEntry extends ContributionOwner {
    readonly item: ContextMenuItemContribution;
}

/** What the menu was opened on, as the registry filters items by it. */
export interface ContextMenuOpenedOn {
    /** The type of the element under the click, or `undefined` on ground. */
    readonly type?: string;
    readonly historical: boolean;
}

export interface ContextMenuRegistry {
    /** Contribute an item, owned by `owner`. Refuses a malformed item or a taken id. */
    register(owner: ContributionOwner, item: ContextMenuItemContribution): () => void;
    /**
     * The menu for what it was opened on: the host's own items, as the one entry `host`, and
     * the contributed items that apply, laid out by `CONTEXT_MENU_LAYOUT`.
     */
    resolve(
        at: ContextMenuOpenedOn,
        all?: readonly ContextMenuEntry[],
    ): readonly ResolvedEntry<ContextMenuItemContribution>[];
    /** Every registration, with its owner. A fresh array on each change. */
    readonly getEntries: () => readonly ContextMenuEntry[];
    readonly subscribe: (listener: () => void) => () => void;
}

function applies(item: ContextMenuItemContribution, at: ContextMenuOpenedOn): boolean {
    if (item.mutates && at.historical) return false;
    if (item.target.kind === "ground") return at.type === undefined;
    return item.target.type === at.type;
}

/**
 * An item as the host stores it: its id owner-scoped, and the element type it is for and the
 * tool it activates resolved.
 */
function scopedItem(
    owner: ContributionOwner,
    item: ContextMenuItemContribution,
): ContextMenuItemContribution {
    const id = scopedId(owner.ownerId, item.id);
    const target =
        item.target.kind === "object"
            ? { ...item.target, type: storedElementType(owner.ownerId, item.target.type) }
            : item.target;
    if ("Content" in item) return { ...item, id, target };
    return {
        ...item,
        id,
        target,
        activate: {
            ...item.activate,
            toolId: resolveReference(owner.ownerId, item.activate.toolId),
        },
    };
}

/** The context-menu kind: shared rules, owner-scoped ids, a `Content` body contained. */
export function contextMenuSurface({
    containment,
}: {
    readonly containment: Containment;
}): SurfaceDescriptor<ContextMenuItemContribution, ContextMenuItemContribution, "item"> {
    return {
        kind: "context-menu",
        entryKey: "item",
        collision: "refuse",
        validate: validateContextMenuItem,
        scope: scopedItem,
        identity: (item) => item.id,
        contain: (owner, item) => containContextMenuItem(containment, owner, item),
        origin: (item) => `context-menu/${item.id}`,
    };
}

/**
 * The registry of the map context menu's contributed items. The contributed items that apply
 * to what the menu was opened on are laid out around its own block (`host`) by
 * `CONTEXT_MENU_LAYOUT` and their `placement`. A `Content` body is contained once, at
 * registration. One instance per host.
 */
export function createContextMenuRegistry({
    containment,
    ownerPrecedence = () => [],
}: {
    readonly containment: Containment;
    /** The order of owners at one landmark; omitted, owners by id. */
    readonly ownerPrecedence?: OwnerPrecedence;
}): ContextMenuRegistry {
    const surface = createSurfaceRegistry(contextMenuSurface({ containment }), { containment });
    return {
        register: surface.register,
        resolve: (at, all = surface.getEntries()) =>
            resolveLayout(
                CONTEXT_MENU_LAYOUT,
                all
                    .filter(({ item }) => applies(item, at))
                    .map(({ ownerId, item }) => ({
                        id: item.id,
                        ownerId,
                        placement: item.placement,
                        value: item,
                    })),
                ownerPrecedence,
            ),
        getEntries: surface.getEntries,
        subscribe: surface.subscribe,
    };
}
