// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { authorManifest, GUIDE, guideBlocks, importedPackages, rangeStart, retarget } from "./author-project.ts";

test("the guide marks every block the consumer test runs", () => {
    const blocks = guideBlocks(readFileSync(GUIDE, "utf8"));
    for (const name of ["tsconfig.json", "vite.config.ts", ".npmrc", "typecheck"])
        assert.ok(blocks.get(name)?.trim(), `no block marked "consumer-test: ${name}"`);
    assert.doesNotThrow(() => JSON.parse(blocks.get("tsconfig.json") ?? ""));
    assert.match(blocks.get("typecheck") ?? "", /npx tsc -p \./);
});

test("the guide's type check fails whenever tsc fails, except on the declaration errors it names", (t) => {
    const typecheck = guideBlocks(readFileSync(GUIDE, "utf8")).get("typecheck") ?? "";
    const project = mkdtempSync(path.join(tmpdir(), "guide-typecheck-"));
    t.after(() => rmSync(project, { recursive: true, force: true }));
    writeFileSync(path.join(project, "package.json"), '{ "name": "guide-typecheck", "private": true }\n');
    mkdirSync(path.join(project, "node_modules", ".bin"), { recursive: true });
    const tsc = path.join(project, "node_modules", ".bin", "tsc");
    const named = "node_modules/@chakra-ui/react/dist/types/styled-system/generated/prop-types.gen.d.ts(16,17): error TS2304: Cannot find name 'type'.";
    const plugin = "src/index.ts(1,7): error TS2322: Type 'string' is not assignable to type 'number'.";
    const run = (stub: string) => {
        writeFileSync(tsc, `#!/bin/sh\n${stub}\n`);
        chmodSync(tsc, 0o755);
        return spawnSync("bash", ["-c", typecheck], { cwd: project, encoding: "utf8" }).status;
    };
    assert.equal(run("exit 0"), 0, "a clean check passes");
    assert.equal(run(`echo "${named}"; exit 2`), 0, "only a named declaration error passes");
    assert.notEqual(run(`echo "${named}"; echo "${plugin}"; exit 2`), 0, "a plugin type error fails");
    assert.notEqual(run('echo "FATAL ERROR: JavaScript heap out of memory" >&2; exit 134'), 0, "tsc stopping with stderr only fails");
});

test("guideBlocks takes the fenced block after a marker, without a list item's indent", () => {
    const blocks = guideBlocks(
        ["<!-- consumer-test: a -->", "```json", "{}", "```", "- item", "", "  <!-- consumer-test: b -->", "  ```bash", "  echo b", "  ```"].join("\n"),
    );
    assert.equal(blocks.get("a"), "{}\n");
    assert.equal(blocks.get("b"), "echo b\n");
});

test("importedPackages names bare packages, not relative or node: imports", () => {
    const source = `import a from "react";\nimport type { B } from "@opencop/ui/theme";\nimport "./x.ts";\nimport fs from "node:fs";\nconst c = await import("lodash/merge");\nexport { d } from "zustand";\nimport {\n    e,\n    f,\n} from "luxon";\nit("is derived from", () => expect(x).toBe("y"));`;
    assert.deepEqual([...importedPackages(source)].sort(), ["@opencop/ui", "lodash", "luxon", "react", "zustand"]);
});

test("rangeStart takes the version a caret or tilde range starts from", () => {
    assert.equal(rangeStart("^19.2.14"), "19.2.14");
    assert.equal(rangeStart("~1.2.3"), "1.2.3");
    assert.equal(rangeStart("4.6.0"), "4.6.0");
});

test("authorManifest follows the guide's dependency rules", () => {
    const manifest = authorManifest({
        plugin: { name: "acme-plugin", version: "0.0.0", opencop: { plugin: { id: "acme.x" } } },
        tarballs: [
            { file: "opencop-contributions-0.7.0.tgz", manifest: { name: "@opencop/contributions", version: "0.7.0", peerDependencies: { react: "19.2.7" } } },
            { file: "opencop-plugin-sdk-0.7.0.tgz", manifest: { name: "@opencop/plugin-sdk", version: "0.7.0", peerDependencies: { "@opencop/contributions": "0.7.0", vite: "^7.3.7", vitest: "^4.1.12", lodash: "^4.18.1" } } },
            { file: "opencop-ui-0.7.0.tgz", manifest: { name: "@opencop/ui", version: "0.7.0", peerDependencies: { "@chakra-ui/react": "3.36.1", "@types/geojson": "^7946.0.16" } } },
        ],
        releaseDir: "../opencop-0.7.0",
        release: "0.7.0",
        provided: ["react", "react/jsx-runtime", "@opencop/contributions", "@opencop/contributions/plugin", "@opencop/ui", "@chakra-ui/react"],
        root: {
            name: "root",
            version: "0.8.0-dev",
            dependencies: { zustand: "^5.0.12", lodash: "4.18.1" },
            devDependencies: {
                "@types/react": "^19.2.14", "@types/react-dom": "19.2.3", "@types/luxon": "3.7.1", "@types/lodash": "4.17.23",
                "@vitejs/plugin-react": "4.6.0", "happy-dom": "21.0.4", typescript: "5.9.2", "@testing-library/user-event": "14.6.1",
            },
            i18nSharedNamespaces: ["mil-std"],
        },
        imports: { code: new Set(["react", "@opencop/contributions", "zustand", "lodash", "geojson"]), tests: new Set(["vitest", "@testing-library/user-event"]) },
    }) as {
        version: string;
        peerDependencies: Record<string, string>;
        dependencies: Record<string, string>;
        devDependencies: Record<string, string>;
        i18nSharedNamespaces: string[];
    };

    assert.equal(manifest.version, "0.7.0");
    assert.deepEqual(manifest.peerDependencies, { "@opencop/contributions": "0.7.0", react: "19.2.7" });
    assert.deepEqual(manifest.dependencies, { lodash: "4.18.1", zustand: "5.0.12" });
    assert.equal(manifest.devDependencies["@opencop/ui"], "file:../opencop-0.7.0/opencop-ui-0.7.0.tgz");
    assert.equal(manifest.devDependencies.vite, "7.3.7");
    assert.equal(manifest.devDependencies["@chakra-ui/react"], "3.36.1");
    assert.equal(manifest.devDependencies["@chakra-ui/cli"], "3.36.1");
    assert.equal(manifest.devDependencies["@types/react"], "19.2.14");
    assert.equal(manifest.devDependencies["@types/lodash"], "4.17.23");
    assert.equal(manifest.devDependencies["@types/geojson"], "7946.0.16");
    assert.equal(manifest.devDependencies["@testing-library/user-event"], "14.6.1");
    assert.equal(manifest.devDependencies.typescript, "5.9.2");
    assert.equal(manifest.devDependencies.vitest, "4.1.12");
    assert.deepEqual(manifest.i18nSharedNamespaces, ["mil-std"]);
});

test("retarget points the @opencop/* paths, peers and the plugin's version at CI's version, nothing else", () => {
    const manifest = {
        name: "acme-plugin",
        version: "0.8.0-dev",
        peerDependencies: { "@opencop/contributions": "0.8.0-dev", react: "19.2.7" },
        devDependencies: {
            "@opencop/ui": "file:../opencop-0.8.0-dev/opencop-ui-0.8.0-dev.tgz",
            react: "19.2.7",
        },
    };
    assert.deepEqual(retarget(manifest, "0.8.0-dev", "0.8.0"), {
        name: "acme-plugin",
        version: "0.8.0",
        peerDependencies: { "@opencop/contributions": "0.8.0", react: "19.2.7" },
        devDependencies: { "@opencop/ui": "file:../opencop-0.8.0/opencop-ui-0.8.0.tgz", react: "19.2.7" },
    });
    assert.throws(() => retarget(manifest, "0.7.0", "0.8.0"), /names 0.8.0-dev, not 0.7.0/);
});
