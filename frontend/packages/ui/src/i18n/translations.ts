// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import commonEn from "../locales/en/common.json";
import commonFr from "../locales/fr/common.json";
import commonTw from "../locales/tw/common.json";
import uiEn from "../locales/en/ui.json";
import uiFr from "../locales/fr/ui.json";
import uiTw from "../locales/tw/ui.json";

/**
 * The strings `@opencop/ui` owns, as translation namespaces.
 *
 * - `common` is shared vocabulary ("Save", "Cancel"): every owner may read it, as a
 *   `common:<key>`, so it is a contract — adding a key is free, renaming or removing one
 *   breaks whoever reads it.
 * - `ui` is this package's own components' strings. No other owner names a `ui:` key.
 *
 * Each is keyed by language and holds the whole bundle for each, as a plugin's are.
 */
export const uiTranslations = [
    { namespace: "common", resources: { en: commonEn, fr: commonFr, tw: commonTw } },
    { namespace: "ui", resources: { en: uiEn, fr: uiFr, tw: uiTw } },
] as const;
