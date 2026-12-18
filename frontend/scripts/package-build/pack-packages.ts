// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Packs the packages a plugin author builds against: JavaScript plus declarations, with
// generated peer dependencies, as npm tarballs.
//
//   node scripts/package-build/pack-packages.ts [--out <dir>]     (default dist/packages)
//
// For each published package:
// 1. its declarations come from one `tsc -p tsconfig.publish.json` run;
// 2. each `exports` entry is bundled in Vite library mode, every bare import left external,
//    so JSON imports are inlined and `import.meta.env` is replaced (an author's Vitest runs
//    a published .js file in plain Node, which can do neither);
// 3. a staging copy gets the licence and third-party notices, and a complete package.json —
//    the release version, `exports` pointing at `dist/` and `types/`, `files`, and
//    `peerDependencies` generated from the bare imports of its JavaScript and declarations
//    (the ranges: `peersFor` in pack-rules.ts);
// 4. `npm pack --ignore-scripts` packs the staging copy into `<out>/tarballs/`, and the pack
//    fails when a tarball lacks the licence or the notices.
// The repository's own package.json files are never edited, and no library is copied into a
// tarball: every import of one stays a peer.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";
import { parseArgs } from "node:util";
import react from "@vitejs/plugin-react";
import { build, type Plugin, type Rollup } from "vite";
import { hostVersion } from "../plugin-build/plugin-folders.ts";
import { packageOf, PROVIDED } from "../plugin-build/provided-modules.ts";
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
const { values } = parseArgs({ options: { out: { type: "string", default: "dist/packages" } } });
const out = path.resolve(root, values.out);
const tarballs = path.join(out, "tarballs");

/** The SDK's command-line tools, bundled for Node with a `bin`. */
const SDK_BINS: Record<string, string> = {
    "opencop-translations": "src/check/cli.ts",
    "opencop-plugin": "src/check-plugin/cli.ts",
};

interface WorkspacePackage {
    name: string;
    license?: string;
    exports: Record<string, string>;
}

const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, "utf8")) as T;
const version = hostVersion();
const builtins = new Set([...builtinModules, ...builtinModules.map((name) => `node:${name}`)]);
const providedPackages: ReadonlySet<string> = new Set(PROVIDED.map(packageOf));

/** The exact version this repository installs for a third-party package (never a range). */
function installedVersion(name: string): string {
    const manifest = path.join(root, "node_modules", name, "package.json");
    if (!existsSync(manifest)) throw new Error(`${name} is imported but not installed`);
    return readJson<{ version: string }>(manifest).version;
}

/**
 * The package an imported package is a peer as, with the version this repository installs: the
 * package itself, or `@types/<name>` for a module only a types package provides (`geojson`,
 * imported by declarations). `@opencop/*` packages take the release version (`peersFor`).
 */
function peerOf(name: string): [string, string] {
    if (name.startsWith("@opencop/")) return [name, version];
    if (existsSync(path.join(root, "node_modules", name, "package.json")))
        return [name, installedVersion(name)];
    const types = `@types/${name.startsWith("@") ? name.slice(1).replace("/", "__") : name}`;
    return [types, installedVersion(types)];
}

/** The peers an installed package declares, by name (none for one that is not installed). */
function installedPeers(name: string): string[] {
    const manifest = path.join(root, "node_modules", name, "package.json");
    if (name.startsWith("@opencop/") || !existsSync(manifest)) return [];
    const { peerDependencies = {} } = readJson<{ peerDependencies?: Record<string, string> }>(
        manifest,
    );
    return Object.keys(peerDependencies);
}

/** The entry name of an `exports` key: "." → "index", "./plugin" → "plugin". */
const entryName = (key: string) => (key === "." ? "index" : key.slice(2).replaceAll("/", "-"));

/** Every file under `dir` whose name matches `test`. */
function filesUnder(dir: string, test: RegExp): string[] {
    if (!existsSync(dir)) return [];
    return readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && test.test(entry.name))
        .map((entry) => path.join(entry.parentPath, entry.name));
}

/** Adds the package of each external, non-builtin specifier to `packages`. */
function addPackages(packages: Set<string>, specifiers: Iterable<string>): void {
    for (const spec of specifiers)
        if (staysExternal(spec) && !builtins.has(spec) && !spec.startsWith("node:")) packages.add(packageOf(spec));
}

/** A package specifier: `name` or `@scope/name`, with an optional subpath. */
const PACKAGE_SPECIFIER = /^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(\/[\w./-]*)?$/;

/** The bare imports of the given declaration files: import and export statements, and `import("…")` types. */
function declarationImports(files: readonly string[]): string[] {
    const statement = /^\s*(?:import|export)\b[^;'"]*?\bfrom\s+["']([^"']+)["']|^\s*import\s+["']([^"']+)["']/gm;
    const typeImport = /\bimport\(\s*["']([^"']+)["']\s*\)/g;
    return files
        .flatMap((file) => {
            const text = readFileSync(file, "utf8");
            return [
                ...[...text.matchAll(statement)].map(([, a, b]) => a ?? b),
                ...[...text.matchAll(typeImport)].map(([, a]) => a),
            ];
        })
        .filter((spec): spec is string => !!spec && PACKAGE_SPECIFIER.test(spec));
}

/** The external imports Rollup recorded for every chunk of a build's output. */
function outputImports(output: unknown): string[] {
    const files = [output as Rollup.RollupOutput | Rollup.RollupOutput[]]
        .flat()
        .flatMap(({ output: emitted }) => emitted);
    // A chunk's `imports` also lists the build's own chunks, by file name.
    const own = new Set(files.map(({ fileName }) => fileName));
    return files
        .flatMap((file) => (file.type === "chunk" ? [...file.imports, ...file.dynamicImports] : []))
        .filter((spec) => !own.has(spec));
}

/**
 * The libraries this repository patches (`patches/<scope>+<name>+<version>.patch`): an author
 * installs them unpatched, so a name our patch adds is missing there whatever Node sees here.
 */
const patched = new Set(
    readdirSync(path.join(root, "patches"))
        .filter((file) => file.endsWith(".patch"))
        .map((file) => {
            const parts = file.replace(/\.patch$/, "").split("+");
            return parts[0]!.startsWith("@") ? `${parts[0]}/${parts[1]}` : parts[0]!;
        }),
);

/** Per library: the names Node's ES-module view of it has, or null when Node cannot load it. */
const nodeNames = new Map<string, Promise<ReadonlySet<string> | null>>();
function namesNodeSees(spec: string): Promise<ReadonlySet<string> | null> {
    let found = nodeNames.get(spec);
    if (!found) {
        found = import(spec).then(
            (namespace: Record<string, unknown>) => new Set(Object.keys(namespace)),
            // A browser-only library cannot load in Node; leave its imports alone.
            () => null,
        );
        nodeNames.set(spec, found);
    }
    return found;
}

/**
 * Makes the published JavaScript load in plain Node, where a plugin's tests (Vitest) run a
 * package from node_modules. Node cannot see a CommonJS module's names (`import { chunk } from
 * "lodash"` fails), and an author's copy of a library we patch lacks the names our patches add
 * (`terrainModule` from deck.gl). Where Node's view of a library lacks a name the code imports,
 * the import is rewritten by `rewriteNamedImports`, so it loads everywhere; an absent name is
 * `undefined` where the host's patched copy would have it, which matters only to code a
 * plugin's test never runs (the host provides these packages at run time).
 */
function nodeSafeImports(): Plugin {
    return {
        name: "opencop-node-safe-imports",
        async renderChunk(code, chunk) {
            let out = code;
            for (const [spec, names] of Object.entries(chunk.importedBindings)) {
                if (!staysExternal(spec) || names.length === 0 || names.includes("*")) continue;
                const visible = await namesNodeSees(spec);
                const needsRewrite =
                    patched.has(packageOf(spec)) ||
                    (visible !== null && names.some((name) => name !== "default" && !visible.has(name)));
                if (needsRewrite) out = rewriteNamedImports(out, spec);
            }
            return out === code ? null : { code: out, map: null };
        },
    };
}

console.log("declarations: tsc -p tsconfig.publish.json");
rmSync(path.join(root, "dist/package-types"), { recursive: true, force: true });
execFileSync(path.join(root, "node_modules/.bin/tsc"), ["-p", "tsconfig.publish.json"], { cwd: root, stdio: "inherit" });

rmSync(out, { recursive: true, force: true });
mkdirSync(tarballs, { recursive: true });
for (const dir of PUBLISHED) {
    const source = path.join(root, "packages", dir);
    const pkg = readJson<WorkspacePackage>(path.join(source, "package.json"));
    const staging = path.join(out, dir);

    // 1. JavaScript: every exports entry, every bare import external.
    const imported = new Set<string>();
    const libOutput = await build({
        configFile: false,
        root: source,
        logLevel: "warn",
        publicDir: false,
        plugins: [react(), nodeSafeImports()],
        build: {
            outDir: path.join(staging, "dist"),
            emptyOutDir: true,
            sourcemap: true,
            lib: {
                entry: Object.fromEntries(
                    Object.entries(pkg.exports).map(([key, file]) => [entryName(key), path.join(source, file)]),
                ),
                formats: ["es"],
            },
            rollupOptions: {
                external: staysExternal,
                output: { entryFileNames: "[name].js", chunkFileNames: "chunks/[name]-[hash].js" },
            },
        },
    });
    addPackages(imported, outputImports(libOutput));
    const bin: Record<string, string> = {};
    if (dir === "plugin-sdk")
        for (const [command, file] of Object.entries(SDK_BINS)) {
            const name = command;
            const binOutput = await build({
                configFile: false,
                root: source,
                logLevel: "warn",
                publicDir: false,
                build: {
                    ssr: path.join(source, file),
                    outDir: path.join(staging, "dist/bin"),
                    emptyOutDir: false,
                    target: "node22",
                    rollupOptions: {
                        external: staysExternal,
                        output: { entryFileNames: `${name}.js`, banner: "#!/usr/bin/env node" },
                    },
                },
            });
            addPackages(imported, outputImports(binOutput));
            bin[command] = `./dist/bin/${name}.js`;
        }

    // The SDK's build plugin reads the release's provided list from beside its own file.
    if (dir === "plugin-sdk")
        writeFileSync(path.join(staging, "dist/provided.json"), `${JSON.stringify(PROVIDED, null, 2)}\n`);

    // 2. Declarations, with the JSON files they import.
    const types = path.join(staging, "types");
    cpSync(path.join(root, "dist/package-types/packages", dir, "src"), types, { recursive: true });
    // Only the JSON a declaration imports: the translation bundles ship once, under locales/.
    for (const declaration of filesUnder(types, /\.d\.ts$/))
        for (const [, spec] of readFileSync(declaration, "utf8").matchAll(/["'](\.{1,2}\/[^"']+\.json)["']/g)) {
            const target = path.resolve(path.dirname(declaration), spec);
            const json = path.join(source, "src", path.relative(types, target));
            if (existsSync(target) || !existsSync(json)) continue;
            mkdirSync(path.dirname(target), { recursive: true });
            cpSync(json, target);
        }
    // Hand-written declarations (module augmentations, such as @opencop/ui's TanStack Table
    // filter names): tsc does not emit them, so they are copied, and every entry's declaration
    // references them so an author's program sees them.
    const ambient = filesUnder(path.join(source, "src"), /\.d\.ts$/);
    for (const file of ambient) {
        const target = path.join(types, path.relative(path.join(source, "src"), file));
        mkdirSync(path.dirname(target), { recursive: true });
        cpSync(file, target);
    }
    for (const file of Object.values(pkg.exports)) {
        const entry = path.join(types, path.relative("src", file).replace(/\.tsx?$/, ".d.ts"));
        if (!existsSync(entry) || ambient.length === 0) continue;
        const references = ambient
            .map((ambientFile) => {
                const target = path.join(types, path.relative(path.join(source, "src"), ambientFile));
                const relative = path.relative(path.dirname(entry), target).split(path.sep).join("/");
                return `/// <reference path="${relative.startsWith(".") ? relative : `./${relative}`}" />\n`;
            })
            .join("");
        writeFileSync(entry, references + readFileSync(entry, "utf8"));
    }
    // The translation bundles, which the SDK's translation checker reads from node_modules.
    const bundleFolders = ["locales", "catalogs"].filter((folder) => existsSync(path.join(source, "src", folder)));
    for (const folder of bundleFolders)
        cpSync(path.join(source, "src", folder), path.join(staging, folder), { recursive: true });
    for (const file of PACKAGE_NOTICES) cpSync(path.join(root, file), path.join(staging, file));

    // 3. The package.json: exports, generated peers, files.
    const exportsMap = Object.fromEntries(
        Object.entries(pkg.exports).map(([key, file]) => [
            key,
            {
                types: `./types/${path.relative("src", file).replace(/\.tsx?$/, ".d.ts")}`,
                default: `./dist/${entryName(key)}.js`,
            },
        ]),
    );
    addPackages(imported, declarationImports(filesUnder(types, /\.d\.ts$/)));
    for (const peer of providedPeers(imported, installedPeers, providedPackages)) imported.add(peer);
    imported.delete(pkg.name);
    const { peerDependencies, peerDependenciesMeta } = peersFor(
        new Map([...imported].map(peerOf)),
        version,
        providedPackages,
    );
    const manifest = {
        name: pkg.name,
        version,
        license: pkg.license ?? "Apache-2.0",
        type: "module",
        sideEffects: false,
        exports: exportsMap,
        ...(Object.keys(bin).length > 0 ? { bin } : {}),
        files: manifestFiles(bundleFolders),
        peerDependencies,
        ...(Object.keys(peerDependenciesMeta).length > 0 ? { peerDependenciesMeta } : {}),
    };
    writeFileSync(path.join(staging, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);

    // 4. The tarball.
    const packed = execFileSync(
        "npm",
        ["pack", "--ignore-scripts", "--pack-destination", tarballs, "--json"],
        { cwd: staging, encoding: "utf8" },
    );
    const [{ filename, size, files }] = JSON.parse(packed) as {
        filename: string;
        size: number;
        files: { path: string }[];
    }[];
    const missing = missingNotices(files.map((file) => file.path));
    if (missing.length > 0) throw new Error(`${filename} lacks ${missing.join(" and ")}`);
    console.log(`${pkg.name}@${version}: ${filename} (${Math.round(size / 1024)} KB), ${Object.keys(peerDependencies).length} peers`);
}
