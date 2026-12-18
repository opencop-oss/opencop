// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import catalogEn from "./catalogs/en/mil-std-catalog.json";
import catalogFr from "./catalogs/fr/mil-std-catalog.json";
import catalogTw from "./catalogs/tw/mil-std-catalog.json";
import milStdEn from "./locales/en/mil-std.json";
import milStdFr from "./locales/fr/mil-std.json";
import milStdTw from "./locales/tw/mil-std.json";

/**
 * The strings of the MIL-STD family, as translation namespaces the host registers once,
 * through `createHost`'s `translations` option.
 *
 * - `mil-std` is interface strings: the editor panel's controls, the history labels that do
 *   not name a subject, the catalog browsers' match checkboxes. Every owner may read it as
 *   `mil-std:<key>`.
 * - `mil-std-catalog` is the library-derived catalog labels the open MIL-STD plugins show,
 *   read by computed key with `catalogLabel`. A label no open plugin shows is in its
 *   plugin's own catalog, so this open namespace never carries it.
 *
 * Each plugin keeps its own namespaces beside these: one for the interface strings it alone
 * uses and, when it shows catalog labels no open plugin shows, a catalog for them. Both of the
 * namespaces here are keyed by language and hold the whole bundle for each, as a plugin's are.
 */
export const milStdTranslations = [
    { namespace: "mil-std", resources: { en: milStdEn, fr: milStdFr, tw: milStdTw } },
    {
        namespace: "mil-std-catalog",
        resources: { en: catalogEn, fr: catalogFr, tw: catalogTw },
    },
] as const;
