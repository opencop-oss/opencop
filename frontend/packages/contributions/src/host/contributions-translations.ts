// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import en from "../locales/en/contributions.json";
import fr from "../locales/fr/contributions.json";
import tw from "../locales/tw/contributions.json";

/**
 * The strings this package owns: the labels of the element properties the host declares as
 * filter fields, keyed by the property (`element.kind`) rather than by the filter, since the
 * label is the property's name wherever it is shown.
 */
export const contributionsTranslations = {
    namespace: "contributions",
    resources: { en, fr, tw },
} as const;
