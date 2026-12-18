// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { milStdTranslations } from "./translations.ts";

/** Every leaf key path, sorted, with i18next's plural suffix removed. */
function leafKeys(value: unknown, path = "", out = new Set<string>()): string[] {
    if (value && typeof value === "object") {
        for (const [key, child] of Object.entries(value)) {
            leafKeys(child, path ? `${path}.${key}` : key, out);
        }
    } else {
        out.add(path.replace(/_(zero|one|two|few|many|other)$/, ""));
    }
    return [...out].sort();
}

describe.each(milStdTranslations)("the $namespace namespace", ({ resources }) => {
    it.each(["fr", "tw"] as const)("has exactly en's leaf keys in %s", (locale) => {
        expect(leafKeys(resources[locale])).toEqual(leafKeys(resources.en));
    });

    it.each(["en", "fr", "tw"] as const)("leaves no value empty in %s", (locale) => {
        const values = Object.values(resources[locale]).flatMap((value) =>
            typeof value === "string" ? [value] : Object.values(value),
        );
        expect(values.filter((value) => String(value).trim() === "")).toEqual([]);
    });
});
