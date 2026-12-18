// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { TFunction } from "i18next";

/**
 * A MIL-STD catalog label in the operator's language, or `fallback` when the catalog has none.
 * The catalog (`mil-std-catalog`) holds the open MIL-STD catalog labels; its keys are generated
 * from the labels and only ever computed, so the namespace is untyped, and each plugin's catalog
 * test proves the keys it reads exist in every language.
 */
export function catalogLabel(localeKey: string, fallback: string, t: TFunction): string {
    return t(`mil-std-catalog:${localeKey}`, { defaultValue: fallback });
}
