// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Rules over translation bundles alone — no i18next instance, no files: the leaves a bundle
 * holds, and where one locale's bundle falls short of the primary's. This file imports
 * nothing, so the checker in `packages/plugin-sdk/src/check/` runs it under plain Node.
 */

/** One namespace's strings in one language, nested as i18next holds them. */
export type TranslationBundle = Readonly<Record<string, unknown>>;

/** A string a locale lacks, or holds empty. */
export interface BundleGap {
    readonly locale: string;
    /** The leaf's dotted path, plural suffix kept (`panel.count_one`). */
    readonly key: string;
    readonly reason: "missing" | "empty";
}

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

/** Every leaf of `bundle` by its dotted path. */
export function bundleLeaves(bundle: TranslationBundle): Map<string, unknown> {
    const leaves = new Map<string, unknown>();
    const walk = (node: TranslationBundle, prefix: string) => {
        for (const [key, value] of Object.entries(node)) {
            const path = prefix ? `${prefix}.${key}` : key;
            if (value !== null && typeof value === "object") walk(value as TranslationBundle, path);
            else leaves.set(path, value);
        }
    };
    walk(bundle, "");
    return leaves;
}

/**
 * The leaf paths, each plural form folded to its base key (`count_one` and `count_many`
 * to `count`) when the bundle also has the `_other` form. Languages need different plural
 * forms — French adds `_many` — so locales are compared by base key; whether each locale
 * has the forms its own plural rules need is the extractor's check, which knows which
 * keys are used with a count.
 */
function foldedKeys(leaves: ReadonlyMap<string, unknown>): Map<string, string> {
    const folded = new Map<string, string>();
    for (const key of leaves.keys()) {
        const base = key.replace(PLURAL_SUFFIX, "");
        folded.set(base !== key && leaves.has(`${base}_other`) ? base : key, key);
    }
    return folded;
}

/**
 * Where an owner's bundles for one namespace fall short: a key the primary locale has
 * that a secondary lacks, and an empty string in any locale, the primary included.
 *
 * A secondary may hold keys the primary lacks. Text whose English comes from elsewhere —
 * labels the server sends, say — is translated only into the other locales, and an extra
 * key cannot put a raw key or untranslated text on screen.
 */
export function findBundleGaps(
    primaryLocale: string,
    bundles: Readonly<Record<string, TranslationBundle>>,
): BundleGap[] {
    const gaps: BundleGap[] = [];
    const leavesByLocale = Object.entries(bundles).map(
        ([locale, bundle]) => [locale, bundleLeaves(bundle)] as const,
    );
    const primary = foldedKeys(bundleLeaves(bundles[primaryLocale] ?? {}));
    for (const [locale, leaves] of leavesByLocale) {
        for (const [key, value] of leaves)
            if (value === "") gaps.push({ locale, key, reason: "empty" });
        if (locale === primaryLocale) continue;
        const own = foldedKeys(leaves);
        for (const [base, key] of primary)
            if (!own.has(base)) gaps.push({ locale, key, reason: "missing" });
    }
    return gaps;
}
