// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useEffect } from "react";
import { reconcilePlugins, unloadAllPlugins } from "./plugin-runtime";
import { useAppHost } from "~/features/contributions/HostContext";

/**
 * Entry point for the runtime plugin system. Loads every plugin the plugin index
 * lists into the app host on mount and unloads them all on unmount. Renders
 * nothing. The manager itself lives in `plugin-runtime.ts`.
 *
 * No runtime-feature flag gates a whole plugin, so the load does not wait for app
 * metadata.
 *
 * A fetch failure is not handled here: the loader retries transient failures
 * itself and publishes the outcome for `/admin/plugins`, which says what to do.
 * Nothing throws out of this effect.
 */
export function PluginLoader(): null {
    const host = useAppHost();

    useEffect(() => {
        // The load is an unawaited async fetch. If this unmounts before it resolves,
        // drop the stale result and unload what is already running.
        let cancelled = false;
        void reconcilePlugins(host, () => cancelled);
        return () => {
            cancelled = true;
            unloadAllPlugins();
        };
    }, [host]);

    return null;
}
