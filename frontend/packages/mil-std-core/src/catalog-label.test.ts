// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import i18next from "i18next";
import { describe, expect, it } from "vitest";
import { catalogLabel } from "./catalog-label.ts";
import { milStdTranslations } from "./translations.ts";

/** An i18n instance holding only the MIL-STD namespaces, as the host registers them. */
async function instance(language: string) {
    const i18n = i18next.createInstance();
    await i18n.init({ lng: language, fallbackLng: "en", resources: {} });
    for (const { namespace, resources } of milStdTranslations)
        for (const [lng, bundle] of Object.entries(resources))
            i18n.addResourceBundle(lng, namespace, bundle);
    return i18n;
}

describe("catalogLabel", () => {
    it("reads a symbol's label, and a label the plugins share, in the operator's language", async () => {
        const fr = await instance("fr");

        expect(catalogLabel("activities", "fallback", fr.t)).toBe("Activités");
        expect(catalogLabel("actionPointGeneral", "fallback", fr.t)).toBe(
            "Point d'Action (Général)",
        );
    });

    it("falls back to the given text for a key the catalog lacks", async () => {
        const en = await instance("en");

        expect(catalogLabel("no-such-label", "Given text", en.t)).toBe("Given text");
    });
});
