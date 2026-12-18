// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { PluginModule } from "@opencop/contributions/plugin";
import { describe, expect, it } from "vitest";
import rootPackage from "../../../../../package.json";

/** The folder name in a `…/plugins/<folder>/…` glob key; a key without one fails the test. */
const folderOf = (path: string) => {
    const folder = /\/plugins\/([^/]+)\//.exec(path)?.[1];
    if (folder === undefined) throw new Error(`no plugins/<folder> in glob key ${path}`);
    return folder;
};

interface PluginPackage {
    readonly version: string;
    readonly opencop?: { readonly plugin?: Readonly<Record<string, unknown>> };
}

/**
 * Every plugin folder's `package.json`, keyed by folder name. This test and its entry-module
 * glob below read every plugin folder by path on purpose: they check what the plugin index is
 * built from against the plugins themselves. `eslint.config.js` leaves this file out of
 * `opencop/no-plugin-source-reach`; any other file that reaches a plugin folder on purpose says so
 * with a disable comment on that line.
 */
const PLUGIN_PACKAGES = new Map(
    Object.entries(
        import.meta.glob<PluginPackage>("../../../../../plugins/*/package.json", {
            eager: true,
            import: "default",
        }),
    ).map(([path, manifest]) => [folderOf(path), manifest]),
);

/** Every plugin folder's entry module (its `exports` "."), keyed by folder name. */
const PLUGIN_MODULES = new Map(
    Object.entries(
        import.meta.glob<PluginModule>("../../../../../plugins/*/src/index.ts", {
            eager: true,
            import: "default",
        }),
    ).map(([path, plugin]) => [folderOf(path), plugin]),
);

/**
 * The plugin index is built from each plugin folder's `package.json` (`opencop.plugin`), before
 * any plugin code runs; the loader then checks the module against it. These hold the two to each
 * other, and bundled plugins to the product version (lockstep: each manifest reads its package's
 * version, and `scripts/check-versions.mjs` holds every package to the root's).
 */
describe("every plugin folder", () => {
    it("has a package.json and an entry module", () => {
        expect(PLUGIN_MODULES.size).toBeGreaterThan(0);
        expect([...PLUGIN_MODULES.keys()].sort()).toEqual([...PLUGIN_PACKAGES.keys()].sort());
    });

    it("declares a distinct plugin id", () => {
        const ids = [...PLUGIN_PACKAGES.values()].map((manifest) => manifest.opencop?.plugin?.id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    it.each([...PLUGIN_MODULES])(
        "plugins/%s declares its manifest's id and reports the product version",
        (folder, plugin) => {
            const manifest = PLUGIN_PACKAGES.get(folder);
            expect(manifest?.opencop?.plugin?.id).toBe(plugin.manifest.id);
            expect(plugin.manifest.version).toBe(manifest?.version);
            expect(plugin.manifest.version).toBe(rootPackage.version);
        },
    );

    // A plugin's package.json names only its id: no flag or other loading setting lives there.
    it.each([...PLUGIN_PACKAGES])("plugins/%s declares nothing but its id", (_folder, manifest) => {
        expect(Object.keys(manifest.opencop?.plugin ?? {})).toEqual(["id"]);
    });
});
