// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { globSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, sep } from "node:path";
import _ from "lodash"; // default import: plain Node runs this file, and lodash is CommonJS
import { HOST_NAMESPACE, type TranslationConfig, type TranslationOwner } from "./config.ts";

/** The language every bundle's keys are defined in; the others must match it. */
export const PRIMARY_LOCALE = "en";

/** The namespace every owner may read by prefix (`common:save`): `@opencop/ui`'s shared vocabulary. */
export const SHARED_NAMESPACE = "common";

/**
 * Namespaces besides {@link SHARED_NAMESPACE} that every owner may read by prefix, which a
 * repository declares in its root `package.json` (`"i18nSharedNamespaces": ["mil-std"]`):
 * the vocabulary of a family of plugins, registered once by the host. Each must be held by an
 * owner under the root, and is a contract for its readers as `common` is.
 */
function declaredSharedNamespaces(root: string): string[] {
    try {
        const declared = JSON.parse(
            readFileSync(join(root, "package.json"), "utf8"),
        )?.i18nSharedNamespaces;
        return Array.isArray(declared) ? declared.filter((name) => typeof name === "string") : [];
    } catch {
        return [];
    }
}

/**
 * Owner folders, from the root, whose owners type their own namespaces in a file of their own
 * ({@link GENERATED_TYPES_FILE} in the owner's folder) instead of the host's, declared in the
 * root `package.json` (`"i18nSelfTypedFolders": ["plugins"]`). Removing such an owner's folder
 * then removes its types too: the host's file never names it.
 */
function declaredSelfTypedFolders(root: string): string[] {
    try {
        const declared = JSON.parse(
            readFileSync(join(root, "package.json"), "utf8"),
        )?.i18nSelfTypedFolders;
        return Array.isArray(declared) ? declared.filter((name) => typeof name === "string") : [];
    } catch {
        return [];
    }
}

/**
 * Where the host's generated key types go, from the host's own folder: the folder that
 * holds the bundle of its namespace, `translation`.
 */
export const GENERATED_TYPES_FILE = "i18n/translation-namespaces.generated.ts";

/**
 * The bundle folders an owner may have. `locales/` holds interface strings, whose keys the
 * code writes out (`t("shapes:toolbar.lineTool")`): key-checked and typed. `catalogs/` holds
 * data dictionaries, whose keys are only ever computed from data
 * (`` t(`mil-std-catalog:${localeKey}`) ``): completeness-checked, and typed as any string
 * key, since no type can check a computed key.
 */
const BUNDLE_FOLDERS = ["locales", "catalogs"] as const;

/**
 * Folder names that hold translation-looking files: a `.json` under one that is not
 * `locales/<language>/<namespace>.json` or `catalogs/<language>/<namespace>.json` is a bundle
 * in the wrong place, which no check would otherwise see.
 */
const BUNDLE_LIKE_FOLDERS = ["locale", "locales", "catalog", "catalogs", "translations"];

/** Folders never searched: dependencies, build output and dotfolders. */
const SKIPPED = new Set([
    "node_modules",
    "dist",
    "build",
    "coverage",
    "test-results",
    "playwright-report",
]);

/**
 * Test files, which no owner's key check reads: a test declares its own `t` and its own
 * stand-in types, and the extractor resolves a type by name across every file it reads, so
 * a test's declaration could become the one a real key is built from.
 */
const TEST_FILES = ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}", "**/test/**"];

/**
 * Every owner of translated strings under `root`, found by i18next's own layout: a bundle is
 * `<owner>/locales/<language>/<namespace>.json` (or under `catalogs/`), so the file name is
 * the namespace and the folder holding `locales/` is the owner. An owner's sources are the
 * `.ts`/`.tsx` files under its folder, less any nested owner's folder and its tests; each may
 * read `common` by prefix, and any namespace the root `package.json` declares shared; the
 * languages are every language folder any owner has, English
 * primary. The host is the owner of `translation`, and its generated key types go beside it
 * at {@link GENERATED_TYPES_FILE}.
 *
 * When no owner under `root` holds `common` — a plugin in its own repository — `@opencop/ui`'s
 * bundles are read from `root`'s `node_modules`, as a vocabulary-only owner; so is any other
 * namespace the root `package.json` declares shared that no owner under `root` holds, from
 * the installed `@opencop/*` package that ships it (`mil-std`, from `@opencop/mil-std-core`).
 *
 * Throws for a `.json` in a bundle-like folder (`locale/`, `locales/`, `catalog/`,
 * `catalogs/`, `translations/`) that is not in the layout — `locales/en.json`, say — since
 * nothing would check it, and for a namespace with bundles in two owners.
 */
export function discoverTranslations(root: string): TranslationConfig {
    const misplaced = findMisplaced(root);
    if (misplaced.length > 0)
        throw new Error(
            `Not in the bundle layout (<owner>/locales/<language>/<namespace>.json, or catalogs/): ${misplaced.join(", ")}`,
        );
    const found = findBundles(root, "");
    if (!found.some(({ namespace }) => namespace === SHARED_NAMESPACE))
        found.push(...findBundles(root, "node_modules/@opencop/ui", { vocabularyOnly: true }));
    if (found.length === 0) throw new Error(`No translation bundles under ${root}`);
    const declared = _.without(declaredSharedNamespaces(root), SHARED_NAMESPACE);
    const missing = declared.filter((name) => !found.some(({ namespace }) => namespace === name));
    if (missing.length > 0)
        for (const dir of installedOpencopPackages(root)) {
            const shipped = findBundles(root, `node_modules/@opencop/${dir}`, {
                vocabularyOnly: true,
            });
            found.push(...shipped.filter(({ namespace }) => missing.includes(namespace)));
        }
    const unheld = declared.filter((name) => !found.some(({ namespace }) => namespace === name));
    if (unheld.length > 0)
        throw new Error(
            `package.json declares shared namespaces no owner holds: ${unheld.join(", ")}`,
        );
    const shared = [SHARED_NAMESPACE, ...declared];
    const selfTyped = declaredSelfTypedFolders(root);

    const byFolder = _.groupBy(found, "owner");
    const folders = _.sortBy(Object.keys(byFolder));
    const owners: TranslationOwner[] = folders.map((folder) => {
        const bundles = byFolder[folder];
        const namespaces = _.uniqBy(bundles, "namespace");
        const nested = folders.filter(
            (other) => other !== folder && (folder === "" || other.startsWith(`${folder}/`)),
        );
        const uses = shared.filter(
            (name) => !namespaces.some(({ namespace }) => namespace === name),
        );
        return {
            name: ownerName(namespaces),
            bundles: Object.fromEntries(
                namespaces.map(({ namespace, kind }) => [
                    namespace,
                    within(folder, `${kind}/{{language}}/${namespace}.json`),
                ]),
            ),
            ...(!bundles[0].vocabularyOnly && {
                sources: [within(folder, "**/*.{ts,tsx}")],
            }),
            // Only an owner at the root holds dependencies and build output; every other owner's folder is source alone.
            ...(!bundles[0].vocabularyOnly && {
                ignore: [
                    ...(folder === "" ? [...SKIPPED].map((skipped) => `**/${skipped}/**`) : []),
                    ...nested.map((other) => `${other}/**`),
                    ...TEST_FILES.map((tests) => within(folder, tests)),
                ],
            }),
            ...(uses.length > 0 && { uses }),
            ...(!bundles[0].vocabularyOnly &&
                selfTyped.some((typed) => folder.startsWith(`${typed}/`)) &&
                !namespaces.some(({ namespace }) => namespace === HOST_NAMESPACE) && {
                    types: within(folder, GENERATED_TYPES_FILE),
                }),
            ...(namespaces.some(({ kind }) => kind === "catalogs") && {
                untyped: namespaces
                    .filter(({ kind }) => kind === "catalogs")
                    .map(({ namespace }) => namespace),
            }),
        };
    });

    const duplicate = _.find(
        _.groupBy(
            _.uniqWith(found, (a, b) => a.owner === b.owner && a.namespace === b.namespace),
            "namespace",
        ),
        (holders) => holders.length > 1,
    );
    if (duplicate)
        throw new Error(
            `Namespace "${duplicate[0].namespace}" has bundles in more than one owner: ${_.sortBy(duplicate.map(({ owner }) => owner)).join(", ")}`,
        );

    const languages = _.uniq(found.map(({ language }) => language));
    if (!languages.includes(PRIMARY_LOCALE))
        throw new Error(
            `No ${PRIMARY_LOCALE} bundle under ${root}; ${PRIMARY_LOCALE} is the primary language`,
        );
    const host = found.find(({ namespace }) => namespace === HOST_NAMESPACE);
    return {
        primaryLocale: PRIMARY_LOCALE,
        secondaryLocales: _.sortBy(languages.filter((language) => language !== PRIMARY_LOCALE)),
        owners,
        ...(host && { types: within(host.owner, GENERATED_TYPES_FILE) }),
    };
}

interface FoundBundle {
    /** The owner's folder, from `root`, with `/` separators. */
    readonly owner: string;
    readonly kind: (typeof BUNDLE_FOLDERS)[number];
    readonly language: string;
    readonly namespace: string;
    readonly vocabularyOnly: boolean;
}

/**
 * Whether a glob should skip `path`. Node's `globSync` passes a path from its `cwd` or, inside a
 * `**`, an entry's name alone, so every segment is checked.
 */
function skipped(path: string): boolean {
    return path
        .split(sep)
        .some((segment) => (segment.startsWith(".") && segment !== ".") || SKIPPED.has(segment));
}

/** Every bundle in the layout under `root`'s `base` folder (`""` for `root` itself), with its path from `root`. */
function findBundles(
    root: string,
    base: string,
    { vocabularyOnly = false }: { readonly vocabularyOnly?: boolean } = {},
): FoundBundle[] {
    // Searched from `base` itself, so a `node_modules` base still skips the `node_modules` inside it.
    const paths = globSync(
        BUNDLE_FOLDERS.map((folder) => `**/${folder}/*/*.json`),
        { cwd: join(root, base), exclude: skipped },
    );
    return paths.map((path) => {
        const parts = [...(base ? base.split("/") : []), ...path.split(sep)];
        const [kind, language, file] = parts.slice(-3);
        return {
            owner: parts.slice(0, -3).join("/"),
            kind: kind as FoundBundle["kind"],
            language,
            namespace: basename(file, ".json"),
            vocabularyOnly,
        };
    });
}

/** The folders of the `@opencop/*` packages installed under `root`, if any. */
function installedOpencopPackages(root: string): string[] {
    try {
        return readdirSync(join(root, "node_modules/@opencop"));
    } catch {
        return [];
    }
}

/** Every `.json` under a bundle-like folder in `root` that is not a bundle in the layout, from `root`. */
function findMisplaced(root: string): string[] {
    const paths = globSync(
        BUNDLE_LIKE_FOLDERS.map((folder) => `**/${folder}/**/*.json`),
        { cwd: root, exclude: skipped },
    );
    const inLayout = new RegExp(`(^|/)(${BUNDLE_FOLDERS.join("|")})/[^/]+/[^/]+\\.json$`);
    return _.sortBy(
        _.uniq(paths.map((path) => path.split(sep).join("/"))).filter(
            (path) => !inLayout.test(path),
        ),
    );
}

/** `path` inside `folder`, an owner's folder from the root (empty for the root itself). */
function within(folder: string, path: string): string {
    return folder ? `${folder}/${path}` : path;
}

/**
 * The name an owner is reported under: its interface namespaces — those under `locales/` — in
 * name order (`shapes`, `common, ui`), or its catalogs' when it has no other. A catalog is
 * data, not what the owner's code is named for.
 */
function ownerName(namespaces: readonly FoundBundle[]): string {
    const named = namespaces.filter(({ kind }) => kind === "locales");
    return _.sortBy((named.length > 0 ? named : namespaces).map(({ namespace }) => namespace)).join(
        ", ",
    );
}
