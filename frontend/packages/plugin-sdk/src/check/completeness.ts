// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { bundlePath, localesOf, type TranslationConfig, type TranslationOwner } from "./config.ts";
import { findBundleGaps, type BundleGap, type TranslationBundle } from "./translation-bundles.ts";

/**
 * A bundle file that is not there or is not valid JSON, or a string one of an owner's bundles
 * lacks or holds empty.
 */
export type CompletenessProblem =
    | {
          readonly reason: "file-missing" | "file-invalid";
          readonly namespace: string;
          readonly bundle: string;
      }
    | (BundleGap & { readonly namespace: string; readonly bundle: string });

/** Every gap in `owner`'s bundles, in every locale `config` covers. */
export async function checkOwnerCompleteness(
    config: TranslationConfig,
    owner: TranslationOwner,
    { root }: { readonly root: string },
): Promise<CompletenessProblem[]> {
    const problems: CompletenessProblem[] = [];
    for (const [namespace, template] of Object.entries(owner.bundles)) {
        const bundles: Record<string, TranslationBundle> = {};
        for (const locale of localesOf(config)) {
            const bundle = bundlePath(template, locale);
            try {
                bundles[locale] = JSON.parse(await readFile(resolve(root, bundle), "utf8"));
            } catch (error) {
                if (error instanceof SyntaxError)
                    problems.push({ reason: "file-invalid", namespace, bundle });
                else if ((error as NodeJS.ErrnoException).code === "ENOENT")
                    problems.push({ reason: "file-missing", namespace, bundle });
                else throw error;
            }
        }
        for (const gap of findBundleGaps(config.primaryLocale, bundles))
            problems.push({ ...gap, namespace, bundle: bundlePath(template, gap.locale) });
    }
    return problems;
}
