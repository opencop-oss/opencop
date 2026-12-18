// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { get } from "lodash";
import { MIL_STD_OWN_LABEL_KEYS } from "@opencop/mil-std-core/editor";
import { milStdTranslations } from "@opencop/mil-std-core/translations";
import { Catalog } from "./core";
import interfaceEn from "./locales/en/mil-symbols.json";
import interfaceFr from "./locales/fr/mil-symbols.json";
import interfaceTw from "./locales/tw/mil-symbols.json";

const interfaces = { en: interfaceEn, fr: interfaceFr, tw: interfaceTw } as const;
const catalog = milStdTranslations.find(
    ({ namespace }) => namespace === "mil-std-catalog",
)!.resources;
const locales = ["en", "fr", "tw"] as const;

function collectLocaleKeys(value: unknown, keys: Set<string>): void {
    if (Array.isArray(value)) {
        value.forEach((entry) => collectLocaleKeys(entry, keys));
        return;
    }

    if (!value || typeof value !== "object") return;

    const record = value as Record<string, unknown>;
    if (typeof record.localeKey === "string") keys.add(record.localeKey);
    Object.values(record).forEach((entry) => collectLocaleKeys(entry, keys));
}

function activeCatalogLocaleKeys(): string[] {
    const keys = new Set<string>();
    collectLocaleKeys(Catalog.AMPLIFIERS.record, keys);
    // Every standard's Symbol tool catalog: a deployment may pick any of them.
    for (const standard of ["10", "11", "15", "16"] as const) {
        collectLocaleKeys(Catalog.symbolSets(standard).record, keys);
    }
    return [...keys].sort();
}

/**
 * The catalog's keys are only ever computed from `localeKey`s, so neither the key check nor
 * the types can see them; this proves each label the Symbol tool's catalog reads exists in the
 * MIL-STD catalog. That every language has the same keys, none of them empty, is the shared
 * completeness check's (`npm run i18n:completeness`).
 */
describe("the Symbol tool's catalog labels", () => {
    it.each(locales)("are all in the MIL-STD catalog in %s", (locale) => {
        const missing = activeCatalogLocaleKeys().filter((key) => !(key in catalog[locale]));
        expect(missing).toEqual([]);
    });

    // The MIL-STD catalog is open, so it holds only labels this open plugin shows; a label
    // only another plugin reads belongs in that plugin's own catalog.
    it("are the only labels the MIL-STD catalog holds", () => {
        const read = new Set(activeCatalogLocaleKeys());
        expect(Object.keys(catalog.en).filter((key) => !read.has(key))).toEqual([]);
    });
});

describe("the labels the shared editor reads from this plugin's namespace", () => {
    it.each(locales)("are all in the %s bundle", (locale) => {
        const missing = MIL_STD_OWN_LABEL_KEYS.filter(
            (key) => typeof get(interfaces[locale], key) !== "string",
        );
        expect(missing).toEqual([]);
    });
});
