// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { TFunction } from "i18next";
import { LegacyC } from "../../core";

/** `LegacyC.STANDARD_IDENTITIES`' `localeKey` → this plugin's label key, written out
 *  so the key types check each one. Suspect and Hostile carry their 2525C alias too. Every
 *  identity the picker offers — all but Pending — has one. */
export const LABEL_KEYS = {
    unknown: "mil-symbols:symbolWizard.identityUnknown",
    assumedFriend: "mil-symbols:symbolWizard.identityAssumedFriend",
    friend: "mil-symbols:symbolWizard.identityFriend",
    neutral: "mil-symbols:symbolWizard.identityNeutral",
    suspect: "mil-symbols:symbolWizard.identitySuspectJoker",
    hostile: "mil-symbols:symbolWizard.identityHostileFaker",
} as const;

export const hasLabelKey = (localeKey: string): localeKey is keyof typeof LABEL_KEYS =>
    Object.hasOwn(LABEL_KEYS, localeKey);

/** The identities the pickers offer: every one but Pending. */
export const PICKABLE_IDENTITIES = LegacyC.STANDARD_IDENTITIES.filter(({ code }) => code !== "0");

/** An identity's name in the operator's language, or the catalog's English name without a key. */
export function identityLabel(
    { localeKey, label }: { localeKey: string; label: string },
    t: TFunction,
): string {
    return hasLabelKey(localeKey) ? t(LABEL_KEYS[localeKey]) : label;
}
