// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Import a plugin's entry module by the URL the plugin index gives it. The browser resolves
 * the module's imports of provided modules through the host's import map; in Vite dev, plugins
 * in this tree go through Vite's module graph.
 *
 * Its own module so tests can stand in for the browser's module loader, as they stand in for
 * `fetch`: an index entry's URL is always under `/plugins/`, which a test serves from fixtures.
 */
export function importPluginEntry(entryUrl: string): Promise<unknown> {
    return import(/* @vite-ignore */ entryUrl);
}
