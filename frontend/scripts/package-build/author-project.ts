// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Writes a plugin project the way docs/public/plugins/README.md and dependencies.md tell an
// outside author to: the files the guide gives verbatim come from the guide's own code blocks,
// and package.json follows the guide's dependency rules. The consumer test builds every plugin
// of this tree from such a project, so the guide is the one source of truth and the test fails
// when the guide stops working.
//
//   node scripts/package-build/author-project.ts write <project> <release-dir>
//   node scripts/package-build/author-project.ts retarget <project> <version>
//   node scripts/package-build/author-project.ts block <name>
//
// `write` writes package.json, tsconfig.json, vite.config.ts and .npmrc into <project>, which
// holds the plugin's own package.json and src/, from the tarballs in <release-dir> (a sibling of
// <project>, as the guide lays them out). The package.json names the version the release's
// checkout commits, as an author's does. `retarget` is never an author's step: a build that sets
// APP_VERSION packs the tarballs at that version, so it points the
// package.json's @opencop/* paths and peers, and the plugin's version, at that version. `block`
// prints one of the guide's marked blocks.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "../..");
export const GUIDE = path.join(ROOT, "docs/public/plugins/README.md");

type Manifest = {
    name: string;
    version: string;
    opencop?: unknown;
    license?: string;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    i18nSharedNamespaces?: string[];
};

/**
 * The guide's marked code blocks by name: a `<!-- consumer-test: <name> -->` line, then the
 * fenced block that follows it. The marker is an HTML comment, so a reader never sees it.
 */
export function guideBlocks(markdown: string): Map<string, string> {
    const blocks = new Map<string, string>();
    const marker = /^[ \t]*<!-- consumer-test: (\S+) -->\n(?:[ \t]*\n)*[ \t]*```[^\n]*\n([\s\S]*?)\n[ \t]*```/gm;
    for (const [, name, code] of markdown.matchAll(marker)) {
        const indent = /^[ \t]*/.exec(code)?.[0] ?? "";
        blocks.set(name, `${code.split("\n").map((line) => line.slice(indent.length)).join("\n")}\n`);
    }
    return blocks;
}

/** The package a module specifier belongs to: `@scope/name` or `name`. */
export function packageOf(specifier: string): string {
    const parts = specifier.split("/");
    return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

/** The bare package specifiers a source file imports, statically or dynamically. */
export function importedPackages(source: string): Set<string> {
    const found = new Set<string>();
    const statements = [
        /^[ \t]*(?:import|export)\b[^;"']*?\bfrom\s*["']([^"'\n]+)["']/gm, // import … from "x", export … from "x"
        /^[ \t]*import\s*["']([^"'\n]+)["']/gm, // import "x"
        /\bimport\(\s*["']([^"'\n]+)["']\s*\)/g, // import("x")
    ];
    for (const statement of statements)
        for (const [, spec] of source.matchAll(statement))
            if (!spec.startsWith(".") && !spec.startsWith("node:")) found.add(packageOf(spec));
    return found;
}

/** The version a caret or tilde range starts from (`^19.2.14` → `19.2.14`); an exact one as is. */
export function rangeStart(range: string): string {
    return range.replace(/^[\^~]/, "");
}

export type AuthorInputs = {
    /** The plugin's own package.json: name, `opencop` and its terms field come from it. */
    plugin: Manifest;
    /** Every tarball `npm run pack:packages` wrote, by file name, with its package.json. */
    tarballs: { file: string; manifest: Manifest }[];
    /** The folder holding the tarballs, relative to the project (`../opencop-0.7.0`). */
    releaseDir: string;
    /** The version the release's checkout commits in its root package.json (README step 1). */
    release: string;
    /** Everything the SDK's dist/provided.json lists. */
    provided: readonly string[];
    /** The release's root package.json, whose versions the guide names for tools and types. */
    root: Manifest;
    /** Packages the plugin's own code imports, and packages only its tests import. */
    imports: { code: ReadonlySet<string>; tests: ReadonlySet<string> };
};

/** The plugin's package.json by the guide's rules (README step 2, dependencies.md). */
export function authorManifest({ plugin, tarballs, releaseDir, release, provided, root, imports }: AuthorInputs): Manifest {
    const rootVersion = (name: string): string | undefined => {
        const range = root.dependencies?.[name] ?? root.devDependencies?.[name];
        return typeof range === "string" ? rangeStart(range) : undefined;
    };
    const required = (name: string, why: string): string => {
        const version = rootVersion(name);
        if (!version) throw new Error(`${name} (${why}) is not named by the release's root package.json`);
        return version;
    };

    // dependencies.md: every tarball by path, and every library they name as a peer at its
    // exact version or the start of its caret range.
    const named: Record<string, string> = {};
    const dev: Record<string, string> = {};
    for (const { file, manifest } of tarballs) {
        dev[manifest.name] = `file:${releaseDir}/${file}`;
        for (const [name, range] of Object.entries(manifest.peerDependencies ?? {}))
            if (!name.startsWith("@opencop/")) named[name] = rangeStart(range);
    }
    // dependencies.md: an @types package an @opencop/* package names as a peer is pinned with the
    // other peers; any other at the root package.json's version.
    const typesVersion = (name: string) => named[name] ?? rootVersion(name);
    Object.assign(dev, named);

    // Provided packages the plugin imports are peers, at the release's versions.
    const providedPackages = new Set(provided.map(packageOf));
    const peers: Record<string, string> = {};
    for (const name of [...imports.code].sort()) {
        if (!providedPackages.has(name)) continue;
        if (name.startsWith("@opencop/")) peers[name] = release;
        else if (named[name]) peers[name] = named[name];
        else throw new Error(`${name} is provided but no tarball names its version`);
    }

    // Libraries the plugin bundles: "yours to choose", here the release's own versions.
    const dependencies: Record<string, string> = {};
    const typesOf = (name: string) => `@types/${name.startsWith("@") ? name.slice(1).replace("/", "__") : name}`;
    for (const name of [...imports.code].sort()) {
        if (providedPackages.has(name) || name.startsWith("@opencop/")) continue;
        const version = rootVersion(name);
        if (version) dependencies[name] = version;
        else if (!typesVersion(typesOf(name)))
            throw new Error(`${name} is bundled but the release's root package.json names neither it nor ${typesOf(name)}`);
    }

    // The @types packages the @opencop/* declarations need, and those of libraries the plugin's
    // own code imports, at the root package.json's version.
    for (const name of ["@types/react", "@types/react-dom", "@types/luxon"]) dev[name] = required(name, "types");
    for (const name of [...imports.code, ...imports.tests]) {
        const types = typesVersion(typesOf(name));
        if (types && !dev[typesOf(name)]) dev[typesOf(name)] = types;
    }
    // README step 5: @chakra-ui/cli at the release's Chakra version.
    dev["@chakra-ui/cli"] = named["@chakra-ui/react"];
    // dependencies.md: the build and test tools at the root package.json's versions.
    for (const name of ["@vitejs/plugin-react", "happy-dom", "typescript"]) dev[name] = required(name, "build tool");
    for (const name of imports.tests)
        if (!dev[name] && !dependencies[name] && !name.startsWith("@opencop/")) dev[name] = required(name, "test tool");

    const sorted = (record: Record<string, string>) => Object.fromEntries(Object.entries(record).sort());
    return {
        name: plugin.name,
        version: release,
        type: "module",
        exports: { ".": "./dist/index.js" },
        files: ["dist"],
        opencop: plugin.opencop,
        ...(plugin.license ? { license: plugin.license } : {}),
        // README step 5: Chakra's types from OpenCOP's theme after every install.
        scripts: { postinstall: "chakra typegen node_modules/@opencop/ui/dist/theme.js" },
        // README step 5: the shared vocabularies beyond `common` the plugin's strings use.
        ...(root.i18nSharedNamespaces ? { i18nSharedNamespaces: root.i18nSharedNamespaces } : {}),
        peerDependencies: peers,
        ...(Object.keys(dependencies).length > 0 ? { dependencies } : {}),
        devDependencies: sorted(dev),
    } as Manifest;
}

/**
 * Never an author's step: the package.json `authorManifest` wrote names the committed
 * version `from`; a build that set APP_VERSION packed the tarballs at `to`. Points every `@opencop/*`
 * tarball path and peer, and the plugin's own version, at `to`.
 */
export function retarget(manifest: Manifest, from: string, to: string): Manifest {
    if (manifest.version !== from) throw new Error(`the package.json names ${manifest.version}, not ${from}`);
    const own = (record: Record<string, string> | undefined, change: (value: string) => string) =>
        Object.fromEntries(
            Object.entries(record ?? {}).map(([name, value]) => [name, name.startsWith("@opencop/") ? change(value) : value]),
        );
    const tarballPath = (value: string) => {
        const changed = value.replace(`/opencop-${from}/`, `/opencop-${to}/`).replace(`-${from}.tgz`, `-${to}.tgz`);
        if (changed === value) throw new Error(`${value} does not name ${from}`);
        return changed;
    };
    const peer = (value: string) => {
        if (value !== from) throw new Error(`an @opencop/* peer names ${value}, not ${from}`);
        return to;
    };
    return {
        ...manifest,
        version: to,
        peerDependencies: own(manifest.peerDependencies, peer),
        devDependencies: own(manifest.devDependencies, tarballPath),
    };
}

const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, "utf8")) as T;
const tarballFile = (tarball: string, member: string) =>
    execFileSync("tar", ["-xzOf", tarball, `package/${member}`], { encoding: "utf8" });

function sourceImports(dir: string): AuthorInputs["imports"] {
    const code = new Set<string>();
    const tests = new Set<string>();
    for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
        if (!entry.isFile() || !/\.(ts|tsx)$/.test(entry.name) || entry.name.endsWith(".d.ts")) continue;
        const found = importedPackages(readFileSync(path.join(entry.parentPath, entry.name), "utf8"));
        // A test file, or a helper in a folder only tests use (test/, tests/, __contract__/, …).
        const folders = path.relative(dir, entry.parentPath).split(path.sep);
        const testOnly =
            /\.test\.tsx?$/.test(entry.name) || folders.some((folder) => /^(tests?|__\w+__)$/.test(folder));
        const into = testOnly ? tests : code;
        for (const name of found) into.add(name);
    }
    for (const name of code) tests.delete(name);
    return { code, tests };
}

function write(project: string, releaseDir: string): void {
    const blocks = guideBlocks(readFileSync(GUIDE, "utf8"));
    const root = readJson<Manifest>(path.join(ROOT, "package.json"));
    const files = readdirSync(releaseDir).filter((file) => file.endsWith(".tgz")).sort();
    const sdk = files.find((file) => file.startsWith("opencop-plugin-sdk-"));
    if (!sdk) throw new Error(`no @opencop/plugin-sdk tarball in ${releaseDir}`);
    const tarballs = files.map((file) => ({
        file,
        manifest: JSON.parse(tarballFile(path.join(releaseDir, file), "package.json")) as Manifest,
    }));
    const packed = new Set(tarballs.map((t) => t.manifest.version));
    if (packed.size !== 1) throw new Error(`the tarballs carry ${packed.size} versions, not one`);
    const [version] = packed;
    // The author's view: the tarballs and their folder carry the version the checkout commits.
    // A CI build that packed them at another version runs `retarget` next.
    const manifest = authorManifest({
        plugin: readJson<Manifest>(path.join(project, "package.json")),
        tarballs: tarballs.map(({ file, manifest }) => ({
            file: file.replace(`-${version}.tgz`, `-${root.version}.tgz`),
            manifest,
        })),
        releaseDir: path.join(path.relative(project, path.dirname(releaseDir)), `opencop-${root.version}`),
        release: root.version,
        provided: JSON.parse(tarballFile(path.join(releaseDir, sdk), "dist/provided.json")) as string[],
        root,
        imports: sourceImports(path.join(project, "src")),
    });
    writeFileSync(path.join(project, "package.json"), `${JSON.stringify(manifest, null, 4)}\n`);
    for (const name of ["tsconfig.json", "vite.config.ts", ".npmrc"]) {
        const block = blocks.get(name);
        if (!block) throw new Error(`the guide has no block marked "consumer-test: ${name}"`);
        writeFileSync(path.join(project, name), block);
    }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [command, ...args] = process.argv.slice(2);
    if (command === "write" && args.length === 2) write(path.resolve(args[0]), path.resolve(args[1]));
    else if (command === "retarget" && args.length === 2) {
        const file = path.join(path.resolve(args[0]), "package.json");
        const manifest = readJson<Manifest>(file);
        writeFileSync(file, `${JSON.stringify(retarget(manifest, manifest.version, args[1]), null, 4)}\n`);
    }
    else if (command === "block" && args.length === 1) {
        const block = guideBlocks(readFileSync(GUIDE, "utf8")).get(args[0]);
        if (!block) throw new Error(`the guide has no block marked "consumer-test: ${args[0]}"`);
        process.stdout.write(block);
    } else {
        console.error("usage: author-project.ts write <project> <release-dir> | retarget <project> <version> | block <name>");
        process.exit(2);
    }
}
