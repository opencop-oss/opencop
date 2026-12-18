// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The rules for a plugin package's `package.json`, shared by the plugin index (the build and
 * the Vite dev server read external plugins with them; the container's `jq` program mirrors
 * them and is held to the same cases) and the plugin check (`../check-plugin/`), so an author's
 * check refuses what the index would. Every reader takes a parsed `package.json` of any shape:
 * a field of the wrong type reads as absent, never as an error. Plain Node runs this file, so
 * it imports nothing.
 */

/** The peer dependency whose version names the OpenCOP release a plugin is built for. */
export const RELEASE_PEER = "@opencop/contributions";

/**
 * A plugin id: lower-case words joined by hyphens, with at least one dot
 * (`acme.heatmap`, `acme.geo.heat-map`). The same rule as a manifest's owner id in
 * `@opencop/contributions/validation`; a test holds the two equal.
 */
export const PLUGIN_ID = /^[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+(-[a-z0-9]+)*)+$/;

/** A `..` path segment: an entry file outside the plugin's own folder. */
const PARENT_SEGMENT = /(^|\/)\.\.(\/|$)/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

/** Whether `value` is a valid plugin id. */
export function isPluginId(value: unknown): value is string {
    return typeof value === "string" && PLUGIN_ID.test(value);
}

/** The id `package.json` declares in `opencop.plugin.id`, of any type, or undefined. */
export function declaredIdOf(pkg: unknown): unknown {
    if (!isRecord(pkg) || !isRecord(pkg.opencop) || !isRecord(pkg.opencop.plugin)) return undefined;
    return pkg.opencop.plugin.id;
}

/**
 * The OpenCOP release `package.json` declares, its {@link RELEASE_PEER} peer dependency, of any
 * type, or undefined.
 */
export function releaseOf(pkg: unknown): unknown {
    if (!isRecord(pkg) || !isRecord(pkg.peerDependencies)) return undefined;
    return pkg.peerDependencies[RELEASE_PEER];
}

/** `X.Y` of a version or range string (`0.7.0-dev`, `^0.7.1`), or null for anything else. */
export function majorMinor(version: unknown): string | null {
    if (typeof version !== "string") return null;
    const match = /^[^0-9]*(\d+)\.(\d+)/.exec(version);
    return match ? `${match[1]}.${match[2]}` : null;
}

/**
 * The entry file `package.json` names for `"."` in `exports` (a string, or the `default` of a
 * conditions object), or null. Other conditions (`import`, `browser`) are not read: the
 * browser loads the entry with no condition to choose by.
 */
export function entryOf(pkg: unknown): string | null {
    if (!isRecord(pkg)) return null;
    const exported = pkg.exports;
    if (typeof exported === "string") return exported;
    if (!isRecord(exported)) return null;
    const dot = exported["."];
    if (typeof dot === "string") return dot;
    if (isRecord(dot) && typeof dot.default === "string") return dot.default;
    return null;
}

/** Whether an entry file path has a `..` segment, so it names a file outside the plugin's folder. */
export function leavesFolder(entry: string): boolean {
    return PARENT_SEGMENT.test(entry);
}
