// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Tests for scripts/check-workspace-links.mjs.
// Run: node --test scripts/check-workspace-links.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { missingWorkspaceLinks } from "./check-workspace-links.mjs";

const CHECK = fileURLToPath(new URL("./check-workspace-links.mjs", import.meta.url));

const WORKSPACES = [
    ["packages/a", "@x/a"],
    ["plugins/b", "@x/b"],
];

/**
 * A throwaway root whose lockfile records workspaces `packages/a` and `plugins/b` as npm writes
 * them, with the folders on disk only when `manifests` is true, linked as `links` says.
 */
function fixture(links, { manifests = true } = {}) {
    const root = mkdtempSync(join(tmpdir(), "workspace-links-"));
    const write = (path, value) => writeFileSync(join(root, path), JSON.stringify(value));
    write("package.json", { name: "root", workspaces: ["packages/*", "plugins/*"] });
    const packages = { "": { name: "root", workspaces: ["packages/*", "plugins/*"] } };
    for (const [folder, name] of WORKSPACES) {
        packages[folder] = { name, version: "0.0.0", license: "Apache-2.0" };
        packages[`node_modules/${name}`] = { resolved: folder, link: true };
        if (manifests) {
            mkdirSync(join(root, folder), { recursive: true });
            write(`${folder}/package.json`, { name });
        }
    }
    packages["node_modules/left-pad"] = {
        version: "1.3.0",
        resolved: "https://registry.npmjs.org/x",
    };
    write("package-lock.json", { name: "root", lockfileVersion: 3, packages });
    mkdirSync(join(root, "node_modules/@x"), { recursive: true });
    for (const [name, target] of Object.entries(links))
        symlinkSync(join("..", "..", target), join(root, "node_modules", name));
    return root;
}

test("passes when every workspace is linked to its own folder", () => {
    const root = fixture({ "@x/a": "packages/a", "@x/b": "plugins/b" });
    try {
        assert.deepEqual(missingWorkspaceLinks(root), []);
        assert.equal(spawnSync("node", [CHECK, root]).status, 0);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});

test("fails on a workspace with no link, naming it", () => {
    const root = fixture({ "@x/a": "packages/a" });
    try {
        assert.deepEqual(missingWorkspaceLinks(root), [{ folder: "plugins/b", name: "@x/b" }]);
        const result = spawnSync("node", [CHECK, root], { encoding: "utf8" });
        assert.equal(result.status, 1);
        assert.match(result.stderr, /@x\/b \(plugins\/b\)/);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});

test("fails on a link that points at another folder", () => {
    const root = fixture({ "@x/a": "plugins/b", "@x/b": "plugins/b" });
    try {
        assert.deepEqual(missingWorkspaceLinks(root), [{ folder: "packages/a", name: "@x/a" }]);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});

test("fails when no workspace manifest was in place for the install", () => {
    const root = fixture({}, { manifests: false });
    try {
        assert.deepEqual(missingWorkspaceLinks(root), [
            { folder: "packages/a", name: "@x/a" },
            { folder: "plugins/b", name: "@x/b" },
        ]);
        assert.equal(spawnSync("node", [CHECK, root]).status, 1);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});

/**
 * The workspace roots (`packages`, `plugins`) are listed by hand wherever a reader does not
 * read the root `workspaces` globs: the tsconfig includes, the Vitest browser include and the
 * Dockerfile's `manifests` stage. A new root that one of them misses fails here, not later as
 * an untyped folder, a skipped browser test or an image with no workspace link.
 */
test("every workspace root is in each list that names the roots by hand", () => {
    const web = join(import.meta.dirname, "..");
    const read = (path) => readFileSync(join(web, path), "utf8");
    const { workspaces } = JSON.parse(read("package.json"));
    const roots = workspaces.map((glob) => {
        assert.match(glob, /^[a-z-]+\/\*$/, `workspace glob ${glob} is one plain level deep`);
        return glob.slice(0, -2);
    });
    // tsconfig files are JSONC: drop the whole-line comments before parsing the array.
    const includeOf = (path) =>
        JSON.parse(/"include":\s*(\[[^\]]*\])/.exec(read(path))[1].replace(/^\s*\/\/.*$/gm, ""));
    const browserRoots = /include:\s*\["\{([^}]*)\}\/\*\*\/\*\.browser\.test\.ts"\]/
        .exec(read("vitest.browser.config.ts"))[1]
        .split(",");
    const dockerfile = read("docker/Dockerfile");
    const manifestsFind = /^RUN find (.*?) -mindepth/m.exec(dockerfile)[1].split(" ");
    for (const root of roots) {
        assert.ok(includeOf("tsconfig.app.json").includes(root), `tsconfig.app.json: ${root}`);
        for (const suffix of ["test.ts", "test.tsx", "spec.ts", "spec.tsx"])
            assert.ok(
                includeOf("tsconfig.test.json").includes(`${root}/**/*.${suffix}`),
                `tsconfig.test.json: ${root}/**/*.${suffix}`,
            );
        assert.ok(browserRoots.includes(root), `vitest.browser.config.ts: ${root}`);
        for (const line of [`COPY ${root} ${root}`, `COPY --from=manifests /src/${root} ${root}`])
            assert.ok(dockerfile.split("\n").includes(line), `docker/Dockerfile: ${line}`);
        assert.ok(manifestsFind.includes(root), `docker/Dockerfile manifests find: ${root}`);
    }
});
