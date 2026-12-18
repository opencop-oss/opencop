// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { isPlainObject, sortBy } from "lodash";

/**
 * One owner's i18next resources — the host's, a shared package's or a plugin's — as one
 * namespace.
 *
 * A namespace rather than keys merged into the host's `translation` bundle: an owner
 * whose namespace no other owner registers cannot collide with anyone's keys, and
 * removing it removes exactly its own strings. Consumers reach them the normal way, by a key
 * that names the namespace (`<namespace>:<key>`).
 *
 * `resources` is keyed by language code and holds the whole bundle for each, which
 * matches how the host loads its own: no async path during `install`, and switching
 * language needs no fetch.
 */
export interface TranslationContribution {
    readonly namespace: string;
    readonly resources: Readonly<Record<string, object>>;
}

/** A bundle file's default export: one JSON object, the namespace's strings in one language. */
const isBundle = (value: unknown): value is object => isPlainObject(value);

/** A bundle file's path: `…/locales/<language>/<namespace>.json`, or under `catalogs/`. */
const BUNDLE_PATH = /(?:^|\/)(?:locales|catalogs)\/([^/]+)\/([^/]+)\.json$/;

/**
 * An owner's translation bundles, from its bundle files as `import.meta.glob` hands them
 * over, eagerly and as their default export:
 *
 * ```ts
 * import.meta.glob(["./locales/*\/*.json", "./catalogs/*\/*.json"], { eager: true, import: "default" })
 * ```
 *
 * Each path is `locales/<language>/<namespace>.json` (or under `catalogs/`), i18next's own
 * layout and the one the translation checker discovers, so the file name is the namespace and
 * no install writes it by hand. One {@link TranslationContribution} per namespace, in name
 * order. No files throws — a glob that matched nothing would register no strings and leave
 * every key raw — and so do a path outside that layout, a file that is no JSON object, and a
 * namespace given twice in one language, which would otherwise keep whichever came last.
 */
export function translationsFrom(
    files: Readonly<Record<string, unknown>>,
): TranslationContribution[] {
    if (Object.keys(files).length === 0)
        throw new Error(
            "No translation bundles were given: expected files at locales/<language>/<namespace>.json — does the glob match them?",
        );
    const byNamespace = new Map<string, Record<string, object>>();
    for (const [path, bundle] of Object.entries(files)) {
        const match = BUNDLE_PATH.exec(path);
        if (!match)
            throw new Error(
                `${path} is not a translation bundle: expected locales/<language>/<namespace>.json`,
            );
        const [, language, namespace] = match;
        if (!isBundle(bundle))
            throw new Error(`${path} is not a translation bundle: its default export is no object`);
        const resources = byNamespace.get(namespace) ?? {};
        if (language in resources)
            throw new Error(
                `${path} repeats ${namespace} in ${language}: a namespace is under locales/ or catalogs/, not both`,
            );
        resources[language] = bundle;
        byNamespace.set(namespace, resources);
    }
    return sortBy([...byNamespace], 0).map(([namespace, resources]) => ({ namespace, resources }));
}
