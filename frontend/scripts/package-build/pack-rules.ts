// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// The rules of the plugin-author pack (`pack-packages.ts`) that need no build: which packages it
// publishes, which imports stay external, how a published chunk's imports are made to load in
// plain Node, which peer range each import becomes, and the files every tarball carries. Kept
// apart from the pack so `pack-rules.test.ts` can hold them to cases.
import path from "node:path";
import { PLUGIN_FACING } from "../plugin-build/provided-modules.ts";

/**
 * The packages a plugin author installs (folders under `packages/`): the plugin-facing ones,
 * the API client their declarations import, and the SDK.
 */
export const PUBLISHED: readonly string[] = [...PLUGIN_FACING, "api", "plugin-sdk"];

/**
 * The files at the repository root that every tarball carries: the licence, and the notices
 * for the third-party material (deck.gl-derived shaders among it) the packages contain.
 */
export const PACKAGE_NOTICES: readonly string[] = ["LICENSE", "THIRD_PARTY_NOTICES.md"];

/** A published package's `files`: its built folders, its bundle folders, and the notices. */
export function manifestFiles(bundleFolders: readonly string[]): string[] {
    return ["dist", "types", ...bundleFolders, ...PACKAGE_NOTICES];
}

/** The notices missing from a packed tarball, given the paths `npm pack --json` lists for it. */
export function missingNotices(packedPaths: readonly string[]): string[] {
    return PACKAGE_NOTICES.filter((file) => !packedPaths.includes(file));
}

/**
 * Whether the pack leaves an import external rather than bundling it: anything that is not a
 * relative or absolute path or a virtual module. Unlike the SDK's `isPackageSpecifier`, a
 * `node:` builtin stays external too, because the SDK's Node entries import `node:fs`.
 */
export function staysExternal(id: string): boolean {
    return !/^[./\0]/.test(id) && !path.isAbsolute(id);
}

/**
 * The provided packages a published package needs through the packages it imports: each peer of
 * an imported package (`peersOf`, from its installed `package.json`) that is on the provided
 * list, then each such peer's own provided peers, until none is new. `@chakra-ui/react` brings
 * `@emotion/react` and `react-dom`, so a package that imports Chakra names them too, and every
 * provided version an author pins comes from the tarballs.
 */
export function providedPeers(
    imported: Iterable<string>,
    peersOf: (name: string) => readonly string[],
    providedPackages: ReadonlySet<string>,
): Set<string> {
    const found = new Set<string>();
    const queue = [...imported];
    for (let name = queue.shift(); name !== undefined; name = queue.shift())
        for (const peer of peersOf(name))
            if (providedPackages.has(peer) && !found.has(peer)) {
                found.add(peer);
                queue.push(peer);
            }
    return found;
}

/** The peer dependencies of one published package, and the ones a consumer may leave out. */
export interface PeerSet {
    readonly peerDependencies: Record<string, string>;
    readonly peerDependenciesMeta: Record<string, { optional: true }>;
}

/**
 * The peers a published package declares for the packages it imports (`installed`: each name
 * with the version this repository installs).
 * - `@opencop/*` at the release version, and optional: npm never installs a missing optional
 *   peer, so it never looks one of ours up by name on a registry.
 * - A package the host provides (`providedPackages`) at its exact version: the plugin runs on
 *   the host's single copy.
 * - Any other package (build and test tools, libraries a plugin bundles) as a caret range, so
 *   an author on a newer patch or minor does not get a resolution error.
 */
export function peersFor(
    installed: ReadonlyMap<string, string>,
    release: string,
    providedPackages: ReadonlySet<string>,
): PeerSet {
    const peerDependencies: Record<string, string> = {};
    const peerDependenciesMeta: Record<string, { optional: true }> = {};
    for (const name of [...installed.keys()].sort()) {
        if (name.startsWith("@opencop/")) {
            peerDependencies[name] = release;
            peerDependenciesMeta[name] = { optional: true };
        } else if (providedPackages.has(name)) peerDependencies[name] = installed.get(name)!;
        else peerDependencies[name] = `^${installed.get(name)!}`;
    }
    return { peerDependencies, peerDependenciesMeta };
}

/** A JavaScript identifier made from `spec`, for the namespace an import is read through. */
const namespaceFor = (spec: string) => `__ns_${spec.replace(/\W/g, "_")}`;

/**
 * Rewrites every `import [default,] { a, b as c } from "<spec>"` in `code` into a namespace
 * import read through the module and its CommonJS default:
 *
 *     import * as __ns_lodash from "lodash";
 *     const { a, b: c } = { ...Object(__ns_lodash.default), ...__ns_lodash };
 *     const d = __ns_lodash.default;
 *
 * so the import loads in plain Node, which cannot see a CommonJS module's names. A second
 * statement for the same `spec` reuses the namespace. Code without such an import is returned
 * unchanged.
 */
export function rewriteNamedImports(code: string, spec: string): string {
    const quoted = spec.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
    const statement = new RegExp(
        `import\\s*(?:([\\w$]+)\\s*,\\s*)?\\{([^}]*)\\}\\s*from\\s*(["'])${quoted}\\3;?`,
        "g",
    );
    const local = namespaceFor(spec);
    let declared = false;
    return code.replace(statement, (_match, defaultName: string | undefined, list: string) => {
        const bindings = list
            .split(",")
            .map((part) => part.trim())
            .filter(Boolean)
            .map((part) => part.replace(/\s+as\s+/, ": "));
        const lines = [
            ...(declared ? [] : [`import * as ${local} from "${spec}";`]),
            ...(bindings.length > 0
                ? [`const { ${bindings.join(", ")} } = { ...Object(${local}.default), ...${local} };`]
                : []),
            ...(defaultName ? [`const ${defaultName} = ${local}.default;`] : []),
        ];
        declared = true;
        return lines.join("\n");
    });
}
