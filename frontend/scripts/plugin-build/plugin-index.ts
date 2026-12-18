// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// The plugin index: the one document the browser reads to find its plugins
// (`/plugins/index.json`). The build writes the bundled part; the Vite dev server builds the
// whole index from the `plugins/*` folders and an operator's external folder with
// `buildIndexDocument`. The container's start-up step (`docker/plugin-index.sh` with
// `docker/plugin-index.jq`) is a second implementation, with no Node: the resolution rules are
// held alike by the cases in `plugin-index.vectors.json`, and the folder reading (which folders
// count, readability, the order file) by the fixture tree in `plugin-index.tree.json`.
import { accessSync, constants, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import {
    declaredIdOf,
    entryOf,
    isPluginId,
    leavesFolder,
    majorMinor,
    releaseOf,
} from "@opencop/plugin-sdk/vite";

/** The index format; bumped only for a change the loader cannot read. */
export const INDEX_VERSION = 1;

/** The file, in the bundled or the external folder, that orders plugins (the external one wins). */
export const ORDER_FILE = "plugin-order.json";

/** A parsed `package.json`, of any shape: the package rules read every field defensively. */
export type PluginPackageJson = Readonly<Record<string, unknown>>;

/** One entry of the index; the browser's `PluginIndexEntry`. */
export interface IndexEntry {
    readonly id: string;
    readonly version?: string;
    readonly builtAgainst?: string;
    readonly source: "bundled" | "external";
    readonly entryUrl?: string;
    readonly dir?: string;
    readonly refused?: true;
    readonly reason?: string;
}

/** One folder of an external plugin directory. */
export interface Candidate {
    readonly dir: string;
    /** Whether the web server can read every file in it. */
    readonly readable: boolean;
    /** Its `package.json`, or null when missing or not a JSON object. */
    readonly pkg: PluginPackageJson | null;
}

export interface IndexDocument {
    readonly version: number;
    readonly hostVersion: string;
    readonly plugins: readonly IndexEntry[];
    /** Deployment warnings the admin's plugin page shows; one log line each. */
    readonly warnings?: readonly string[];
}

/** Code-unit order, as `jq`'s `sort`, so both implementations order ids alike. */
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** A folder name that is never a plugin: a dot folder or a file system's `lost+found`. */
const isIgnoredFolder = (name: string) => name.startsWith(".") || name === "lost+found";

/**
 * A file name an operator's plugin archive has: a plugin is loaded only from an unpacked folder,
 * so an archive at the top of the external folder warns instead of loading.
 */
const isArchive = (name: string) => /\.(tgz|tar\.gz|tar|zip)$/.test(name);

/** Why a candidate is refused, or null when it loads. */
function refusalOf(
    { readable, pkg }: Candidate,
    host: { readonly version: string; readonly majorMinor: string | null },
    bundledIds: ReadonlySet<string>,
    seen: ReadonlyMap<string, string>,
): string | null {
    if (!readable)
        return "some files cannot be read by the web server; make every file readable by all users";
    if (pkg === null) return "package.json is missing or not valid JSON";
    const id = declaredIdOf(pkg);
    if (!isPluginId(id)) return "package.json has no valid opencop.plugin.id (<namespace>.<name>)";
    const built = releaseOf(pkg);
    if (built === undefined || built === null)
        return "package.json has no @opencop/contributions peer dependency, so its OpenCOP release is unknown";
    const builtMajorMinor = majorMinor(built);
    if (builtMajorMinor === null)
        return "package.json's @opencop/contributions peer dependency is not an X.Y version, so its OpenCOP release is unknown";
    if (host.majorMinor === null)
        return "this OpenCOP's version is unknown, so no external plugin can be checked";
    if (builtMajorMinor !== host.majorMinor)
        return `built for OpenCOP ${builtMajorMinor} (${built as string}); this OpenCOP is ${host.majorMinor} (${host.version})`;
    const entry = entryOf(pkg);
    if (entry === null) return 'package.json has no exports["."] entry file';
    if (leavesFolder(entry)) return `package.json's exports["."] entry file is outside the plugin's folder (..)`;
    if (bundledIds.has(id)) return `a bundled plugin already has the id ${id}`;
    if (seen.has(id)) return `the folder ${seen.get(id)} already has the id ${id}`;
    return null;
}

/**
 * The index for a host running `hostVersion`: the bundled entries and each external candidate
 * that passes the checks, ordered by `order` (ids, each at its first place; unknown ones warn)
 * and then by id, followed by the refused candidates with their reasons. A refusal never
 * throws: an empty, absent or partly refused folder is a healthy start.
 */
export function resolveIndex(input: {
    readonly hostVersion: string;
    readonly bundled: readonly IndexEntry[];
    readonly candidates: readonly Candidate[];
    readonly order: readonly string[] | null;
    readonly externalUrl: string;
}): { index: IndexDocument; warnings: string[] } {
    const { hostVersion, bundled, candidates, order, externalUrl } = input;
    const host = { version: hostVersion, majorMinor: majorMinor(hostVersion) };
    const bundledIds = new Set(bundled.map(({ id }) => id));
    const seen = new Map<string, string>();
    const accepted: IndexEntry[] = [];
    const refused: IndexEntry[] = [];
    for (const candidate of [...candidates].sort((a, b) => compare(a.dir, b.dir))) {
        const reason = refusalOf(candidate, host, bundledIds, seen);
        const id = declaredIdOf(candidate.pkg);
        if (reason !== null) {
            refused.push({
                id: isPluginId(id) ? id : candidate.dir,
                source: "external",
                dir: candidate.dir,
                refused: true,
                reason,
            });
            continue;
        }
        const pluginId = id as string;
        const version = candidate.pkg?.version;
        seen.set(pluginId, candidate.dir);
        accepted.push({
            id: pluginId,
            ...(typeof version === "string" ? { version } : {}),
            builtAgainst: releaseOf(candidate.pkg) as string,
            source: "external",
            entryUrl: `${externalUrl}/${candidate.dir}/${entryOf(candidate.pkg)!.replace(/^\.\//, "")}`,
        });
    }

    const loadable = [...bundled, ...accepted];
    const ids = loadable.map(({ id }) => id);
    const ordered = [...new Set(order ?? [])];
    const listed = ordered.filter((id) => ids.includes(id));
    const unknown = ordered.filter((id) => !ids.includes(id));
    const resolved = [...listed, ...ids.filter((id) => !listed.includes(id)).sort(compare)];
    return {
        index: {
            version: INDEX_VERSION,
            hostVersion,
            plugins: [...resolved.map((id) => loadable.find((entry) => entry.id === id)!), ...refused],
        },
        warnings: [
            ...refused.map(({ dir, reason }) => `${dir}: refused: ${reason}`),
            ...unknown.map((id) => `plugin order names ${id}, which no loadable plugin has; ignored`),
        ],
    };
}

/**
 * The order the first order file found in `folders` asks for (the external folder's replaces
 * the bundled one whole), or null with a warning when that file cannot be read or is malformed.
 */
export function readOrder(folders: readonly (string | undefined)[]): {
    order: string[] | null;
    warnings: string[];
} {
    for (const folder of folders) {
        const file = folder && path.join(folder, ORDER_FILE);
        if (!file || !existsSync(file)) continue;
        let text: string;
        try {
            text = readFileSync(file, "utf8");
        } catch {
            return {
                order: null,
                warnings: [`${file} cannot be read by the web server; plugins load in id order`],
            };
        }
        try {
            const parsed = JSON.parse(text) as { version?: unknown; pluginOrder?: unknown } | null;
            if (
                parsed?.version === 1 &&
                Array.isArray(parsed.pluginOrder) &&
                parsed.pluginOrder.every((id) => typeof id === "string")
            )
                return { order: parsed.pluginOrder as string[], warnings: [] };
        } catch {
            // Reported below, like any other malformed file.
        }
        return {
            order: null,
            warnings: [
                `${file} is not a valid plugin order (want {"version": 1, "pluginOrder": [ids]}); plugins load in id order`,
            ],
        };
    }
    return { order: null, warnings: [] };
}

/**
 * Each folder in an external plugin directory, as {@link resolveIndex} takes it, as the
 * container's start-up step finds them: symbolic links followed, dot folders and `lost+found`
 * skipped. A directory that exists but cannot be listed gives no candidates and a warning, and
 * each archive file at its top (`.tgz`, `.tar.gz`, `.tar`, `.zip`) gives a warning.
 */
export function readCandidates(directory: string | undefined): {
    candidates: Candidate[];
    warnings: string[];
} {
    if (!directory || !existsSync(directory)) return { candidates: [], warnings: [] };
    let names: string[];
    try {
        accessSync(directory, constants.R_OK | constants.X_OK);
        names = readdirSync(directory);
    } catch {
        return {
            candidates: [],
            warnings: [`${directory} cannot be read by the web server; no external plugin loads from it`],
        };
    }
    const visible = names.filter((name) => !name.startsWith(".")).sort(compare);
    const warnings = visible
        .filter((name) => isArchive(name) && !isDirectory(path.join(directory, name)))
        .map((name) => `${name} is not loaded: unpack it into its own folder, then remove the archive`);
    const candidates = visible
        .filter((name) => !isIgnoredFolder(name) && isDirectory(path.join(directory, name)))
        .map((name): Candidate => {
            const dir = path.join(directory, name);
            let pkg: PluginPackageJson | null = null;
            try {
                const parsed: unknown = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
                if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
                    pkg = parsed as PluginPackageJson;
            } catch {
                pkg = null;
            }
            return { dir: name, readable: everyFileReadable(dir), pkg };
        });
    return { candidates, warnings };
}

/** Whether `file` is a directory, through a symbolic link; false when it cannot be read. */
function isDirectory(file: string): boolean {
    try {
        return statSync(file).isDirectory();
    } catch {
        return false;
    }
}

/**
 * Whether anyone can read every file under `dir` and list every folder. The container's web
 * server reads as `nobody`, so a dev server, which reads as its own user, applies the stricter
 * "readable by all users" rule to refuse what the image would. Symbolic links inside are not
 * followed, as the start-up step's `find` does not.
 */
function everyFileReadable(dir: string): boolean {
    try {
        if ((statSync(dir).mode & 0o005) !== 0o005) return false;
        for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
            const file = path.join(entry.parentPath, entry.name);
            if (entry.isDirectory()) {
                if ((statSync(file).mode & 0o005) !== 0o005) return false;
                continue;
            }
            if (!entry.isFile()) continue;
            accessSync(file, constants.R_OK);
            if ((statSync(file).mode & 0o004) === 0) return false;
        }
        return true;
    } catch {
        return false;
    }
}

/**
 * The whole index document a server hands the browser: the bundled entries, the external
 * folder's candidates, the first order file found in `orderFolders`, and every warning (folder,
 * order file, refusals, unknown order ids) in the order the container's start-up step logs them.
 */
export function buildIndexDocument(input: {
    readonly hostVersion: string;
    readonly bundled: readonly IndexEntry[];
    readonly external: string | undefined;
    readonly orderFolders: readonly (string | undefined)[];
    readonly externalUrl?: string;
}): IndexDocument & { readonly warnings: readonly string[] } {
    const { candidates, warnings: folderWarnings } = readCandidates(input.external);
    const { order, warnings: orderWarnings } = readOrder(input.orderFolders);
    const { index, warnings } = resolveIndex({
        hostVersion: input.hostVersion,
        bundled: input.bundled,
        candidates,
        order,
        externalUrl: input.externalUrl ?? "/plugins/external",
    });
    return { ...index, warnings: [...folderWarnings, ...orderWarnings, ...warnings] };
}
