// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { PluginInstallContext } from "./context.ts";
import type { PluginManifest } from "./manifest.ts";

/** The default export shape a plugin module produces via {@link definePlugin}. */
export interface PluginModule {
    manifest: PluginManifest;
    /**
     * Register everything this plugin contributes, and make the state its registrations use.
     * Called once per load with a {@link PluginInstallContext}: the register methods.
     *
     * Registrations are recorded and validated as a set: if this throws or contributes
     * something malformed, nothing is registered. A register call made after this returns
     * is refused. May return a disposer that releases what this call made; the host
     * removes the registrations themselves.
     *
     * The disposer runs on unload, after the host has removed this version's
     * registrations; and when the host refuses this version after `install` returned. On
     * a reload the new version's `install` runs, and its contributions commit, before the
     * old version's disposer runs, so release only what this call made, never state under
     * a fixed global name the next version may have set up again.
     */
    install(ctx: PluginInstallContext): void | (() => void);
    /**
     * Called on unload, after the disposer `install` returned, to release resources the
     * plugin itself allocated.
     *
     * @deprecated Return a disposer from {@link install} instead. This hook takes no
     * version: on a reload it runs after the new version's `install`, so it can only
     * release state the new version may already hold.
     */
    uninstall?(): void;
}

/**
 * Identity envelope authors wrap their plugin in. Checks the shape at the
 * definition site and returns a stable, recognizable default-export object the
 * host manager validates and drives.
 */
export function definePlugin(plugin: PluginModule): PluginModule {
    return plugin;
}
