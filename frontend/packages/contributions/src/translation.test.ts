// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { translationsFrom } from "./translation.ts";

describe("translationsFrom", () => {
    it("names each namespace from its file and gathers its languages, catalogs included", () => {
        const en = { title: "Title" };
        const fr = { title: "Titre" };
        const data = { a: "A" };

        expect(
            translationsFrom({
                "./locales/fr/plug.json": fr,
                "./catalogs/en/plug-data.json": data,
                "./locales/en/plug.json": en,
            }),
        ).toEqual([
            { namespace: "plug", resources: { en, fr } },
            { namespace: "plug-data", resources: { en: data } },
        ]);
    });

    it("refuses no files, which a glob that matched nothing hands over", () => {
        expect(() => translationsFrom({})).toThrow("No translation bundles were given");
    });

    it("refuses a file outside the bundle layout", () => {
        expect(() => translationsFrom({ "./locales/en.json": {} })).toThrow(
            "./locales/en.json is not a translation bundle",
        );
    });

    it("refuses a namespace given twice in one language, rather than keep the last", () => {
        expect(() =>
            translationsFrom({ "./locales/en/plug.json": {}, "./catalogs/en/plug.json": {} }),
        ).toThrow("repeats plug in en");
    });

    it("refuses a file whose default export is no object", () => {
        expect(() => translationsFrom({ "./locales/en/plug.json": "Title" })).toThrow(
            "its default export is no object",
        );
    });
});
