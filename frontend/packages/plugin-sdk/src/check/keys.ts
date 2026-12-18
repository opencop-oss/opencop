// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { findKeys, getTranslations, type I18nextToolkitConfig, type Logger } from "i18next-cli";
import _ from "lodash"; // default import: plain Node runs this file, and lodash is CommonJS
import {
    bundlePath,
    HOST_NAMESPACE,
    localesOf,
    type TranslationConfig,
    type TranslationOwner,
} from "./config.ts";
import { bundleLeaves } from "./translation-bundles.ts";

/**
 * A key an owner's code uses that no bundle it may read holds, or that it may not name at all;
 * or a warning that the keys found may be wrong.
 */
export type KeyProblem =
    | {
          readonly reason: "missing";
          readonly namespace: string;
          readonly key: string;
          readonly locale: string;
          /** The bundle that lacks it, from the config's directory. */
          readonly bundle: string;
      }
    | {
          readonly reason: "namespace-not-allowed";
          readonly namespace: string;
          readonly key: string;
      }
    | {
          /**
           * The extractor could not read the owner's code as it should — a type it had to
           * guess between same-named declarations, say — so keys it built may be wrong. It
           * names no key.
           */
          readonly reason: "extractor-warning";
          readonly message: string;
      };

export interface KeyCheckResult {
    readonly problems: readonly KeyProblem[];
    /** Bundles written, from the config's directory; empty unless the check ran with `write`. */
    readonly written: readonly string[];
}

const INDENTATION = 4;

/**
 * Each namespace `owner`'s code may name, to its bundle template: the ones it owns and
 * the ones it uses, looked up in the owner that holds each.
 */
function readableBundles(config: TranslationConfig, owner: TranslationOwner): Map<string, string> {
    const readable = new Map(Object.entries(owner.bundles));
    for (const namespace of owner.uses ?? []) {
        const holder = config.owners.find((other) => namespace in other.bundles);
        if (!holder)
            throw new Error(`${owner.name} uses namespace "${namespace}", which no owner holds`);
        readable.set(namespace, holder.bundles[namespace]);
    }
    return readable;
}

/**
 * The keys `owner`'s code uses, checked against the bundles it may read. The extractor runs
 * over its sources with the host's namespace as the default, as i18next does, so an unprefixed
 * key outside the host is reported as a namespace it may not use. Comments and tests are not
 * read.
 *
 * A computed key is checked when the extractor can list the values its varying part may take
 * — an `as const` array, a string-literal union — from the owner's own sources; any other is
 * skipped. The extractor finds a type by name, and reports a guess only between two
 * declarations it reads, so a type behind an import it cannot follow may still resolve to the
 * wrong one without a warning: a computed key's type is declared in the owner and imported by
 * a relative path.
 *
 * Anything the extractor warns about, or a file it could not read, is a problem, since keys it
 * found after that may be wrong; the check then writes no bundle. Otherwise, with `write`,
 * missing keys are added to those bundles with empty values, as `i18next-cli extract` adds
 * them; a namespace the owner may not name is never written.
 */
export async function checkOwnerKeys(
    config: TranslationConfig,
    owner: TranslationOwner,
    { root, write = false }: { readonly root: string; readonly write?: boolean },
): Promise<KeyCheckResult> {
    if (!owner.sources?.length) return { problems: [], written: [] };
    const readable = readableBundles(config, owner);
    const warnings: string[] = [];
    const logger: Logger = {
        info: _.noop,
        warn: (message) => warnings.push(message.trim()),
        error: (message) => warnings.push(String(message).trim()),
    };
    // The extractor asks for namespace `*` to glob for namespace files already on disk, and
    // reads each one's basename as a namespace — which would make a plugin's `en.json`
    // namespace `en`. A path under a folder that does not exist matches nothing, so only
    // the namespaces the code names are processed; a namespace the owner may not read
    // resolves there too, and reads as empty.
    const nowhere = join(root, "node_modules", ".i18n-check-nowhere");
    const extractConfig = {
        locales: localesOf(config),
        extract: {
            input: owner.sources.map((glob) => join(root, glob)),
            ignore: (owner.ignore ?? []).map((glob) => join(root, glob)),
            output: (language: string, namespace?: string) => {
                const template = namespace === undefined ? undefined : readable.get(namespace);
                return template
                    ? resolve(root, bundlePath(template, language))
                    : join(nowhere, language, `${namespace}.json`);
            },
            defaultNS: HOST_NAMESPACE,
            keySeparator: ".",
            nsSeparator: ":",
            functions: ["t", "*.t"],
            // A `<Trans>` `i18nKey` is checked as a `t()` key is.
            transComponents: ["Trans"],
            useTranslationNames: ["useTranslation"],
            primaryLanguage: config.primaryLocale,
            secondaryLanguages: [...config.secondaryLocales],
            defaultValue: "",
            sort: true,
            indentation: INDENTATION,
            // Keys reach `t` through data too (a route's `subtitleKey`, a status table),
            // which the extractor cannot see, so an unused-looking key is not removed.
            removeUnusedKeys: false,
            // A `t()` call in a comment is an example, not a key.
            extractFromComments: false,
            warnOnAmbiguousTypes: "warn",
        },
    } satisfies I18nextToolkitConfig;
    const fileErrors: string[] = [];
    const { allKeys, objectKeys, keepPatterns } = await findKeys(extractConfig, logger, fileErrors);
    const results = await getTranslations(allKeys, objectKeys, extractConfig, {
        logger,
        keepPatterns,
    });

    // The pre-scan logs only which file failed; its reason is in `fileErrors`.
    const reasons = fileErrors.filter(
        (error) => !warnings.some((warning) => warning.includes(error)),
    );
    const problems: KeyProblem[] = [...warnings, ...reasons].map((message) => ({
        reason: "extractor-warning",
        message,
    }));
    // Keys found after a warning may be wrong, so none is written into a bundle.
    const writable = write && problems.length === 0;
    const written: string[] = [];
    for (const result of results) {
        const namespace = result.namespace ?? HOST_NAMESPACE;
        const existing = bundleLeaves(result.existingTranslations);
        const added = [...bundleLeaves(result.newTranslations).keys()].filter(
            (key) => !existing.has(key),
        );
        const template = readable.get(namespace);
        if (!template) {
            if (result.locale === config.primaryLocale)
                for (const key of added)
                    problems.push({ reason: "namespace-not-allowed", namespace, key });
            continue;
        }
        const bundle = bundlePath(template, result.locale);
        if (writable && result.updated) {
            await mkdir(dirname(result.path), { recursive: true });
            await writeFile(
                result.path,
                `${JSON.stringify(result.newTranslations, null, INDENTATION)}\n`,
            );
            written.push(bundle);
        } else {
            for (const key of added)
                problems.push({ reason: "missing", namespace, key, locale: result.locale, bundle });
        }
    }
    return { problems, written };
}
