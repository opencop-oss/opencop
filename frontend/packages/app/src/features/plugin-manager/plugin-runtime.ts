// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { PluginManager, type Host } from "@opencop/contributions/host";
import { runPluginLoader, type PluginIndexState } from "./plugin-loader";
import { createPluginRegistrar } from "./plugin-registrar";

/**
 * The one {@link PluginManager} instance, and the two operations over it.
 *
 * Module-scoped, not component-scoped: it survives StrictMode's double-invoke and
 * any remount, so the app host's registries it writes keep a single owner. It
 * lives in its own module rather than inside `PluginLoader` so that a component
 * file does not also export functions, which would lose it Fast Refresh.
 *
 * Nothing here exposes the manager itself: the admin view reads the reactive
 * record and plugin-index-state registries, never the instance.
 */
let manager: PluginManager | null = null;
/** The host {@link manager} loads into: the one the loader was handed. */
let managerHost: Host | null = null;

/** Counts reconcile runs, so a run that a newer one overtook drops its result. */
let generation = 0;

/**
 * Reconcile the loaded plugin set against the plugin index, creating the
 * manager on first call, or again for another host. Never throws:
 * `runPluginLoader` reports a failed fetch as state rather than a rejection.
 *
 * Only the newest run applies its result. Runs overlap (a remount while the first
 * load is still in flight), and one that finishes last would otherwise publish a
 * state older than the newest run's. An overtaken run publishes nothing and
 * resolves `{ status: "pending" }`; the newest run's state is the one published.
 */
export async function reconcilePlugins(
    host: Host,
    isCancelled?: () => boolean,
): Promise<PluginIndexState> {
    if (!manager || managerHost !== host) {
        unloadAllPlugins();
        manager?.dispose();
        manager = new PluginManager(createPluginRegistrar(host));
        managerHost = host;
    }
    const run = ++generation;
    return runPluginLoader(manager, () => run !== generation || (isCancelled?.() ?? false));
}

/**
 * Unload every loaded plugin: the loader's own teardown. Also
 * overtakes any run still in flight, so a run that finishes after teardown loads
 * nothing.
 */
export function unloadAllPlugins(): void {
    generation += 1;
    for (const record of manager?.list() ?? []) manager?.unload(record.manifest.id);
}

// The registries outlive this module, so when HMR disposes it its manager's plugins go too,
// and the manager stops mirroring records over the next module's.
if (import.meta.hot)
    import.meta.hot.dispose(() => {
        unloadAllPlugins();
        manager?.dispose();
    });
