// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { omit } from "lodash";
import { afterEach, describe, expect, it } from "vitest";
import {
    HOST_NAMESPACE as RUNTIME_HOST_NAMESPACE,
    PRIMARY_LANGUAGE,
} from "@opencop/contributions/validation";
import { HOST_NAMESPACE } from "./config.ts";
import { PRIMARY_LOCALE } from "./discover.ts";
import {
    checkTranslations,
    discoverTranslations,
    generateNamespaceTypes,
    generateOwnerTypes,
    generatePluginTypes,
    GENERATED_TYPES,
} from "./index.ts";
import { toJUnit } from "./junit.ts";

/**
 * Two owners, laid out as i18next's tooling lays bundles out: a plugin, `plug`, which reads
 * `common`; and a library, `lib`, which owns `lib` and `common`. Every test starts from this
 * clean project and changes one thing.
 */
const PLUG_SOURCE = [
    'import { t } from "i18next";',
    't("plug:panel.title");',
    't("common:save");',
    't("plug:panel.count", { count: 2 });',
].join("\n");

const CLEAN: Record<string, string | object> = {
    "plug/src/panel.ts": PLUG_SOURCE,
    "plug/src/locales/en/plug.json": {
        panel: { count_one: "{{count}} item", count_other: "{{count}} items", title: "Title" },
    },
    "plug/src/locales/fr/plug.json": {
        panel: {
            count_many: "{{count}} éléments",
            count_one: "{{count}} élément",
            count_other: "{{count}} éléments",
            title: "Titre",
        },
    },
    "plug/src/locales/tw/plug.json": {
        panel: { count_one: "{{count}} adeɛ", count_other: "{{count}} nneɛma", title: "Din" },
    },
    "lib/src/button.ts": 'import { t } from "i18next";\nt("lib:button.close");',
    "lib/src/locales/en/lib.json": { button: { close: "Close" } },
    "lib/src/locales/fr/lib.json": { button: { close: "Fermer" } },
    "lib/src/locales/tw/lib.json": { button: { close: "To mu" } },
    "lib/src/locales/en/common.json": { save: "Save" },
    "lib/src/locales/fr/common.json": { save: "Enregistrer" },
    "lib/src/locales/tw/common.json": { save: "Sie" },
};

/** A host that owns `translation`, with a native nested in its folder that owns `native` and a catalog. */
const WITH_HOST: Record<string, string | object> = Object.fromEntries(
    ["en", "fr", "tw"].flatMap((language) => [
        [`app/src/locales/${language}/translation.json`, { page: { title: "Page" } }],
        [`app/src/plugins/native/locales/${language}/native.json`, { tool: { label: "Tool" } }],
        [`app/src/plugins/native/catalogs/${language}/native-data.json`, { anything: "Anything" }],
    ]),
);
const HOST_SOURCES = {
    "app/src/page.ts": 'import { t } from "i18next";\nt("page.title");',
    "app/src/plugins/native/tool.ts": 'import { t } from "i18next";\nt("native:tool.label");',
};
const TYPES = "app/src/i18n/translation-namespaces.generated.ts";

const roots: string[] = [];

afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

/** The clean project with `changes` applied; `null` deletes a file. */
async function project(changes: Record<string, string | object | null> = {}): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), "i18n-check-"));
    roots.push(root);
    for (const [path, content] of Object.entries({ ...CLEAN, ...changes })) {
        if (content === null) continue;
        await mkdir(dirname(join(root, path)), { recursive: true });
        const text =
            typeof content === "string" ? content : `${JSON.stringify(content, null, 4)}\n`;
        await writeFile(join(root, path), text);
    }
    return root;
}

/** Every problem a run over the owners discovered at `root` found, prefixed with the owner and check. */
async function problems(
    root: string,
    options: { write?: boolean; checks?: ("keys" | "completeness")[] } = {},
): Promise<string[]> {
    const results = await checkTranslations(discoverTranslations(root), { root, ...options });
    return results.flatMap(({ owner, check, problems }) =>
        problems.map((problem) => `${check} ${owner}: ${problem}`),
    );
}

/** The test files left out of the key check of the owner in `folder`. */
function testsIn(folder: string): string[] {
    return [`${folder}/**/*.test.{ts,tsx}`, `${folder}/**/*.spec.{ts,tsx}`, `${folder}/**/test/**`];
}

describe("an unparseable bundle", () => {
    it("is reported by the key check and never rewritten, even with write", async () => {
        const root = await project({ "plug/src/locales/fr/plug.json": '{ "panel": ' });

        expect(await problems(root, { checks: ["keys"], write: true })).toContain(
            "keys plug: plug/src/locales/fr/plug.json is not valid JSON",
        );
        expect(await readFile(join(root, "plug/src/locales/fr/plug.json"), "utf8")).toBe(
            '{ "panel": ',
        );
    });
});

describe("discoverTranslations", () => {
    it("finds each owner from its locales folder: the file name is the namespace", async () => {
        const config = discoverTranslations(await project());

        expect(config).toEqual({
            primaryLocale: "en",
            secondaryLocales: ["fr", "tw"],
            owners: [
                {
                    name: "common, lib",
                    bundles: {
                        common: "lib/src/locales/{{language}}/common.json",
                        lib: "lib/src/locales/{{language}}/lib.json",
                    },
                    sources: ["lib/src/**/*.{ts,tsx}"],
                    ignore: testsIn("lib/src"),
                },
                {
                    name: "plug",
                    bundles: { plug: "plug/src/locales/{{language}}/plug.json" },
                    sources: ["plug/src/**/*.{ts,tsx}"],
                    ignore: testsIn("plug/src"),
                    uses: ["common"],
                },
            ],
        });
    });

    it("names the host by `translation`, leaves a nested owner's folder out of it, and puts the types beside it", async () => {
        const config = discoverTranslations(await project(WITH_HOST));
        const host = config.owners.find(({ name }) => name === "translation");
        const native = config.owners.find(({ name }) => name === "native");

        expect(host?.sources).toEqual(["app/src/**/*.{ts,tsx}"]);
        expect(host?.ignore).toEqual(["app/src/plugins/native/**", ...testsIn("app/src")]);
        expect(native?.ignore).toEqual(testsIn("app/src/plugins/native"));
        expect(native?.bundles).toEqual({
            native: "app/src/plugins/native/locales/{{language}}/native.json",
            "native-data": "app/src/plugins/native/catalogs/{{language}}/native-data.json",
        });
        expect(native?.untyped).toEqual(["native-data"]);
        expect(config.types).toBe(TYPES);
    });

    it("never searches node_modules or a dotfolder", async () => {
        const stray = Object.fromEntries(
            ["node_modules/dep/locales/en/dep.json", ".cache/locales/en/cache.json"].map((path) => [
                path,
                { a: "A" },
            ]),
        );
        const names = discoverTranslations(await project(stray)).owners.map(({ name }) => name);

        expect(names).toEqual(["common, lib", "plug"]);
    });

    it("requires every language any owner has of every owner", async () => {
        const root = await project({
            "lib/src/locales/es/lib.json": { button: { close: "Cerrar" } },
        });

        expect(discoverTranslations(root).secondaryLocales).toEqual(["es", "fr", "tw"]);
        expect(await problems(root, { checks: ["completeness"] })).toEqual([
            "completeness common, lib: lib/src/locales/es/common.json does not exist",
            "completeness plug: plug/src/locales/es/plug.json does not exist",
        ]);
    });

    it("refuses a bundle-like file outside the layout, which no check would see", async () => {
        const root = await project({
            "demo/src/locales/en.json": { a: "A" },
            "typo/src/locale/en/typo.json": { a: "A" },
            "lib/src/locales/en/nested/deep.json": { a: "A" },
            "node_modules/dep/locales/en.json": { a: "A" },
        });

        expect(() => discoverTranslations(root)).toThrow(
            "Not in the bundle layout (<owner>/locales/<language>/<namespace>.json, or catalogs/): demo/src/locales/en.json, lib/src/locales/en/nested/deep.json, typo/src/locale/en/typo.json",
        );
    });

    it("refuses a namespace with bundles in two owners", async () => {
        const root = await project({ "plug/src/locales/en/lib.json": { x: "X" } });

        expect(() => discoverTranslations(root)).toThrow(
            'Namespace "lib" has bundles in more than one owner: lib/src, plug/src',
        );
    });

    it("lets every other owner read a namespace the root package.json declares shared, like `common`", async () => {
        const config = discoverTranslations(
            await project({ "package.json": { i18nSharedNamespaces: ["lib"] } }),
        );

        expect(config.owners.find(({ name }) => name === "plug")?.uses).toEqual(["common", "lib"]);
        expect(config.owners.find(({ name }) => name === "common, lib")?.uses).toBeUndefined();
    });

    it("refuses a declared shared namespace no owner holds", async () => {
        const root = await project({ "package.json": { i18nSharedNamespaces: ["nobody"] } });

        expect(() => discoverTranslations(root)).toThrow(
            "package.json declares shared namespaces no owner holds: nobody",
        );
    });

    it("refuses a project with no English bundle", async () => {
        const root = await mkdtemp(join(tmpdir(), "i18n-check-"));
        roots.push(root);
        await mkdir(join(root, "src/locales/fr"), { recursive: true });
        await writeFile(join(root, "src/locales/fr/plug.json"), "{}");

        expect(() => discoverTranslations(root)).toThrow("No en bundle under");
    });

    it("reads `common` from @opencop/ui in node_modules for a plugin in its own repository", async () => {
        const root = await mkdtemp(join(tmpdir(), "i18n-check-"));
        roots.push(root);
        const files: Record<string, string | object> = {
            "src/panel.ts": 'import { t } from "i18next";\nt("plug:title");\nt("common:save");',
            ...Object.fromEntries(
                ["en", "fr", "tw"].flatMap((language) => [
                    [`src/locales/${language}/plug.json`, { title: "Title" }],
                    [
                        `node_modules/@opencop/ui/src/locales/${language}/common.json`,
                        { save: "Save" },
                    ],
                    [
                        `node_modules/@opencop/ui/src/locales/${language}/ui.json`,
                        { close: "Close" },
                    ],
                    // A dependency of @opencop/ui's own, which is never an owner.
                    [
                        `node_modules/@opencop/ui/node_modules/dep/locales/${language}/translation.json`,
                        { page: "Page" },
                    ],
                ]),
            ),
        };
        for (const [path, content] of Object.entries(files)) {
            await mkdir(dirname(join(root, path)), { recursive: true });
            await writeFile(
                join(root, path),
                typeof content === "string" ? content : JSON.stringify(content),
            );
        }
        const config = discoverTranslations(root);

        expect(config.owners.map(({ name, sources }) => [name, sources])).toEqual([
            ["common, ui", undefined],
            ["plug", ["src/**/*.{ts,tsx}"]],
        ]);
        expect(config.types).toBeUndefined();
        const results = await checkTranslations(config, { root });
        expect(results.flatMap(({ problems }) => problems)).toEqual([]);
        const source = await generatePluginTypes(config, { root });
        expect(source).toContain('defaultNS: ["translation", "plug", "common"];');
        expect(source).toContain("common: {\n                save: string;");
        expect(source).not.toContain("ui:");
    });
});

describe("checkTranslations", () => {
    it("passes a project whose owners' keys all exist and whose bundles are complete", async () => {
        expect(await problems(await project())).toEqual([]);
    });

    describe("keys", () => {
        it("reports a key missing from the owner's own bundle", async () => {
            const root = await project({
                "plug/src/panel.ts": `${PLUG_SOURCE}\nt("plug:panel.missing");`,
            });

            expect(await problems(root)).toContain(
                "keys plug: plug:panel.missing is not in plug/src/locales/en/plug.json",
            );
        });

        it("reports a used namespace's key against the bundle of the owner that holds it", async () => {
            const root = await project({
                "plug/src/panel.ts": `${PLUG_SOURCE}\nt("common:nope");`,
            });

            expect(await problems(root)).toContain(
                "keys plug: common:nope is not in lib/src/locales/en/common.json",
            );
        });

        it("refuses an unprefixed key outside the host, since it reads from the host's bundle", async () => {
            const root = await project({
                "plug/src/panel.ts": `${PLUG_SOURCE}\nt("panel.title");`,
            });

            expect(await problems(root)).toEqual([
                "keys plug: panel.title has no namespace, so it is the host's; prefix it with the namespace it is in",
            ]);
        });

        it("checks the host's unprefixed keys against its own bundle, and not a nested owner's code", async () => {
            const root = await project({
                ...WITH_HOST,
                ...HOST_SOURCES,
                "app/src/page.ts":
                    'import { t } from "i18next";\nt("page.title");\nt("page.nope");',
            });

            const results = await checkTranslations(discoverTranslations(root), {
                root,
                namespaces: ["translation", "native-data"],
                checks: ["keys"],
            });
            expect(results.map(({ owner, problems }) => [owner, problems])).toEqual([
                [
                    "translation",
                    [
                        "translation:page.nope is not in app/src/locales/en/translation.json",
                        "translation:page.nope is not in app/src/locales/fr/translation.json",
                        "translation:page.nope is not in app/src/locales/tw/translation.json",
                    ],
                ],
                ["native", []],
            ]);
        });

        it("refuses a namespace the owner neither owns nor may read", async () => {
            const root = await project({
                "plug/src/panel.ts": `${PLUG_SOURCE}\nt("lib:button.close");`,
            });

            expect(await problems(root)).toEqual([
                'keys plug: lib:button.close is in namespace "lib", which this owner may not use',
            ]);
        });

        it("requires the plural forms each locale's rules need", async () => {
            const frPanel = (CLEAN["plug/src/locales/fr/plug.json"] as { panel: object }).panel;
            const root = await project({
                "plug/src/locales/fr/plug.json": { panel: omit(frPanel, "count_many") },
            });

            expect(await problems(root)).toEqual([
                "keys plug: plug:panel.count_many is not in plug/src/locales/fr/plug.json",
            ]);
        });

        it("checks a computed key whose values a union in the owner names", async () => {
            const root = await project({
                "plug/src/kinds.ts": 'export type PanelKind = "title" | "missing";',
                "plug/src/panel.ts": [
                    PLUG_SOURCE,
                    'import type { PanelKind } from "./kinds";',
                    "export const label = (kind: PanelKind) => t(`plug:panel.${kind}`);",
                ].join("\n"),
            });

            expect(await problems(root, { checks: ["keys"] })).toEqual([
                "keys plug: plug:panel.missing is not in plug/src/locales/en/plug.json",
                "keys plug: plug:panel.missing is not in plug/src/locales/fr/plug.json",
                "keys plug: plug:panel.missing is not in plug/src/locales/tw/plug.json",
            ]);
        });

        it("requires the plural forms of a computed key that is passed a count", async () => {
            const root = await project({
                "plug/src/panel.ts": [
                    PLUG_SOURCE,
                    'for (const part of ["title"] as const) t(`plug:panel.${part}`, { count: 2 });',
                ].join("\n"),
            });

            expect(await problems(root, { checks: ["keys"] })).toEqual(
                expect.arrayContaining([
                    "keys plug: plug:panel.title_one is not in plug/src/locales/en/plug.json",
                    "keys plug: plug:panel.title_other is not in plug/src/locales/en/plug.json",
                ]),
            );
        });

        it("reads no key from a comment or a test file", async () => {
            const root = await project({
                "plug/src/panel.ts": [
                    PLUG_SOURCE,
                    't("plug:panel.inCode");',
                    '// t("plug:panel.lineComment")',
                    '/** t("plug:panel.docComment") */',
                ].join("\n"),
                "plug/src/panel.test.ts":
                    'import { t } from "i18next";\nt("plug:panel.onlyInTest");',
            });

            expect(await problems(root, { checks: ["keys"] })).toEqual([
                "keys plug: plug:panel.inCode is not in plug/src/locales/en/plug.json",
                "keys plug: plug:panel.inCode is not in plug/src/locales/fr/plug.json",
                "keys plug: plug:panel.inCode is not in plug/src/locales/tw/plug.json",
            ]);
        });

        it("reads no type from another owner's code", async () => {
            const root = await project({
                "lib/src/kinds.ts": 'export type PanelKind = "title" | "missing";',
                "plug/src/panel.ts": [
                    PLUG_SOURCE,
                    'import type { PanelKind } from "../../lib/src/kinds";',
                    "export const label = (kind: PanelKind) => t(`plug:panel.${kind}`);",
                ].join("\n"),
            });

            expect(await problems(root, { checks: ["keys"] })).toEqual([]);
        });

        // A known limit of the extractor, pinned so an upgrade that changes it is noticed: a
        // name it cannot follow resolves to the one declaration it reads, without a warning.
        // If an upgrade makes it warn or follow the import, drop this test and the "Don't reuse
        // the name of a type the check cannot follow" rule in docs/plugins/surfaces/translations.md.
        it("builds a computed key from the one same-named type it reads, without a warning", async () => {
            const root = await project({
                "plug/src/kinds.ts": 'export type Kind = "missing";',
                "plug/src/panel.ts": [
                    PLUG_SOURCE,
                    'import type { Kind } from "some-package";',
                    "export const label = (kind: Kind) => t(`plug:panel.${kind}`);",
                ].join("\n"),
            });

            expect(await problems(root, { checks: ["keys"] })).toEqual([
                "keys plug: plug:panel.missing is not in plug/src/locales/en/plug.json",
                "keys plug: plug:panel.missing is not in plug/src/locales/fr/plug.json",
                "keys plug: plug:panel.missing is not in plug/src/locales/tw/plug.json",
            ]);
        });

        it("reports a file it could not read, with the reason", async () => {
            const root = await project({ "plug/src/broken.ts": "export const = ;" });

            const found = await problems(root, { checks: ["keys"] });
            expect(found.some((problem) => /plug\/src\/broken\.ts: \S/.test(problem))).toBe(true);
            expect(
                found.every((problem) => problem.startsWith("keys plug: the extractor warned")),
            ).toBe(true);
        });

        it("reports a type it had to guess between, and then writes nothing", async () => {
            const root = await project({
                "plug/src/a.ts": 'export type Kind = "title";',
                "plug/src/b.ts": 'export type Kind = "added";',
                "plug/src/panel.ts": [
                    PLUG_SOURCE,
                    'import type { Kind } from "some-package";',
                    "export const label = (kind: Kind) => t(`plug:panel.${kind}`);",
                ].join("\n"),
            });

            const [result] = await checkTranslations(discoverTranslations(root), {
                root,
                namespaces: ["plug"],
                checks: ["keys"],
                write: true,
            });
            expect(result.extractorWarned).toBe(true);
            expect(result.written).toEqual([]);
            const found = await problems(root, { write: true, checks: ["keys"] });
            expect(found[0]).toMatch(/^keys plug: the extractor warned.*"Kind"/);
            expect(found).toContain(
                "keys plug: plug:panel.added is not in plug/src/locales/en/plug.json",
            );
            expect(
                JSON.parse(await readFile(join(root, "plug/src/locales/en/plug.json"), "utf8")),
            ).toEqual(CLEAN["plug/src/locales/en/plug.json"]);
        });

        it("adds missing keys with --write and still refuses a namespace it may not use", async () => {
            const root = await project({
                "plug/src/panel.ts": `${PLUG_SOURCE}\nt("plug:panel.added");\nt("lib:button.close");`,
            });

            expect(await problems(root, { write: true })).toEqual([
                'keys plug: lib:button.close is in namespace "lib", which this owner may not use',
                "completeness plug: plug:panel.added is empty in plug/src/locales/en/plug.json",
                "completeness plug: plug:panel.added is empty in plug/src/locales/fr/plug.json",
                "completeness plug: plug:panel.added is empty in plug/src/locales/tw/plug.json",
            ]);
            const en = JSON.parse(
                await readFile(join(root, "plug/src/locales/en/plug.json"), "utf8"),
            );
            expect(en.panel).toEqual({
                ...(CLEAN["plug/src/locales/en/plug.json"] as { panel: object }).panel,
                added: "",
            });
            expect(
                JSON.parse(await readFile(join(root, "lib/src/locales/en/lib.json"), "utf8")),
            ).toEqual(CLEAN["lib/src/locales/en/lib.json"]);
        });
    });

    describe("completeness", () => {
        it("reports a string a secondary locale lacks", async () => {
            const root = await project({ "lib/src/locales/tw/common.json": {} });

            expect(await problems(root)).toEqual([
                "completeness common, lib: common:save is missing from lib/src/locales/tw/common.json",
                "keys plug: common:save is not in lib/src/locales/tw/common.json",
            ]);
        });

        it("reports an empty string in any locale, the primary included", async () => {
            const root = await project({
                "lib/src/locales/en/lib.json": { button: { close: "" } },
            });

            expect(await problems(root)).toEqual([
                "completeness common, lib: lib:button.close is empty in lib/src/locales/en/lib.json",
            ]);
        });

        it("allows a key only a secondary locale has", async () => {
            const root = await project({
                "lib/src/locales/fr/lib.json": {
                    button: { close: "Fermer" },
                    fromServer: { label: "Étiquette" },
                },
            });

            expect(await problems(root)).toEqual([]);
        });

        it("reports a bundle file that does not exist", async () => {
            const root = await project({ "plug/src/locales/tw/plug.json": null });

            expect(await problems(root)).toContain(
                "completeness plug: plug/src/locales/tw/plug.json does not exist",
            );
        });

        it("reports a bundle that is not valid JSON and still checks every other owner", async () => {
            const root = await project({
                "plug/src/locales/tw/plug.json": '{ "panel": { "title": "Din", } }',
                "lib/src/locales/en/lib.json": { button: { close: "" } },
            });

            expect(await problems(root, { checks: ["completeness"] })).toEqual([
                "completeness common, lib: lib:button.close is empty in lib/src/locales/en/lib.json",
                "completeness plug: plug/src/locales/tw/plug.json is not valid JSON",
            ]);
        });
    });

    describe("generated key types", () => {
        const withHost = () => project({ ...WITH_HOST, ...HOST_SOURCES });

        const typesProblems = async (root: string, write = false) => {
            const results = await checkTranslations(discoverTranslations(root), {
                root,
                checks: ["keys"],
                write,
            });
            return results.find(({ owner }) => owner === GENERATED_TYPES)?.problems;
        };

        it("types every namespace but the host's", async () => {
            const root = await withHost();
            const source = await generateNamespaceTypes(discoverTranslations(root), { root });

            expect(source).toContain("native: {\n        tool: {\n            label: string;");
            expect(source).toContain("common: {\n        save: string;");
            expect(source).not.toMatch(/^\s+translation:/m);
            expect(source).toContain(
                'export type GeneratedNamespaceNames = ["common", "lib", "native", "native-data", "plug"];',
            );
        });

        it("types a catalog as any string key", async () => {
            const root = await withHost();
            const source = await generateNamespaceTypes(discoverTranslations(root), { root });

            expect(source).toContain('"native-data": Record<string, string>;');
        });

        it("orders keys by code unit, whatever the machine's locale", async () => {
            const root = await project({
                ...WITH_HOST,
                ...HOST_SOURCES,
                "app/src/plugins/native/locales/en/native.json": {
                    tool: { z: "Z", aa: "AA", Ab: "Ab", ab: "ab" },
                },
            });
            const source = await generateNamespaceTypes(discoverTranslations(root), { root });

            const order = ["Ab", "aa", "ab", "z"].map((key) => source.indexOf(`${key}: string;`));
            expect(order).toEqual([...order].sort((a, b) => a - b));
        });

        it("reports a stale file, and rewrites it with write", async () => {
            const fresh = await withHost();
            const current = await generateNamespaceTypes(discoverTranslations(fresh), {
                root: fresh,
            });
            const root = await project({ ...WITH_HOST, ...HOST_SOURCES, [TYPES]: current });
            expect(await typesProblems(root)).toEqual([]);

            const changed = await project({
                ...WITH_HOST,
                ...HOST_SOURCES,
                "app/src/plugins/native/locales/en/native.json": {
                    tool: { label: "Tool", hint: "Hint" },
                },
                [TYPES]: current,
            });
            expect(await typesProblems(changed)).toEqual([
                `${TYPES} is stale; regenerate it with the checker's --types`,
            ]);
            expect(await typesProblems(changed, true)).toEqual([]);
            expect(await readFile(join(changed, TYPES), "utf8")).toContain("hint: string;");
        });

        it("never overwrites a file it did not write", async () => {
            const root = await project({
                ...WITH_HOST,
                ...HOST_SOURCES,
                [TYPES]: "export const mine = 1;\n",
            });

            expect(await typesProblems(root, true)).toEqual([
                `${TYPES} was not written by the checker; it will not overwrite it`,
            ]);
            expect(await readFile(join(root, TYPES), "utf8")).toBe("export const mine = 1;\n");
        });

        describe("an owner under a self-typed folder", () => {
            const PLUG_TYPES = "plug/src/i18n/translation-namespaces.generated.ts";
            const selfTyped = (changes: Record<string, string | object | null> = {}) =>
                project({
                    ...WITH_HOST,
                    ...HOST_SOURCES,
                    "package.json": { i18nSelfTypedFolders: ["plug"] },
                    ...changes,
                });

            it("types its namespaces in its own file, which the host's file leaves out", async () => {
                const root = await selfTyped();
                const config = discoverTranslations(root);
                const plug = config.owners.find(({ name }) => name === "plug")!;

                expect(plug.types).toBe(PLUG_TYPES);
                expect(config.owners.filter(({ types }) => types)).toEqual([plug]);
                const host = await generateNamespaceTypes(config, { root });
                expect(host).not.toContain("plug");
                const own = await generateOwnerTypes(config, plug, { root });
                expect(own).toContain("declare global {");
                expect(own).toContain(
                    "    interface OpencopTranslationNamespaces {\n        plug: {\n            panel: {",
                );
                expect(own).not.toContain("native");
            });

            it("reports its file stale on its own, and rewrites it with write", async () => {
                const root = await selfTyped();
                await checkTranslations(discoverTranslations(root), { root, write: true });
                expect(await problems(root)).toEqual([]);

                await writeFile(
                    join(root, "plug/src/locales/en/plug.json"),
                    JSON.stringify({
                        panel: { count_one: "a", count_other: "b", title: "T", hint: "H" },
                    }),
                );
                const results = await checkTranslations(discoverTranslations(root), {
                    root,
                    checks: ["keys"],
                });
                expect(
                    results
                        .filter(({ owner }) => owner === GENERATED_TYPES)
                        .flatMap(({ problems }) => problems),
                ).toEqual([`${PLUG_TYPES} is stale; regenerate it with the checker's --types`]);
            });
        });

        it("checks no types file without a host", async () => {
            const results = await checkTranslations(discoverTranslations(await project()), {
                root: await project(),
                checks: ["keys"],
            });

            expect(results.map(({ owner }) => owner)).not.toContain(GENERATED_TYPES);
        });
    });

    it("reports each owner and check as a JUnit test case, escaped", () => {
        const xml = toJUnit([
            {
                owner: "plug",
                check: "keys",
                problems: ["a <b> & c"],
                written: [],
                extractorWarned: false,
                seconds: 0,
            },
            {
                owner: "lib",
                check: "keys",
                problems: [],
                written: [],
                extractorWarned: false,
                seconds: 0,
            },
        ]);

        expect(xml).toContain('<testsuites name="i18n" tests="2" failures="1" time="0.000">');
        expect(xml).toContain('<testcase classname="i18n" name="keys: lib" time="0.000"/>');
        expect(xml).toContain('<testcase classname="i18n" name="keys: plug" time="0.000">');
        expect(xml).toContain(
            '<failure message="plug failed the keys check">a &lt;b&gt; &amp; c</failure>',
        );
    });

    it("names each owner by its interface namespaces, not its catalogs", async () => {
        const names = discoverTranslations(await project(WITH_HOST)).owners.map(({ name }) => name);

        expect(names).toEqual(["translation", "native", "common, lib", "plug"]);
    });

    it("refuses to run a namespace no owner holds", async () => {
        const root = await project();

        await expect(
            checkTranslations(discoverTranslations(root), { root, namespaces: ["nobody"] }),
        ).rejects.toThrow('No translation owner holds namespace "nobody"');
    });
});

// Plain Node runs the checker and resolves no `@opencop/*` path, so it keeps its own copies.
describe("the checker's copies of the runtime's constants", () => {
    it("reads an unprefixed key from the namespace the host resolves it in", () => {
        expect(HOST_NAMESPACE).toBe(RUNTIME_HOST_NAMESPACE);
    });

    it("requires the language the host resolves contributed keys in", () => {
        expect(PRIMARY_LOCALE).toBe(PRIMARY_LANGUAGE);
    });
});
