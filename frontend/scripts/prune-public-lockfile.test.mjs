// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Tests for scripts/prune-public-lockfile.sh on a small workspace tree, with the real npm,
// offline and with an empty cache. Run: node --test scripts/prune-public-lockfile.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./prune-public-lockfile.sh", import.meta.url));

/** npm settings that keep a run off the network and off the user's cache and config. */
function npmEnv(scratch) {
    const userconfig = join(scratch, "npmrc");
    writeFileSync(userconfig, "");
    return {
        ...process.env,
        npm_config_cache: mkdtempSync(join(scratch, "cache-")),
        npm_config_offline: "true",
        npm_config_userconfig: userconfig,
        npm_config_update_notifier: "false",
    };
}

const writeJson = (file, value) => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

/** Every file under `dir`, relative, sorted. */
function filesOf(dir) {
    return readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
        .sort();
}

/**
 * A tree with workspaces `packages/a` and `packages/private` and a lockfile npm wrote for
 * both; then `packages/private` is removed, as the private paths are before the prune.
 */
function fixture() {
    const scratch = mkdtempSync(join(tmpdir(), "prune-lockfile-"));
    const tree = join(scratch, "tree");
    const env = npmEnv(scratch);
    for (const name of ["a", "private"]) {
        mkdirSync(join(tree, "packages", name), { recursive: true });
        writeJson(join(tree, "packages", name, "package.json"), { name: `@fixture/${name}`, version: "1.0.0" });
    }
    writeJson(join(tree, "package.json"), { name: "fixture", version: "1.0.0", private: true, workspaces: ["packages/*"] });
    const made = spawnSync("npm", ["install", "--package-lock-only", "--offline", "--ignore-scripts", "--no-audit", "--no-fund"], {
        cwd: tree,
        env,
        encoding: "utf8",
    });
    assert.equal(made.status, 0, made.stderr);
    rmSync(join(tree, "packages", "private"), { recursive: true });
    return { scratch, tree, env };
}

function prune({ tree, env }) {
    return spawnSync("bash", [SCRIPT, tree], { env, encoding: "utf8" });
}

test("a prune that only removes entries rewrites the lockfile, prints the removed keys and adds no file", (t) => {
    const fx = fixture();
    t.after(() => rmSync(fx.scratch, { recursive: true, force: true }));
    const before = readJson(join(fx.tree, "package-lock.json"));
    const files = filesOf(fx.tree);

    const result = prune(fx);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.stdout.trim().split("\n").sort(), ["node_modules/@fixture/private", "packages/private"]);
    const after = readJson(join(fx.tree, "package-lock.json"));
    assert.deepEqual(Object.keys(after.packages).sort(), ["", "node_modules/@fixture/a", "packages/a"]);
    for (const key of Object.keys(after.packages)) assert.deepEqual(after.packages[key], before.packages[key]);
    assert.deepEqual(filesOf(fx.tree), files);
});

test("a prune that adds an entry is refused and leaves the lockfile as it was", (t) => {
    const fx = fixture();
    t.after(() => rmSync(fx.scratch, { recursive: true, force: true }));
    mkdirSync(join(fx.tree, "packages", "new"));
    writeJson(join(fx.tree, "packages", "new", "package.json"), { name: "@fixture/new", version: "1.0.0" });
    const lockfile = readFileSync(join(fx.tree, "package-lock.json"), "utf8");
    const files = filesOf(fx.tree);

    const result = prune(fx);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /added \[[^\]]*"packages\/new"/);
    assert.equal(result.stdout, "");
    assert.equal(readFileSync(join(fx.tree, "package-lock.json"), "utf8"), lockfile);
    assert.deepEqual(filesOf(fx.tree), files);
});

test("a prune that changes an entry is refused", (t) => {
    const fx = fixture();
    t.after(() => rmSync(fx.scratch, { recursive: true, force: true }));
    writeJson(join(fx.tree, "packages", "a", "package.json"), { name: "@fixture/a", version: "1.0.1" });
    const lockfile = readFileSync(join(fx.tree, "package-lock.json"), "utf8");

    const result = prune(fx);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /changed \[[^\]]*"packages\/a"/);
    assert.equal(readFileSync(join(fx.tree, "package-lock.json"), "utf8"), lockfile);
});

test("a prune that changes a top-level field is refused", (t) => {
    const fx = fixture();
    t.after(() => rmSync(fx.scratch, { recursive: true, force: true }));
    const lockfilePath = join(fx.tree, "package-lock.json");
    writeJson(lockfilePath, { ...readJson(lockfilePath), name: "renamed" });
    const lockfile = readFileSync(lockfilePath, "utf8");

    const result = prune(fx);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /changed the top-level fields \["name"\]/);
    assert.equal(readFileSync(lockfilePath, "utf8"), lockfile);
});

test("the script takes exactly one argument", () => {
    const result = spawnSync("bash", [SCRIPT], { encoding: "utf8" });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /usage: bash scripts\/prune-public-lockfile\.sh <tree>/);
});
