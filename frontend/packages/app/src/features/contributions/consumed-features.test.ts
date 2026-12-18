// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import type { ConsumedFeatureDeclaration } from "@opencop/contributions";
import { i18n } from "~/i18n/instance";
import { withTranslations } from "~/test/plugins";
import { watchboxTranslations } from "~/plugins/watchbox/watchbox-translations";
import { NATIVE_CONSUMED_FEATURES } from "./consumed-features";

// Each subject's namespace, as the app installs it at start.
withTranslations(watchboxTranslations, "opencop.watchbox");

describe("NATIVE_CONSUMED_FEATURES", () => {
    it.each(NATIVE_CONSUMED_FEATURES.map((feature) => [feature.id, feature] as const))(
        "%s declares copy keys that resolve",
        (_, feature) => {
            const declared: ConsumedFeatureDeclaration = feature;
            const keys = [declared.labelKey, declared.descriptionKey];
            if (declared.turnOffConsequenceKey) keys.push(declared.turnOffConsequenceKey);

            for (const key of keys) expect(i18n.exists(key), key).toBe(true);
        },
    );
});
