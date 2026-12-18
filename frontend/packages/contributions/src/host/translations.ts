// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { TranslationContribution } from "../translation.ts";
import { validateTranslationIds, validateTranslationNamespace } from "../validation/index.ts";
import { refuseProblems } from "./refusal.ts";

/** The i18n instance a host's translation registry adds every owner's namespaces to. */
export interface TranslationTarget {
    addResourceBundle(
        language: string,
        namespace: string,
        resources: object,
        deep: boolean,
        overwrite: boolean,
    ): unknown;
    removeResourceBundle(language: string, namespace: string): unknown;
}

/**
 * Where every owner's strings enter a host's i18n instance — the host app's own
 * `translation`, `@opencop/ui`'s `common` and `ui`, and each plugin's namespace — so they
 * are added and removed by one piece of code. One instance per host.
 */
export interface TranslationRegistry {
    /**
     * Add `contribution`'s bundle for `owner`, in each of its languages. Its ids are checked
     * before anything is added, since i18next stores by them: the namespace's alphabet
     * (`translations.namespace-invalid`), each language tag (`translations.language-invalid`)
     * and an `en` bundle (`translations.primary-language-missing`). A namespace has one
     * registration: one any registration holds is refused (`translations.namespace-held`),
     * the same owner's included, so none can overwrite another's strings or take them with it
     * when removed. The returned function removes the namespace in each language and releases
     * it while this registration holds it, and otherwise does nothing.
     *
     * Register a bundle before anything that reads its keys renders. A mounted component does
     * not re-render when a bundle is added or removed — react-i18next binds only to language
     * changes by default — so one that rendered first keeps showing raw keys until something
     * else re-renders it. Each owner registers its bundle before its other contributions.
     */
    register(contribution: TranslationContribution, owner: string): () => void;
    /** The owner holding `namespace`, if any. */
    holderOf(namespace: string): string | undefined;
    /** The namespaces held now, sorted. */
    held(): readonly string[];
}

export function createTranslationRegistry({
    i18n,
}: {
    readonly i18n: TranslationTarget;
}): TranslationRegistry {
    const holders = new Map<string, { readonly owner: string }>();
    return {
        register(contribution, owner) {
            const { namespace, resources } = contribution;
            refuseProblems("translation", [
                ...validateTranslationIds(contribution),
                ...validateTranslationNamespace(namespace, holders.get(namespace)?.owner),
            ]);
            const languages = Object.keys(resources);
            const added: string[] = [];
            // The namespace is claimed only once every bundle is in: a throw part-way leaves
            // nothing added and nothing held, since the caller gets no disposer to release it.
            try {
                // `deep: false` — a whole per-language bundle needs no deep merge.
                for (const language of languages) {
                    i18n.addResourceBundle(language, namespace, resources[language], false, false);
                    added.push(language);
                }
            } catch (error) {
                for (const language of added) i18n.removeResourceBundle(language, namespace);
                throw error;
            }
            const holding = { owner };
            holders.set(namespace, holding);
            return () => {
                if (holders.get(namespace) !== holding) return;
                holders.delete(namespace);
                for (const language of languages) i18n.removeResourceBundle(language, namespace);
            };
        },
        holderOf: (namespace) => holders.get(namespace)?.owner,
        held: () => [...holders.keys()].sort(),
    };
}
