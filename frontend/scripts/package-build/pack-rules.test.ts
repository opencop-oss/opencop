// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Tests for scripts/package-build/pack-rules.ts, and for the files that must list the published
// packages as it does. Run: node --test scripts/package-build/pack-rules.test.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { PLUGIN_FACING } from "../plugin-build/provided-modules.ts";
import {
    manifestFiles,
    missingNotices,
    PACKAGE_NOTICES,
    peersFor,
    providedPeers,
    PUBLISHED,
    rewriteNamedImports,
    staysExternal,
} from "./pack-rules.ts";

const root = path.resolve(import.meta.dirname, "../..");

test("rewriteNamedImports reads named imports through the namespace and its CommonJS default", () => {
    assert.equal(
        rewriteNamedImports('import { chunk, debounce } from "lodash";\nchunk([]);', "lodash"),
        [
            'import * as __ns_lodash from "lodash";',
            "const { chunk, debounce } = { ...Object(__ns_lodash.default), ...__ns_lodash };",
            "chunk([]);",
        ].join("\n"),
    );
});

test("rewriteNamedImports keeps a default import beside the named ones", () => {
    assert.equal(
        rewriteNamedImports('import a, { b as c } from "lodash";', "lodash"),
        [
            'import * as __ns_lodash from "lodash";',
            "const { b: c } = { ...Object(__ns_lodash.default), ...__ns_lodash };",
            "const a = __ns_lodash.default;",
        ].join("\n"),
    );
});

test("rewriteNamedImports reads a multi-line list with single quotes and a scoped subpath", () => {
    const code = "import {\n    terrainModule,\n    project as p,\n} from '@deck.gl/core/dist/x';";
    assert.equal(
        rewriteNamedImports(code, "@deck.gl/core/dist/x"),
        [
            'import * as __ns__deck_gl_core_dist_x from "@deck.gl/core/dist/x";',
            "const { terrainModule, project: p } = { ...Object(__ns__deck_gl_core_dist_x.default), ...__ns__deck_gl_core_dist_x };",
        ].join("\n"),
    );
});

test("rewriteNamedImports declares the namespace once for two statements of one module", () => {
    const out = rewriteNamedImports('import { a } from "mgrs";\nimport { b } from "mgrs";', "mgrs");
    assert.equal(out.match(/import \* as __ns_mgrs/g)?.length, 1);
    assert.match(out, /const \{ a \} = /);
    assert.match(out, /const \{ b \} = /);
});

test("rewriteNamedImports leaves other modules, prefixes of the name and namespace imports alone", () => {
    const code = [
        'import { a } from "lodash-es";',
        'import { b } from "lodash/fp";',
        'import * as c from "lodash";',
        'import d from "lodash";',
    ].join("\n");
    assert.equal(rewriteNamedImports(code, "lodash"), code);
});

test("staysExternal keeps packages and node: builtins external, and bundles paths and virtual modules", () => {
    assert.deepEqual(
        ["react", "@scope/name/sub", "node:fs", "node:path"].map(staysExternal),
        [true, true, true, true],
    );
    assert.deepEqual(["./a", "../b", "/abs", "\0virtual"].map(staysExternal), [false, false, false, false]);
});

test("peersFor pins provided packages, ranges the rest and makes our own optional", () => {
    const peers = peersFor(
        new Map([
            ["vite", "7.3.7"],
            ["react", "19.2.7"],
            ["@opencop/ui", "ignored"],
            ["@types/geojson", "7946.0.16"],
        ]),
        "0.7.0",
        new Set(["react"]),
    );
    assert.deepEqual(peers.peerDependencies, {
        "@opencop/ui": "0.7.0",
        "@types/geojson": "^7946.0.16",
        react: "19.2.7",
        vite: "^7.3.7",
    });
    assert.deepEqual(peers.peerDependenciesMeta, { "@opencop/ui": { optional: true } });
});

test("providedPeers follows imported packages' peers to every provided package they need", () => {
    const peers: Record<string, string[]> = {
        "@chakra-ui/react": ["@emotion/react", "react", "react-dom"],
        "@emotion/react": ["react"],
        "react-dom": ["react"],
        "@testing-library/react": ["react", "react-dom", "@types/react"],
        lodash: [],
    };
    const provided = new Set(["@chakra-ui/react", "@emotion/react", "react", "react-dom"]);
    const peersOf = (name: string) => peers[name] ?? [];
    const sorted = (names: Set<string>) => [...names].sort();
    assert.deepEqual(sorted(providedPeers(["@chakra-ui/react", "lodash"], peersOf, provided)), [
        "@emotion/react",
        "react",
        "react-dom",
    ]);
    // A tool that is not provided brings the provided packages it needs, and none of its others.
    assert.deepEqual(sorted(providedPeers(["@testing-library/react"], peersOf, provided)), [
        "react",
        "react-dom",
    ]);
    assert.deepEqual(sorted(providedPeers(["lodash"], peersOf, provided)), []);
});

test("every tarball lists the licence and the third-party notices", () => {
    for (const file of PACKAGE_NOTICES) assert.ok(manifestFiles(["locales"]).includes(file));
    assert.deepEqual(missingNotices(["package.json", "dist/index.js", ...PACKAGE_NOTICES]), []);
    // Keep this order: the reverse order reads to the source scanner as a license name.
    assert.deepEqual(missingNotices(["LICENSE", "package.json"]), ["THIRD_PARTY_NOTICES.md"]);
});

test("the published packages are the plugin-facing ones, the API client and the SDK", () => {
    assert.deepEqual([...PUBLISHED].sort(), [...PLUGIN_FACING, "api", "plugin-sdk"].sort());
});

test("tsconfig.publish.json emits declarations for exactly the published packages", () => {
    // The file is JSON with line comments.
    const text = readFileSync(path.join(root, "tsconfig.publish.json"), "utf8").replace(/^\s*\/\/.*$/gm, "");
    const { include } = JSON.parse(text) as { include: string[] };
    assert.deepEqual(
        include.filter((entry) => entry.startsWith("packages/")).sort(),
        PUBLISHED.map((dir) => `packages/${dir}/src`).sort(),
    );
});

test("the consumer test takes the provided packages from the SDK's list, never by hand", () => {
    const helper = readFileSync(path.join(root, "scripts/package-build/author-project.ts"), "utf8");
    assert.match(helper, /dist\/provided\.json/);
    for (const file of ["consumer-test.sh", "author-project.ts"]) {
        const script = readFileSync(path.join(root, "scripts/package-build", file), "utf8");
        for (const dir of PUBLISHED)
            assert.doesNotMatch(script, new RegExp(`["']@opencop/${dir}["']`), `${file} names @opencop/${dir}`);
    }
});

test("every published folder is the workspace package of that name", () => {
    for (const dir of PUBLISHED) {
        const pkg = JSON.parse(readFileSync(path.join(root, "packages", dir, "package.json"), "utf8")) as {
            name: string;
        };
        assert.equal(pkg.name, `@opencop/${dir}`);
    }
});
