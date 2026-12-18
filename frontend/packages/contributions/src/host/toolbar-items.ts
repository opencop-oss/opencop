// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { TOOLBAR_LAYOUT, type ToolbarItemContribution } from "../toolbar-item.ts";
import type { ContributionOwner } from "../containment/index.ts";
import {
    resolveReference,
    scopedId,
    validateToolbarItem,
    type ValidationEnvironment,
} from "../validation/index.ts";
import { sortBy } from "lodash";
import { ownerOrder, resolveLayout, type OwnerPrecedence, type ResolvedEntry } from "./layout.ts";
import { createSurfaceRegistry, type SurfaceDescriptor } from "./surface.ts";
import type { Containment } from "../containment/index.ts";

/** A registration: the item, its id owner-scoped and its tool resolved, with its owner. */
export interface ToolbarItemEntry extends ContributionOwner {
    readonly item: ToolbarItemContribution;
}

export interface ToolbarItemRegistry {
    /**
     * Register a toolbar item, owned by `owner`. Refuses a malformed item and an id its owner
     * already holds. Its tool need not be registered: an item is live only while it is.
     */
    register(owner: ContributionOwner, item: ToolbarItemContribution): () => void;
    /**
     * The toolbar laid out by `TOOLBAR_LAYOUT`: the host's items (its Interact button), the
     * live items and the separators. An item whose tool is not registered has no place.
     * `all` and `toolExists` default to what the registry and the host hold now; a reader
     * passes the snapshots it rendered from.
     */
    resolve(
        all?: readonly ToolbarItemEntry[],
        toolExists?: (toolId: string) => boolean,
    ): readonly ResolvedEntry<ToolbarItemEntry>[];
    /**
     * The tool a single-letter shortcut starts: of the live items that declare it, the first
     * by owner precedence, then by stored id. Never registration order.
     */
    toolForShortcut(key: string): string | undefined;
    /** Every registration, a fresh array on each change. */
    readonly getEntries: () => readonly ToolbarItemEntry[];
    readonly subscribe: (listener: () => void) => () => void;
}

/**
 * The toolbar-item kind: shared rules, owner-scoped ids. A shortcut two items declare is not
 * refused: the first live item by owner precedence takes it.
 */
export function toolbarItemSurface({
    environment,
}: {
    readonly environment: ValidationEnvironment;
}): SurfaceDescriptor<ToolbarItemContribution, ToolbarItemContribution, "item"> {
    return {
        kind: "toolbar-item",
        entryKey: "item",
        collision: "refuse",
        validate: (item) => validateToolbarItem(item, environment),
        scope: (owner, item) => ({
            ...item,
            id: scopedId(owner.ownerId, item.id),
            toolId: resolveReference(owner.ownerId, item.toolId),
            ...(item.shortcut && { shortcut: item.shortcut.toLowerCase() }),
        }),
        identity: (item) => item.id,
        // A reference within the owner's own set is checked over the set, when its install
        // ends; another owner's tool is checked when the button is used.
        contain: (_owner, item) => item,
        origin: (item) => `toolbar-item/${item.id}`,
    };
}

/**
 * The registry of toolbar items: the buttons that start tools. A tool and its button are
 * separate contributions, so a tool may have none (one a panel starts) and an owner may give
 * another owner's tool a button. An item is live while its tool is registered, whoever
 * registered either first: only a live item has a button and its shortcut. One instance per
 * host.
 */
export function createToolbarItemRegistry({
    containment,
    environment,
    toolExists,
    ownerPrecedence = () => [],
}: {
    /** The containment the item's icon renders under, and its origin re-arms in. */
    readonly containment: Containment;
    /** What the rules ask the host: whether an item's label key resolves. */
    readonly environment: ValidationEnvironment;
    /** Whether a tool is registered under a stored id: whether an item naming it is live. */
    readonly toolExists: (toolId: string) => boolean;
    /** The order of owners at one landmark; omitted, owners by id. */
    readonly ownerPrecedence?: OwnerPrecedence;
}): ToolbarItemRegistry {
    const surface = createSurfaceRegistry(toolbarItemSurface({ environment }), {
        containment,
    });
    return {
        register: surface.register,
        resolve: (all = surface.getEntries(), exists = toolExists) =>
            resolveLayout(
                TOOLBAR_LAYOUT,
                all
                    .filter((entry) => exists(entry.item.toolId))
                    .map((entry) => ({
                        id: entry.item.id,
                        ownerId: entry.ownerId,
                        placement: entry.item.placement,
                        value: entry,
                    })),
                ownerPrecedence,
            ),
        toolForShortcut(key) {
            const lower = key.toLowerCase();
            const [first] = sortBy(
                surface
                    .getEntries()
                    .filter(
                        (entry) => entry.item.shortcut === lower && toolExists(entry.item.toolId),
                    ),
                [...ownerOrder(ownerPrecedence), (entry) => entry.item.id],
            );
            return first?.item.toolId;
        },
        getEntries: surface.getEntries,
        subscribe: surface.subscribe,
    };
}
