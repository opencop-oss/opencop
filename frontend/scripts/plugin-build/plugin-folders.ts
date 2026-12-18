// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// The plugins this tree has: every `plugins/<dir>` folder with a `package.json`. Nothing lists
// them; a tree without a folder (the public tree without a private plugin) simply lacks it.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { declaredIdOf, entryOf, isPluginId, leavesFolder } from "@opencop/plugin-sdk/vite";
import { VERSION } from "../app-version.mjs";
import type { PluginPackageJson } from "./plugin-index.ts";

const root = path.resolve(import.meta.dirname, "../..");

/** One plugin folder, as the build and the dev server read it. */
export interface PluginFolder {
    readonly dir: string;
    readonly name: string;
    readonly version: string;
    readonly id: string;
    /** Its entry file, `exports["."]`, from the folder. */
    readonly entry: string;
}

/**
 * The version this build's host, packages and plugins carry: a nonempty `APP_VERSION`, else the
 * root `package.json` version. Throws on an `APP_VERSION` that is not `X.Y.Z` or
 * `X.Y.Z-<prerelease>` (`scripts/app-version.mjs`), so a bad release version fails the build
 * instead of being packed.
 */
export function hostVersion(): string {
    const supplied = process.env.APP_VERSION;
    if (supplied) {
        if (!VERSION.test(supplied))
            throw new Error(`APP_VERSION "${supplied}" is not X.Y.Z or X.Y.Z-<prerelease>`);
        return supplied;
    }
    return (JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { version: string })
        .version;
}

/**
 * Each plugin folder, sorted by id. Throws on a folder without a valid id (the plugin index's
 * rule) or an entry file inside the folder, and on two folders with one id, so a broken plugin
 * fails the build rather than the browser.
 */
export function pluginFolders(): PluginFolder[] {
    const base = path.join(root, "plugins");
    if (!existsSync(base)) return [];
    const folders = readdirSync(base, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && existsSync(path.join(base, entry.name, "package.json")))
        .map(({ name: dir }): PluginFolder => {
            const pkg = JSON.parse(
                readFileSync(path.join(base, dir, "package.json"), "utf8"),
            ) as PluginPackageJson;
            const id = declaredIdOf(pkg);
            const entry = entryOf(pkg);
            if (!isPluginId(id) || !entry || leavesFolder(entry))
                throw new Error(
                    `plugins/${dir}/package.json needs a valid opencop.plugin.id (<namespace>.<name>) and an exports["."] file inside its folder`,
                );
            return {
                dir,
                name: typeof pkg.name === "string" ? pkg.name : dir,
                version: typeof pkg.version === "string" ? pkg.version : "",
                id,
                entry,
            };
        })
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const ids = folders.map(({ id }) => id);
    const duplicate = ids.find((id, at) => ids.indexOf(id) !== at);
    if (duplicate) throw new Error(`two plugin folders have the id ${duplicate}`);
    return folders;
}
