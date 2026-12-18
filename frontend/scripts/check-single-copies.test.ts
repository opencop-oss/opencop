// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

const CHECK = path.join(import.meta.dirname, "check-single-copies.ts");

function runOn(packages: Record<string, object>) {
    const dir = mkdtempSync(path.join(tmpdir(), "single-copies-"));
    const lockfile = path.join(dir, "package-lock.json");
    writeFileSync(lockfile, JSON.stringify({ lockfileVersion: 3, packages: { "": {}, ...packages } }));
    try {
        return spawnSync("node", [CHECK, "--lockfile", lockfile], { encoding: "utf8" });
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

test("one top-level copy of each provided library passes", () => {
    const result = runOn({ "node_modules/react": { version: "19.2.7" }, "node_modules/i18next": {} });
    assert.equal(result.status, 0, result.stderr);
});

test("a nested copy under a workspace, a plugin or a dependency fails, naming each", () => {
    const result = runOn({
        "node_modules/react": { version: "19.2.7" },
        "packages/ui/node_modules/react": { version: "18.0.0" },
        "plugins/acme/node_modules/@chakra-ui/react": { version: "3.0.0" },
        "node_modules/some-lib/node_modules/react-i18next": { version: "15.0.0" },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /packages\/ui\/node_modules\/react \(18\.0\.0\)/);
    assert.match(result.stderr, /plugins\/acme\/node_modules\/@chakra-ui\/react \(3\.0\.0\)/);
    assert.match(result.stderr, /node_modules\/some-lib\/node_modules\/react-i18next \(15\.0\.0\)/);
});

test("a development-only nested copy is ignored", () => {
    const result = runOn({
        "node_modules/i18next-cli/node_modules/i18next": { version: "24.0.0", dev: true },
    });
    assert.equal(result.status, 0, result.stderr);
});
