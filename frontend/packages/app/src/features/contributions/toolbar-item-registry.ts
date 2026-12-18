// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useMemo, useSyncExternalStore } from "react";
import type { ResolvedEntry, ToolbarItemEntry } from "@opencop/contributions/host";
import { useAppHost } from "./HostContext";

/** One place in the toolbar: a host item (by id, the Interact button) or an owner's item. */
export type ToolbarSlot = Exclude<ResolvedEntry<ToolbarItemEntry>, { readonly separator: true }>;

/** A run of the toolbar between two separators, in order. */
export type ToolbarCluster = readonly ToolbarSlot[];

/**
 * The host's toolbar laid out by `TOOLBAR_LAYOUT`, split at its separators into clusters, each
 * in order: the host's Interact button wherever the layout puts it, and each live item (one
 * whose tool is registered). Re-renders when an item or a tool is added or removed.
 */
export function useToolbarClusters(): readonly ToolbarCluster[] {
    const { toolbarItems, tools } = useAppHost().registries;
    const entries = useSyncExternalStore(toolbarItems.subscribe, toolbarItems.getEntries);
    const registeredTools = useSyncExternalStore(tools.subscribe, tools.getAll);
    return useMemo(() => {
        const toolIds = new Set(registeredTools.map((tool) => tool.id));
        const clusters: ToolbarSlot[][] = [[]];
        for (const entry of toolbarItems.resolve(entries, (id) => toolIds.has(id))) {
            if ("separator" in entry) clusters.push([]);
            else clusters.at(-1)!.push(entry);
        }
        return clusters;
    }, [toolbarItems, entries, registeredTools]);
}

/** A slot's React key: the host item's id or the item's stored id. */
export function slotKey(slot: ToolbarSlot): string {
    return "host" in slot ? `host:${slot.host}` : slot.item.item.id;
}
