// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Tests for scripts/check-npm-lock-policy.js: the workspace-folder skip, our own scope, and the
// arguments.
// Run: node --test scripts/check-npm-lock-policy.test.mjs
//
// The fixtures hold no package the gate would fetch metadata for, so these run offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
    isInstalledOwnScope,
    isLocalOwnTarball,
    isWorkspaceFolder,
    lockfilePathFrom,
} from "./check-npm-lock-policy.js";

const CHECK = fileURLToPath(new URL("./check-npm-lock-policy.js", import.meta.url));

/**
 * Runs the gate on a throwaway lockfile holding `packages`, with `workspaces` at its root, and
 * `flags` before `--lockfile`.
 */
function runOn(packages, workspaces = ["packages/*", "plugins/*"], flags = []) {
    const dir = mkdtempSync(join(tmpdir(), "lock-policy-"));
    const lockfile = join(dir, "package-lock.json");
    writeFileSync(
        lockfile,
        JSON.stringify({
            name: "fixture",
            lockfileVersion: 3,
            packages: { "": { name: "fixture", workspaces }, ...packages },
        }),
    );
    try {
        return spawnSync("node", [CHECK, ...flags, "--lockfile", lockfile], { encoding: "utf8" });
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

const WORKSPACE_RECORDS = {
    "packages/ui": { name: "@opencop/ui", version: "0.0.0", license: "Apache-2.0" },
    "plugins/textbox": { name: "@opencop/textbox-plugin", version: "0.0.0", license: "Apache-2.0" },
    "node_modules/@opencop/ui": { resolved: "packages/ui", link: true },
    "node_modules/@opencop/textbox-plugin": { resolved: "plugins/textbox", link: true },
};

test("npm's records of workspace folders pass the gate", () => {
    const result = runOn(WORKSPACE_RECORDS);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /NPM lockfile policy check passed\./);
});

test("a folder no workspaces glob matches is still gated", () => {
    const result = runOn({ "vendor/ui": { name: "ui", version: "1.0.0" } });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /vendor\/ui: missing resolved URL\./);
});

test("a workspace's own installed dependency is still gated", () => {
    const result = runOn({
        ...WORKSPACE_RECORDS,
        "packages/ui/node_modules/left-pad": { version: "1.3.0" },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /packages\/ui\/node_modules\/left-pad: missing resolved URL\./);
});

test("a record at a workspace path that names a download is still gated", () => {
    const result = runOn({
        ...WORKSPACE_RECORDS,
        "packages/axios": {
            name: "axios",
            version: "1.14.1",
            // Off the registry, so the gate reports it before fetching any metadata.
            resolved: "https://downloads.example.com/axios-1.14.1.tgz",
            integrity: "sha512-AAAA",
        },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /packages\/axios: known malicious package\/version axios@1\.14\.1/);
    assert.match(
        result.stderr,
        /packages\/axios: resolved URL is not an allowed npm registry tarball/,
    );
});

test("an @opencop/* package that is not a link to a workspace folder is refused", () => {
    const result = runOn({
        ...WORKSPACE_RECORDS,
        "node_modules/@opencop/api": {
            version: "9.9.9",
            resolved: "https://registry.npmjs.org/@opencop/api/-/api-9.9.9.tgz",
            integrity: "sha512-AAAA",
        },
        "packages/ui/node_modules/@opencop/elements": { resolved: "vendor/elements", link: true },
    });
    assert.equal(result.status, 1);
    assert.match(
        result.stderr,
        /node_modules\/@opencop\/api: @opencop\/\* is this repository's scope/,
    );
    assert.match(
        result.stderr,
        /packages\/ui\/node_modules\/@opencop\/elements: @opencop\/\* is this repository's scope/,
    );
});

const LOCAL_TARBALL = {
    "node_modules/@opencop/ui": {
        version: "0.7.0",
        resolved: "file:../tarballs/opencop-ui-0.7.0.tgz",
        integrity: "sha512-AAAA",
    },
};

test("with --allow-local-opencop-tarballs, an @opencop/* release tarball on disk passes; by name from a registry does not", () => {
    const result = runOn(
        {
            ...LOCAL_TARBALL,
            "node_modules/@opencop/api": {
                version: "0.7.0",
                resolved: "https://registry.npmjs.org/@opencop/api/-/api-0.7.0.tgz",
                integrity: "sha512-AAAA",
            },
        },
        undefined,
        ["--allow-local-opencop-tarballs"],
    );
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stderr, /node_modules\/@opencop\/ui:/);
    assert.match(result.stderr, /node_modules\/@opencop\/api: @opencop\/\* is this repository's scope/);
});

test("without --allow-local-opencop-tarballs, an @opencop/* tarball on disk is refused", () => {
    const result = runOn(LOCAL_TARBALL);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /node_modules\/@opencop\/ui: @opencop\/\* is this repository's scope/);
});

test("with --allow-local-opencop-tarballs, a lockfile of our tarballs alone passes", () => {
    const result = runOn(LOCAL_TARBALL, undefined, ["--allow-local-opencop-tarballs"]);
    assert.equal(result.status, 0, result.stderr);
});

test("isInstalledOwnScope and isLocalOwnTarball read the last node_modules segment", () => {
    assert.equal(isInstalledOwnScope("node_modules/@opencop/ui"), true);
    assert.equal(isInstalledOwnScope("node_modules/x/node_modules/@opencop/ui"), true);
    assert.equal(isInstalledOwnScope("node_modules/@opencop/ui/node_modules/react"), false);
    assert.equal(isInstalledOwnScope("packages/ui"), false);
    assert.equal(isLocalOwnTarball("node_modules/@opencop/ui", { resolved: "file:t/opencop-ui-1.0.0.tgz" }), true);
    assert.equal(isLocalOwnTarball("node_modules/@opencop/ui", { resolved: "file:../ui" }), false);
    assert.equal(isLocalOwnTarball("node_modules/left-pad", { resolved: "file:t/left-pad-1.0.0.tgz" }), false);
});

test("a link to a folder no workspaces glob matches is refused, whatever its name", () => {
    const result = runOn({
        ...WORKSPACE_RECORDS,
        "node_modules/left-pad": { resolved: "vendor/left-pad", link: true },
        "node_modules/right-pad": { resolved: "../right-pad", link: true },
    });
    assert.equal(result.status, 1);
    assert.match(
        result.stderr,
        /node_modules\/left-pad: a link must point at a workspace folder, not vendor\/left-pad\./,
    );
    assert.match(result.stderr, /node_modules\/right-pad: a link must point at a workspace folder/);
});

test("--lockfile reads the given file, not this repository's", () => {
    const result = runOn({ "packages/ui": { name: "@opencop/ui", version: "0.0.0" } }, []);
    assert.equal(result.status, 1, "with no workspaces declared, the folder record is gated");
    assert.match(result.stderr, /packages\/ui: missing resolved URL\./);
});

test("isWorkspaceFolder matches whole paths, one segment per *", () => {
    const globs = ["packages/*", "plugins/*"];
    assert.equal(isWorkspaceFolder("packages/ui", globs), true);
    assert.equal(isWorkspaceFolder("plugins/textbox", globs), true);
    assert.equal(isWorkspaceFolder("packages/ui/extra", globs), false);
    assert.equal(isWorkspaceFolder("packagesx/ui", globs), false);
    assert.equal(isWorkspaceFolder("node_modules/@opencop/ui", globs), false);
    assert.equal(isWorkspaceFolder("packages/ui/node_modules/x", ["packages/**"]), false);
    assert.equal(isWorkspaceFolder("packages/a/b", ["packages/**"]), true);
});

test("lockfilePathFrom takes either argument form and defaults to the repository's lockfile", () => {
    assert.equal(lockfilePathFrom(["--lockfile", "x/lock.json"]), resolve("x/lock.json"));
    assert.equal(lockfilePathFrom(["--lockfile=y/lock.json"]), resolve("y/lock.json"));
    assert.equal(
        lockfilePathFrom([]),
        fileURLToPath(new URL("../package-lock.json", import.meta.url)),
    );
    assert.throws(() => lockfilePathFrom(["--lockfile"]), /--lockfile needs a path/);
});
