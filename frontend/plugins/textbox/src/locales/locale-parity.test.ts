// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import en from "./en/textbox.json";
import fr from "./fr/textbox.json";
import tw from "./tw/textbox.json";

/**
 * A missing key renders as the raw key string. `npm run i18n:completeness` reports it
 * across every owner; this test keeps the plugin's own suite failing on it too.
 */
function keyPaths(bundle: object, prefix = ""): string[] {
    return Object.entries(bundle)
        .flatMap(([key, value]) =>
            value && typeof value === "object"
                ? keyPaths(value as object, `${prefix}${key}.`)
                : [`${prefix}${key}`],
        )
        .sort();
}

describe("textbox locales", () => {
    it.each([
        ["fr", fr],
        ["tw", tw],
    ])("%s has exactly en's keys", (_language, bundle) => {
        expect(keyPaths(bundle)).toEqual(keyPaths(en));
    });

    it("leaves no value empty", () => {
        for (const [language, bundle] of [
            ["en", en],
            ["fr", fr],
            ["tw", tw],
        ] as const) {
            const blanks = JSON.stringify(bundle).match(/""/g);
            expect(blanks, `${language} has an untranslated value`).toBeNull();
        }
    });
});
