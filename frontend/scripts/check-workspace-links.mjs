#!/usr/bin/env node
// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Fails when an installed workspace has no link in node_modules.
// Run after `npm ci`: node scripts/check-workspace-links.mjs [root]
//
// npm skips a workspace folder that has no package.json and drops its link without an error,
// so an install that is missing a workspace's manifest exits 0 and the build fails later, far
// from the cause. This check names the missing link instead.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The workspaces under `root` whose `node_modules/<name>` link is missing or points elsewhere.
 * The expected set comes from `package-lock.json`, the file `npm ci` installs from: every record
 * with no `node_modules/` segment is a workspace folder. The folders on disk are not the source,
 * because a workspace whose manifest is missing is exactly the one this check must still name.
 */
export function missingWorkspaceLinks(root) {
    const { packages = {} } = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));
    const linkNameFor = (folder) =>
        Object.keys(packages)
            .find((path) => packages[path].link === true && packages[path].resolved === folder)
            ?.replace(/^node_modules\//, "");
    return Object.entries(packages)
        .filter(([path]) => path !== "" && !path.split("/").includes("node_modules"))
        .map(([folder, entry]) => ({ folder, name: entry.name ?? linkNameFor(folder) }))
        .filter(({ folder, name }) => {
            const link = name && join(root, "node_modules", name);
            return (
                !link ||
                !existsSync(link) ||
                realpathSync(link) !== realpathSync(join(root, folder))
            );
        });
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const root = resolve(process.argv[2] ?? join(fileURLToPath(import.meta.url), "../.."));
    const missing = missingWorkspaceLinks(root);
    if (missing.length > 0) {
        console.error("Workspace links missing after install:");
        for (const { folder, name } of missing) console.error(`  - ${name} (${folder})`);
        console.error("Copy every workspace package.json into place before `npm ci`.");
        process.exit(1);
    }
    console.log("Every workspace is linked into node_modules.");
}
