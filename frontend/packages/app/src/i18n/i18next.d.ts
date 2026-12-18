// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import "i18next";
import type {
    GeneratedNamespaceNames,
    GeneratedNamespaces,
} from "./translation-namespaces.generated";
import en from "../locales/en/translation.json";

type UnionToIntersection<U> = (U extends unknown ? (union: U) => void : never) extends (
    intersection: infer I,
) => void
    ? I
    : never;
type LastOf<U> =
    UnionToIntersection<U extends unknown ? () => U : never> extends () => infer R ? R : never;
/** A tuple of a union's members, in no particular order: `defaultNS` must be a tuple. */
type UnionToTuple<U, L = LastOf<U>> = [U] extends [never]
    ? []
    : [...UnionToTuple<Exclude<U, L>>, L];

declare global {
    /**
     * The key shapes of the owners that type themselves — each plugin under `plugins/` adds its
     * namespaces here from its own generated file (`npm run i18n:types`), so this host names no
     * plugin and a tree without a plugin's folder has no trace of its namespaces.
     */
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- filled by declaration merging
    interface OpencopTranslationNamespaces {}
}

declare module "i18next" {
    interface CustomTypeOptions {
        /**
         * Typed as every namespace, so one `t` — `useTranslation()`, with no namespace — takes
         * a key in any of them by prefix (`ui:filter.negate`, `common:save`), and its bare keys
         * are the host's. At run time the default stays a single namespace, `translation`: more
         * than one there would resolve a bare key from whichever of them holds it.
         */
        defaultNS: [
            "translation",
            ...GeneratedNamespaceNames,
            ...UnionToTuple<keyof OpencopTranslationNamespaces & string>,
        ];
        /**
         * The host's bundle, typed from the bundle itself, and every other owner's namespaces —
         * `@opencop/ui`'s `common` and `ui`, `contributions` and the natives generated into the
         * host's file, each plugin's into its own (`npm run i18n:types`), so the host imports
         * no plugin.
         */
        resources: { translation: typeof en } & GeneratedNamespaces & OpencopTranslationNamespaces;
        returnNull: false;
    }
}
