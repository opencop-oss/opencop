// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";

/**
 * The app's key types as the generated declaration (`npm run i18n:types`) leaves them. This
 * file sits outside every owner's sources, so the key check never reads its deliberate
 * mistakes as calls.
 */
describe("the generated key types", () => {
    // Never run: each `@ts-expect-error` must stay an error, or typecheck fails.
    function keys(t: TFunction) {
        t("mil-symbols:symbolWizard.standardIdentity");
        t("textbox:toolbar.textbox");
        t("mil-std-catalog:anyComputedKey");
        // @ts-expect-error A misspelt plugin key.
        t("mil-symbols:symbolWizard.standardIdentityy");
        // @ts-expect-error A plugin key without its namespace reads the host's bundle.
        t("symbolWizard.standardIdentity");
        t("common:save");
        // @ts-expect-error A misspelt shared-vocabulary key.
        t("common:savee");
        // @ts-expect-error A `common` key without its namespace reads the host's bundle.
        t("save");
        // @ts-expect-error A `ui` key without its namespace reads the host's bundle.
        t("filter.negate");
    }

    it("are checked at compile time", () => {
        expect(keys).toBeTypeOf("function");
    });
});
