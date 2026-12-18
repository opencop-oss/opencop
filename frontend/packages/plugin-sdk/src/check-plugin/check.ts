// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The checks behind `opencop-plugin check`, on a built plugin's folder: what the OpenCOP plugin
 * index refuses (with the same package rules), what the browser's import map cannot resolve,
 * and where the `@opencop/*` packages came from. Plain Node runs the built file, so it imports
 * only Node and this package.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
    declaredIdOf,
    entryOf,
    isPluginId,
    leavesFolder,
    majorMinor,
    RELEASE_PEER,
    releaseOf,
} from "../vite/plugin-package.ts";
import { isPackageSpecifier, packageOf } from "../vite/provided.ts";
import { bundleImports } from "./bundle-imports.ts";

interface PackageJson {
    readonly name?: unknown;
    readonly version?: unknown;
    readonly dependencies?: unknown;
    readonly peerDependencies?: unknown;
}

/** The outcome of {@link checkPlugin}: every problem, and what it read. */
export interface PluginCheck {
    readonly problems: readonly string[];
    readonly name: string;
    /** Every bare import in the built bundle. */
    readonly imported: ReadonlySet<string>;
    readonly release: string | null;
}

/** The files a reader can name a problem with, at most this many. */
const LISTED_FILES = 5;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

/** A string-valued entry of a `package.json` dependency map, or undefined. */
function dependencyOf(map: unknown, name: string): string | undefined {
    const value = isRecord(map) ? map[name] : undefined;
    return typeof value === "string" ? value : undefined;
}

function readJson(file: string): unknown {
    try {
        return JSON.parse(readFileSync(file, "utf8")) as unknown;
    } catch {
        return null;
    }
}

/** Every file under `dir`, as paths relative to `root`. */
function filesUnder(root: string, dir: string): string[] {
    const base = join(root, dir);
    if (!existsSync(base)) return [];
    return readdirSync(base, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(root.length + 1));
}

/**
 * Checks the plugin in `root` against the release whose provided specifiers are `provided`.
 * The release's version of each provided package comes from the installed `@opencop/*`
 * packages (their own versions and peers); `@opencop/*` packages must come from the release's
 * tarballs (`file:` in `package-lock.json`), never from a registry by name.
 */
export function checkPlugin(root: string, provided: readonly string[]): PluginCheck {
    const problems: string[] = [];
    const parsed = readJson(join(root, "package.json"));
    if (!isRecord(parsed))
        return {
            problems: ["package.json is missing or not a JSON object"],
            name: "plugin",
            imported: new Set(),
            release: null,
        };
    const pkg = parsed as PackageJson;
    const name = typeof pkg.name === "string" ? pkg.name : "plugin";

    if (!isPluginId(declaredIdOf(pkg)))
        problems.push(
            'package.json: add "opencop": { "plugin": { "id": "<namespace>.<name>" } }, your manifest\'s id (lower-case words joined by hyphens, at least one ".")',
        );

    const release = releaseOf(pkg);
    if (release === undefined || release === null)
        problems.push(
            `package.json: add peerDependencies["${RELEASE_PEER}"], the OpenCOP release you build against`,
        );
    else if (majorMinor(release) === null)
        problems.push(
            `package.json: peerDependencies["${RELEASE_PEER}"] must be the OpenCOP release's version (a string such as "0.7.0"), not ${JSON.stringify(release)}`,
        );

    const entry = entryOf(pkg);
    if (entry === null)
        problems.push(
            'package.json: add exports["."], the entry file the browser loads ("./dist/index.js", or { "default": "./dist/index.js" })',
        );
    else if (leavesFolder(entry))
        problems.push(
            `package.json: exports["."] is ${entry}; name a file inside the plugin's folder, with no ".."`,
        );
    else if (!existsSync(join(root, entry)))
        problems.push(
            `package.json: exports["."] is ${entry}, which does not exist: build the plugin first`,
        );

    const unreadable = ["package.json", ...filesUnder(root, "dist")].filter(
        (file) => (statSync(join(root, file)).mode & 0o004) === 0,
    );
    if (unreadable.length > 0)
        problems.push(
            `${unreadable.slice(0, LISTED_FILES).join(", ")}${unreadable.length > LISTED_FILES ? ", …" : ""}: not readable by all users, so the web server refuses the plugin; run chmod -R a+rX before packing`,
        );

    problems.push(...lockProblems(root));

    const providedPackages = new Set(provided.map(packageOf));
    const releaseVersions = installedReleaseVersions(root);
    const imported = distImports(root, problems);
    for (const spec of [...imported].sort())
        if (!provided.includes(spec))
            problems.push(
                `dist/ imports ${spec}, which OpenCOP does not provide: bundle it (remove it from the build's externals)`,
            );
    for (const used of [...new Set([...imported].map(packageOf))].sort()) {
        if (!providedPackages.has(used)) continue;
        if (dependencyOf(pkg.dependencies, used))
            problems.push(
                `package.json: move ${used} from dependencies to peerDependencies; OpenCOP provides it`,
            );
        const expected = releaseVersions.get(used);
        const declared = dependencyOf(pkg.peerDependencies, used);
        if (!declared)
            problems.push(
                `package.json: add peerDependencies["${used}"]: "${expected ?? "<the release's version>"}"`,
            );
        else if (expected && declared !== expected)
            problems.push(
                `package.json: peerDependencies["${used}"] is ${declared}; this release provides ${expected}`,
            );
    }
    return { problems, name, imported, release: typeof release === "string" ? release : null };
}

/** The version the release pins each provided package at: the installed @opencop/* packages' peers. */
function installedReleaseVersions(root: string): Map<string, string> {
    const versions = new Map<string, string>();
    const opencopDir = join(root, "node_modules/@opencop");
    for (const dir of existsSync(opencopDir) ? readdirSync(opencopDir) : []) {
        const installed = readJson(join(opencopDir, dir, "package.json"));
        if (!isRecord(installed)) continue;
        if (typeof installed.name === "string" && typeof installed.version === "string")
            versions.set(installed.name, installed.version);
        if (isRecord(installed.peerDependencies))
            for (const [peer, version] of Object.entries(installed.peerDependencies))
                if (!peer.startsWith("@opencop/") && typeof version === "string")
                    versions.set(peer, version);
    }
    return versions;
}

/**
 * The `package-lock.json` entries of `@opencop/*` packages not installed from a `file:` tarball:
 * the release ships them as tarballs, so one resolved any other way is a registry copy (an
 * unrelated package under that name) or a link to a tree that is not the release.
 */
function lockProblems(root: string): string[] {
    const lock = readJson(join(root, "package-lock.json"));
    if (!isRecord(lock) || !isRecord(lock.packages)) return [];
    const problems: string[] = [];
    for (const [key, entry] of Object.entries(lock.packages)) {
        const match = /(?:^|\/)node_modules\/(@opencop\/[^/]+)$/.exec(key);
        if (!match) continue;
        const resolved = isRecord(entry) ? entry.resolved : undefined;
        if (typeof resolved === "string" && resolved.startsWith("file:")) continue;
        problems.push(
            `package-lock.json: ${match[1]} is installed from ${typeof resolved === "string" ? resolved : "an unrecorded source"}; install the OpenCOP release's tarballs (npm install ./opencop-*.tgz), never a copy by name`,
        );
    }
    return problems;
}

/** Every bare import in the built bundle (`dist/**\/*.js`). */
function distImports(root: string, problems: string[]): Set<string> {
    const dist = join(root, "dist");
    if (!existsSync(dist)) {
        problems.push("dist/ is missing: build the plugin first");
        return new Set();
    }
    const found = new Set<string>();
    for (const file of filesUnder(root, "dist")) {
        if (!file.endsWith(".js")) continue;
        for (const spec of bundleImports(readFileSync(join(root, file), "utf8")))
            if (isPackageSpecifier(spec)) found.add(spec);
    }
    return found;
}
