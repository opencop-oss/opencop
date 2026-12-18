// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import i18next, { type Resource } from "i18next";
import type { TranslationContribution } from "../translation.ts";

/**
 * What a rule needs from the host that a contribution cannot say about itself.
 */
export interface ValidationEnvironment {
    /**
     * Whether a translation key (`namespace:key`, or a key in the default namespace) names a
     * string. A key naming a subtree does not: as a label it renders i18next's "returned an
     * object" message.
     */
    readonly translationExists: (key: string) => boolean;
    /** The owner holding a translation namespace, if any. Omitted: none is held. */
    readonly namespaceHolder?: (namespace: string) => string | undefined;
    /**
     * The owner a legacy element type name (`LEGACY_TYPE_NAMES` in `@opencop/elements`) is
     * assigned to, if any. Omitted: no owner may register one.
     */
    readonly legacyTypeOwner?: (type: string) => string | undefined;
}

/**
 * The language every owner's bundle carries and every host falls back to. A key resolves when
 * it names a string here: then it renders in every language, translated or not, and whether
 * it resolves does not depend on the language the user has chosen.
 */
export const PRIMARY_LANGUAGE = "en";

/** What a string-only key lookup reads from an i18n instance. */
export interface TranslationLookup {
    getResource(language: string, namespace: string, key: string): unknown;
}

/** Whether `key` names a string in `i18n` in {@link PRIMARY_LANGUAGE}. */
export function namesAString(i18n: TranslationLookup, key: string): boolean {
    const [namespace, path] = namespaced(key);
    return typeof i18n.getResource(PRIMARY_LANGUAGE, namespace, path) === "string";
}

/**
 * `translations` as i18next resources: by language, then namespace. A bundle with no
 * resources contributes nothing — a problem its own rule reports.
 */
function toI18nResources(translations: readonly TranslationContribution[]): Resource {
    const resources: Record<string, Record<string, object>> = {};
    for (const { namespace, resources: byLanguage } of translations)
        for (const [language, bundle] of Object.entries(byLanguage ?? {}))
            (resources[language] ??= {})[namespace] = bundle;
    return resources as Resource;
}

/**
 * The host's default namespace: an unprefixed key reads from it, so it is in no contributed
 * bundle unless one is this.
 */
export const HOST_NAMESPACE = "translation";

/**
 * `environment`, without the strings of the namespaces `owner` holds. A replacement for a
 * running plugin is validated while that one is still registered, and unloads it before it
 * registers, so only the bundles it ships may count.
 */
export function withoutOwnNamespaces(
    environment: ValidationEnvironment,
    owner: string,
): ValidationEnvironment {
    const { namespaceHolder } = environment;
    if (!namespaceHolder) return environment;
    return {
        ...environment,
        translationExists: (key) =>
            namespaceHolder(namespaced(key)[0]) !== owner && environment.translationExists(key),
    };
}

/**
 * `environment`, with `translations` counted as already registered. A plugin's
 * contributions are validated before any of them register, so its own label keys
 * resolve only against the bundles it contributes alongside them: a key resolves if
 * they hold a string for it in {@link PRIMARY_LANGUAGE}, as on the host. A key naming a
 * subtree does not — as a label it renders i18next's "returned an object" message.
 */
export function withContributedTranslations(
    environment: ValidationEnvironment,
    translations: readonly TranslationContribution[] = [],
): ValidationEnvironment {
    if (translations.length === 0) return environment;
    const probe = i18next.createInstance();
    void probe.init({
        lng: PRIMARY_LANGUAGE,
        fallbackLng: false,
        ns: translations.map(({ namespace }) => namespace),
        defaultNS: HOST_NAMESPACE,
        resources: toI18nResources(translations),
        initAsync: false,
    });
    return {
        ...environment,
        translationExists: (key) => environment.translationExists(key) || namesAString(probe, key),
    };
}

/**
 * `key` as `[namespace, path]`: the first `:` separates the namespace; an unprefixed key is in
 * the default namespace.
 */
function namespaced(key: string): [string, string] {
    const separator = key.indexOf(":");
    return separator > 0
        ? [key.slice(0, separator), key.slice(separator + 1)]
        : [HOST_NAMESPACE, key];
}
