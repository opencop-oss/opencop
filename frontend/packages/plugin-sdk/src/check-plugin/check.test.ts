// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkPlugin } from "./check";

const PROVIDED = ["react", "@opencop/contributions/plugin"];

/** A built plugin folder the check passes, with `overrides` merged into its package.json. */
function pluginFolder(overrides: Record<string, unknown> = {}, lock?: unknown): string {
    const root = mkdtempSync(join(tmpdir(), "opencop-plugin-check-"));
    folders.push(root);
    mkdirSync(join(root, "dist"));
    writeFileSync(
        join(root, "dist/index.js"),
        'import{jsx}from"react";import{definePlugin}from"@opencop/contributions/plugin";export default definePlugin({});\n',
    );
    writeFileSync(
        join(root, "package.json"),
        JSON.stringify({
            name: "acme-heatmap",
            version: "1.0.0",
            exports: { ".": "./dist/index.js" },
            peerDependencies: { "@opencop/contributions": "0.7.0", react: "19.2.0" },
            opencop: { plugin: { id: "acme.heatmap" } },
            ...overrides,
        }),
    );
    if (lock !== undefined) writeFileSync(join(root, "package-lock.json"), JSON.stringify(lock));
    return root;
}

const folders: string[] = [];
afterEach(() => {
    for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

const problemsOf = (root: string) => checkPlugin(root, PROVIDED).problems;

describe("opencop-plugin check", () => {
    it("passes a plugin the index would load", () => {
        expect(problemsOf(pluginFolder())).toEqual([]);
    });

    it("takes an id of more than two segments, as the manifest does", () => {
        expect(
            problemsOf(pluginFolder({ opencop: { plugin: { id: "acme.geo.heat-map" } } })),
        ).toEqual([]);
    });

    it.each([
        ["a missing id", { opencop: {} }, `"plugin": { "id"`],
        [
            "an id with a leading hyphen",
            { opencop: { plugin: { id: "-acme.x" } } },
            `"plugin": { "id"`,
        ],
        ["an opencop field of the wrong type", { opencop: "acme.heatmap" }, `"plugin": { "id"`],
        [
            "a missing release peer",
            { peerDependencies: { react: "19.2.0" } },
            'add peerDependencies["@opencop/contributions"]',
        ],
        [
            "a release peer that is a number",
            { peerDependencies: { "@opencop/contributions": 7, react: "19.2.0" } },
            "not 7",
        ],
        [
            "peer dependencies of the wrong type",
            { peerDependencies: "0.7.0" },
            'add peerDependencies["@opencop/contributions"]',
        ],
        ["no exports", { exports: undefined }, 'add exports["."]'],
        [
            "an entry under the import condition only",
            { exports: { ".": { import: "./dist/index.js" } } },
            'add exports["."]',
        ],
        ["an entry outside the folder", { exports: "../other/dist/index.js" }, 'with no ".."'],
        ["an entry that was not built", { exports: "./dist/main.js" }, "does not exist"],
    ])("refuses %s", (_case, overrides, expected) => {
        expect(problemsOf(pluginFolder(overrides)).join("\n")).toContain(expected);
    });

    it("refuses a package.json that is not a JSON object", () => {
        const root = pluginFolder();
        writeFileSync(join(root, "package.json"), "[]");
        expect(problemsOf(root)).toEqual(["package.json is missing or not a JSON object"]);
    });

    it("refuses a built file that not every user can read", () => {
        const root = pluginFolder();
        chmodSync(join(root, "dist/index.js"), 0o600);
        const problems = problemsOf(root);
        expect(problems).toHaveLength(1);
        expect(problems[0]).toMatch(/^dist\/index\.js: not readable by all users/);
    });

    it("refuses an @opencop package installed by name, and passes one from a tarball", () => {
        const lock = (resolved: string) => ({
            lockfileVersion: 3,
            packages: {
                "": { name: "acme-heatmap" },
                "node_modules/@opencop/contributions": { version: "0.7.0", resolved },
                "node_modules/react": {
                    version: "19.2.0",
                    resolved: "https://registry.npmjs.org/react/-/react-19.2.0.tgz",
                },
            },
        });
        expect(
            problemsOf(pluginFolder({}, lock("file:../opencop-contributions-0.7.0.tgz"))),
        ).toEqual([]);
        const problems = problemsOf(
            pluginFolder(
                {},
                lock("https://registry.npmjs.org/@opencop/contributions/-/contributions-0.7.0.tgz"),
            ),
        );
        expect(problems).toHaveLength(1);
        expect(problems[0]).toContain(
            "package-lock.json: @opencop/contributions is installed from https://",
        );
    });

    it("refuses an import the release does not provide", () => {
        const root = pluginFolder();
        writeFileSync(join(root, "dist/extra.js"), 'import"lodash";\n');
        expect(problemsOf(root)).toEqual([
            "dist/ imports lodash, which OpenCOP does not provide: bundle it (remove it from the build's externals)",
        ]);
    });
});
