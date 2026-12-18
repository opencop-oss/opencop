// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Tests for scripts/check-versions.mjs.
// Run: node --test scripts/check-versions.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { branchProblems, gitTags, lockstepProblems, newestReleaseTag } from "./check-versions.mjs";

const TAGS = ["v0.2.0-2026-06-05", "v0.3.0-2026-07-02", "v0.6.0", "not-a-release", "v0.10.0-rc1"];

/**
 * A throwaway root at `rootVersion` with workspaces at the given versions, and a lockfile that
 * records each one as npm does, at `lockVersions[folder]` when given and otherwise at its own.
 */
function fixture(rootVersion, workspaceVersions, lockVersions = {}) {
    const root = mkdtempSync(join(tmpdir(), "versions-"));
    const write = (path, value) => writeFileSync(join(root, path), JSON.stringify(value));
    write("package.json", { version: rootVersion, workspaces: ["packages/*", "plugins/*"] });
    const packages = { "": { version: lockVersions[""] ?? rootVersion } };
    for (const [folder, version] of Object.entries(workspaceVersions)) {
        const name = `@x/${folder.split("/")[1]}`;
        mkdirSync(join(root, folder), { recursive: true });
        write(`${folder}/package.json`, { name, version });
        packages[folder] = { name, version: lockVersions[folder] ?? version };
        packages[`node_modules/${name}`] = { resolved: folder, link: true };
    }
    packages["node_modules/left-pad"] = { version: "1.3.0" };
    write("package-lock.json", { lockfileVersion: 3, packages });
    return root;
}

test("lockstep passes when every workspace carries the root version", () => {
    const root = fixture("0.7.0-dev", { "packages/ui": "0.7.0-dev", "plugins/textbox": "0.7.0-dev" });
    try {
        assert.deepEqual(lockstepProblems(root), []);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});

test("lockstep names a workspace off the root version", () => {
    const root = fixture("0.7.0-dev", { "packages/ui": "0.7.0-dev", "plugins/textbox": "0.1.0" });
    try {
        assert.deepEqual(lockstepProblems(root), [
            "plugins/textbox/package.json (@x/textbox) is at 0.1.0, not the root's 0.7.0-dev",
            "package-lock.json records plugins/textbox at 0.1.0, not 0.7.0-dev: run npm install",
        ]);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});

test("lockstep names a lockfile record a hand edit left behind", () => {
    const root = fixture(
        "0.7.1-dev",
        { "packages/ui": "0.7.1-dev", "plugins/textbox": "0.7.1-dev" },
        { "": "0.7.0-dev", "plugins/textbox": "0.7.0-dev" },
    );
    try {
        assert.deepEqual(lockstepProblems(root), [
            "package-lock.json records the root at 0.7.0-dev, not 0.7.1-dev: run npm install",
            "package-lock.json records plugins/textbox at 0.7.0-dev, not 0.7.1-dev: run npm install",
        ]);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});

test("lockstep rejects a root version that is not X.Y.Z or X.Y.Z-<prerelease>", () => {
    const root = fixture("0.7", {});
    try {
        assert.equal(lockstepProblems(root).length, 1);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});

test("newestReleaseTag compares numerically and ignores non-release tags", () => {
    assert.equal(newestReleaseTag(TAGS).tag, "v0.6.0");
    assert.equal(newestReleaseTag([...TAGS, "v0.10.0"]).tag, "v0.10.0");
    assert.equal(newestReleaseTag(["v0.6.0", "v0.6.2", "v0.6.1"]).tag, "v0.6.2");
    assert.equal(newestReleaseTag(["nightly"]), null);
});

test("a release branch must carry exactly its version", () => {
    const noTags = () => assert.fail("a release branch reads no tags");
    for (const branch of ["release/0.7.0-2027-01-05", "release/v0.7.0", "release/0.7.0"]) {
        assert.deepEqual(branchProblems("0.7.0", branch, noTags), [], branch);
        assert.equal(branchProblems("0.7.0-dev", branch, noTags).length, 1, branch);
        assert.equal(branchProblems("0.7.1", branch, noTags).length, 1, branch);
    }
});

test("another release/* branch is not checked against its name", () => {
    const noTags = () => assert.fail("an unmatched release branch reads no tags");
    assert.deepEqual(branchProblems("0.7.0-dev", "release/0.6.0-oss", noTags), []);
    assert.deepEqual(
        branchProblems("0.7.0-dev", "release/0.0.0-staging-rehearsal-x-20261023-r1", noTags),
        [],
    );
});

test("main must be ahead of the newest release tag on major.minor", () => {
    const tags = () => TAGS;
    assert.deepEqual(branchProblems("0.7.0-dev", "main", tags), []);
    assert.deepEqual(branchProblems("1.0.0-dev", "main", tags), []);
    assert.match(branchProblems("0.6.0-dev", "main", tags)[0], /not ahead of v0\.6\.0/);
    assert.match(branchProblems("0.6.1", "main", tags)[0], /npm version 0\.7\.0-dev/);
    assert.match(branchProblems("0.5.0-dev", "a-feature-branch", tags)[0], /not ahead/);
});

test("main fails closed when no release tag can be found", () => {
    assert.match(branchProblems("0.7.0-dev", "main", () => [])[0], /no release tag/);
});

test("gitTags merges the clone's tags with origin's, and names the source", () => {
    const dir = mkdtempSync(join(tmpdir(), "versions-git-"));
    const git = (cwd, ...args) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
    const commit = (cwd, message) =>
        git(
            cwd,
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@t",
            "commit",
            "-q",
            "--allow-empty",
            "-m",
            message,
        );
    try {
        const origin = join(dir, "origin");
        mkdirSync(origin);
        git(origin, "init", "-q", "-b", "main");
        commit(origin, "a");
        git(origin, "tag", "v0.6.0");
        commit(origin, "b");
        // One clone has the old tag, one has none; origin then tags a newer release.
        execFileSync("git", ["clone", "-q", origin, join(dir, "clone")]);
        execFileSync("git", ["clone", "-q", "--no-tags", origin, join(dir, "bare-clone")]);
        git(origin, "tag", "v0.7.0");
        assert.deepEqual(git(join(dir, "clone"), "tag", "--list"), "v0.6.0\n");
        assert.deepEqual(git(join(dir, "bare-clone"), "tag", "--list"), "");
        const sources = [];
        const record = (source) => sources.push(source);
        assert.deepEqual(gitTags(join(dir, "clone"), record), ["v0.6.0", "v0.7.0"]);
        assert.deepEqual(gitTags(join(dir, "bare-clone"), record), ["v0.6.0", "v0.7.0"]);
        // origin itself has no `origin` remote: its own tags alone.
        assert.deepEqual(gitTags(origin, record).sort(), ["v0.6.0", "v0.7.0"]);
        const both = "the clone and origin (git ls-remote --tags origin)";
        assert.deepEqual(sources, [both, both, "the clone (origin unreachable)"]);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
