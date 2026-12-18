// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useMemo, useSyncExternalStore } from "react";
import Logger from "js-logger";
import type { Element } from "@opencop/elements";
import type { ContextMenuItemContribution } from "@opencop/contributions";
import { contributionsIn, type ContextMenuOpenedOn } from "@opencop/contributions/host";
import type { Host } from "@opencop/contributions/host";
import { useAppHost } from "./HostContext";
import { ownsElement } from "./element-type-registry";

const logger = Logger.get("plugins");

export type { ContextMenuOpenedOn };

const reportedMissingTools = new Set<string>();

/**
 * Report, once per item, an action item whose tool is not registered. The menu
 * hides the item; a missing tool is a composition mistake, not a run-time state.
 */
export function reportMissingTool(item: ContextMenuItemContribution, toolId: string): void {
    if (!import.meta.env.DEV || reportedMissingTools.has(item.id)) return;
    reportedMissingTools.add(item.id);
    logger.warn(
        `[context-menu]: item "${item.id}" activates tool "${toolId}", which is not registered; hidden.`,
    );
}

/** The contributed items the menu lists before its own items, and after them. */
export interface ContextMenuItems {
    readonly before: readonly ContextMenuItemContribution[];
    readonly after: readonly ContextMenuItemContribution[];
}

const NO_ITEMS: ContextMenuItems = { before: [], after: [] };

/**
 * The contributed items for what the menu opened on (`element`, or bare ground when absent) in
 * this mode: `before` and `after` the host's own block per `CONTEXT_MENU_LAYOUT`; re-resolved
 * when the items change. An element whose type no owner holds (`ownsElement`) gets none: an
 * item for its type may assume the type's class.
 */
export function useContextMenuItems(
    element: Element | undefined,
    historical: boolean,
): ContextMenuItems {
    const host = useAppHost();
    const { contextMenu } = host.registries;
    const all = useSyncExternalStore(contextMenu.subscribe, contextMenu.getEntries);
    const type = element?.type;
    const unowned = !!element && !ownsElement(host, element);
    return useMemo(() => {
        if (unowned) return NO_ITEMS;
        const entries = contextMenu.resolve({ type, historical }, all);
        const host = entries.findIndex((entry) => "host" in entry);
        return {
            before: contributionsIn(entries.slice(0, Math.max(host, 0))),
            after: contributionsIn(entries.slice(host + 1)),
        };
    }, [contextMenu, all, type, historical, unowned]);
}

/** Every registration, by identity, for tests that check what a disposal removed. */
export function getContextMenuEntries(host: Host): readonly object[] {
    return host.registries.contextMenu.getEntries();
}

/** How many items are registered, for tests that assert disposal empties the registry. */
export function getContextMenuItemCount(host: Host): number {
    return host.registries.contextMenu.getEntries().length;
}
