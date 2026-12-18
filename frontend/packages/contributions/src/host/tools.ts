// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { sortBy } from "lodash";
import {
    ELEMENT_STORE_ID,
    producedElementType,
    type ProductTarget,
    type ToolDescriptor,
} from "@opencop/tools";
import { containTool, type Containment, type ContributionOwner } from "../containment/index.ts";
import {
    RESERVED_STORE_IDS,
    resolveReference,
    scopedId,
    validateTool,
} from "../validation/index.ts";
import { storedElementType } from "./element-types.ts";
import { ownerOrder, type OwnerPrecedence } from "./layout.ts";
import { createSurfaceRegistry, type SurfaceDescriptor, type SurfaceEntry } from "./surface.ts";

export interface ToolRegistry {
    /**
     * Add a tool, owned by `owner`; returns a disposer that removes exactly this entry.
     * Refuses a malformed tool, an invalid product and an id its owner already holds. `owner`
     * is recorded from the context that registered it, never read off the tool.
     */
    register(owner: ContributionOwner, tool: ToolDescriptor): () => void;
    /** Every tool, in registration order. A fresh array on each change. */
    readonly getAll: () => readonly ToolDescriptor[];
    /** The tool registered under the stored `id`. */
    get(id: string): ToolDescriptor | undefined;
    /** Who registered the tool {@link get} resolves `id` to. */
    ownerOf(id: string): ContributionOwner | undefined;
    /** Hear a tool before it leaves, to end the session using it. Returns the unsubscribe. */
    onBeforeRemove(listener: (entry: SurfaceEntry<"tool", ToolDescriptor>) => void): () => void;
    /**
     * The tool that edits an element of the stored `type`: of the tools that produce the type,
     * the one its owner registered, else the first by owner precedence, then by id. Never
     * registration order. `undefined` when no tool produces it.
     */
    toolForElementType(type: string): ToolDescriptor | undefined;
    readonly subscribe: (listener: () => void) => () => void;
}

/**
 * A tool as the host stores it: its id owner-scoped, and the store it produces into and the
 * element type it produces resolved.
 */
function scopedTool(owner: ContributionOwner, tool: ToolDescriptor): ToolDescriptor {
    const { produces } = tool;
    // Validation refused an element-store product without a type, so a type means that store.
    const type = producedElementType(produces);
    const target: ProductTarget =
        type !== undefined
            ? { store: ELEMENT_STORE_ID, type: storedElementType(owner.ownerId, type) }
            : { store: resolveReference(owner.ownerId, produces.store, RESERVED_STORE_IDS) };
    return { ...tool, id: scopedId(owner.ownerId, tool.id), produces: target };
}

/** The tool kind: shared rules, owner-scoped ids, its product's store resolved, its code contained. */
export function toolSurface({
    containment,
}: {
    readonly containment: Containment;
}): SurfaceDescriptor<ToolDescriptor, ToolDescriptor, "tool"> {
    return {
        kind: "tool",
        entryKey: "tool",
        collision: "refuse",
        validate: (tool, owner) => validateTool(tool, owner.ownerId),
        scope: scopedTool,
        identity: (tool) => tool.id,
        contain: (owner, tool) => containTool(containment, owner, tool),
        origin: (tool) => tool.id,
    };
}

/**
 * The registry of tools, native and plugin alike — the same kind of entry. One tool per
 * stored id. Its launchers (toolbar items, menu items, panels) and its product type's editing
 * concerns are separate registrations. Its editor, hints and edit model are contained once, at
 * registration. One instance per host.
 */
export function createToolRegistry({
    containment,
    typeOwner = () => undefined,
    ownerPrecedence = () => [],
}: {
    /** The containment the tool's origins re-arm in. */
    readonly containment: Containment;
    /** Who registered an element type, if anyone: the element-type registry's `ownerOf`. */
    readonly typeOwner?: (type: string) => string | undefined;
    /** The order of owners among the tools that produce one type; omitted, owners by id. */
    readonly ownerPrecedence?: OwnerPrecedence;
}): ToolRegistry {
    const surface = createSurfaceRegistry(toolSurface({ containment }), { containment });
    let derived: { from: readonly unknown[]; tools: readonly ToolDescriptor[] } | undefined;
    const getAll = () => {
        const entries = surface.getEntries();
        if (derived?.from !== entries)
            derived = { from: entries, tools: entries.map(({ tool }) => tool) };
        return derived.tools;
    };
    const entryOf = (id: string) => surface.holderOf(id);
    return {
        register: surface.register,
        getAll,
        get: (id) => entryOf(id)?.tool,
        ownerOf: (id) => {
            const entry = entryOf(id);
            return entry && { ownerId: entry.ownerId, ownerKind: entry.ownerKind };
        },
        onBeforeRemove: surface.onBeforeRemove,
        subscribe: surface.subscribe,
        toolForElementType(type) {
            const holder = typeOwner(type);
            const [first] = sortBy(
                surface
                    .getEntries()
                    .filter(({ tool }) => producedElementType(tool.produces) === type),
                [
                    ({ ownerId }) => (ownerId === holder ? 0 : 1),
                    ...ownerOrder(ownerPrecedence),
                    ({ tool }) => tool.id,
                ],
            );
            return first?.tool;
        },
    };
}
