// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useSyncExternalStore } from "react";
import type { PluginRecord } from "@opencop/contributions/host";
import type { PluginIndexState } from "./plugin-loader";
import { Registry } from "@opencop/contributions/host";

/**
 * Module-level registries the host reads and the plugin loader and {@link PluginManager}
 * write. Empty in a vanilla build, so host feature code reading them is indistinguishable
 * from there being no plugin system.
 */

/**
 * Reactive mirror of the manager's plugin records (admin view). Separate from the
 * manager instance so the admin surface stays reactive regardless of when/where
 * the manager is created — the manager `replace()`s it on every load/unload.
 */
export const pluginRecordRegistry = new Registry<PluginRecord>();

/** Reactive read of loaded plugin records + status for the admin view. */
export function usePluginRecords(): readonly PluginRecord[] {
    return useSyncExternalStore(
        pluginRecordRegistry.subscribe,
        pluginRecordRegistry.getAll,
        pluginRecordRegistry.getAll,
    );
}

/**
 * Reactive mirror of the plugin index fetch's outcome, written by {@link runPluginLoader}. A
 * single-element registry rather than a second primitive: the loader has exactly one current
 * state, and reusing `Registry` keeps the admin view on one subscription mechanism.
 *
 * Separate from {@link pluginRecordRegistry} because "no plugins loaded" and "we could not
 * find out which plugins to load" are different facts and the record list cannot express the
 * second — it is empty either way.
 */
export const pluginIndexStateRegistry = new Registry<PluginIndexState>();

const PENDING: PluginIndexState = { status: "pending" };

/** Reactive read of the last plugin index outcome for the admin view. */
export function usePluginIndexState(): PluginIndexState {
    const states = useSyncExternalStore(
        pluginIndexStateRegistry.subscribe,
        pluginIndexStateRegistry.getAll,
        pluginIndexStateRegistry.getAll,
    );
    return states[0] ?? PENDING;
}

/**
 * A plugin that did not load, and why: refused by the plugin index's producer (built for
 * another release, unreadable files, a clashing id), or by the loader (its entry would not
 * import, or is not the plugin it names). The plugin manager never saw it, so it has no record.
 */
export interface RefusedPlugin {
    readonly id: string;
    readonly version?: string;
    readonly reason: string;
}

/** The plugins the last {@link runPluginLoader} run refused, for the admin view. */
export const refusedPluginRegistry = new Registry<RefusedPlugin>();

/** Reactive read of the refused plugins. */
export function useRefusedPlugins(): readonly RefusedPlugin[] {
    return useSyncExternalStore(
        refusedPluginRegistry.subscribe,
        refusedPluginRegistry.getAll,
        refusedPluginRegistry.getAll,
    );
}

/**
 * The loadable plugins' ids in the plugin index's order: the deployment's plugin order (an
 * optional plugin-order file the index's producer resolved), then the rest by id. It is the
 * order the plugins load in.
 */
export const pluginOrderRegistry = new Registry<string>();

/** The current plugin order; empty until the plugin index has loaded. */
export function getPluginOrder(): readonly string[] {
    return pluginOrderRegistry.getAll();
}
