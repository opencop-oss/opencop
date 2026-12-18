// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Fails when the lockfile installs a second copy of a library the host provides to plugins.
//
//   node scripts/check-single-copies.ts [--lockfile <path>]
//
// The host provides React, Chakra, Emotion, React Query, i18next, react-i18next, mil-sym-ts and
// js-logger to plugins as one instance each (scripts/plugin-build/provided-modules.ts). A
// workspace that declares its own version of one, or a dependency that pins another, gets a
// nested copy (`packages/<pkg>/node_modules/react`, `node_modules/<dep>/node_modules/react`),
// and code that resolves it runs against a second instance. Development-only entries are
// ignored: build and test tools may carry their own copies.
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { packageOf, PROVIDED } from "./plugin-build/provided-modules.ts";

const root = path.resolve(import.meta.dirname, "..");
const { values } = parseArgs({
    options: { lockfile: { type: "string", default: path.join(root, "package-lock.json") } },
});

const shared = [...new Set(PROVIDED.filter((spec) => !spec.startsWith("@opencop/")).map(packageOf))];
const { packages } = JSON.parse(readFileSync(values.lockfile, "utf8")) as {
    packages: Record<string, { dev?: boolean; version?: string }>;
};

const copies: string[] = [];
for (const [key, entry] of Object.entries(packages)) {
    if (entry.dev) continue;
    for (const name of shared) {
        const nested = key.endsWith(`/node_modules/${name}`) && key !== `node_modules/${name}`;
        if (nested) copies.push(`${key} (${entry.version ?? "?"})`);
    }
}

if (copies.length > 0) {
    console.error("A second copy of a library the host provides to plugins would be installed:");
    for (const copy of copies) console.error(`  ${copy}`);
    console.error(
        "Use the root package.json's version: remove the nested declaration, or add an `overrides` entry.",
    );
    process.exit(1);
}
console.log(`single copies: OK (${shared.length} provided libraries checked)`);
