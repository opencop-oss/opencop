// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { ESLint } from "eslint";
import { globSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Executable proof that the package-boundary rules are **guarantees**, not
 * documentation. Each case lints a synthetic file at a real path and asserts the
 * rule fires (or deliberately does not) — so loosening `eslint.config.js` fails
 * here rather than being discovered when plugin code turns up in the host bundle.
 *
 * These run ESLint in-process against the repo's flat config; nothing is written
 * to disk, so the paths need not exist.
 */

const eslint = new ESLint();

/** Rule ids reported for `code` as if it lived at `filePath`. */
async function rulesFiredFor(filePath: string, code: string): Promise<string[]> {
    const [result] = await eslint.lintText(code, { filePath, warnIgnored: false });
    return (result?.messages ?? []).map((m) => m.ruleId ?? "(fatal)");
}

const APP_FEATURE = "packages/app/src/features/map/synthetic-boundary-case.ts";
const SHARED_PACKAGE = "packages/layers/src/synthetic-boundary-case.ts";
const PLUGIN_PACKAGE = "plugins/mil-symbols/src/synthetic-boundary-case.ts";

describe("no production code imports the plugin SDK", () => {
    const importSdk = `import { createTestHost } from "@opencop/plugin-sdk/testing";\nexport const c = createTestHost;\n`;

    it.each([
        APP_FEATURE,
        "packages/app/src/features/plugin-manager/plugin-registrar.ts",
        SHARED_PACKAGE,
        PLUGIN_PACKAGE,
    ])("rejects %s importing it", async (file) => {
        expect(await rulesFiredFor(file, importSdk)).toContain("no-restricted-imports");
        expect(
            await rulesFiredFor(
                file,
                `import type { PluginInstallContext } from "@opencop/plugin-sdk";\nexport type T = PluginInstallContext;\n`,
            ),
        ).toContain("no-restricted-imports");
    });

    it.each([
        "packages/app/src/features/map/some-other.test.tsx",
        "packages/app/src/test/some-helper.ts",
        "plugins/mil-symbols/src/synthetic-boundary-case.test.ts",
    ])("lets %s, a test or the test harness, import it", async (file) => {
        expect(await rulesFiredFor(file, importSdk)).not.toContain("no-restricted-imports");
    });

    it("still allows an app feature the contracts and the plugin protocol", async () => {
        const fired = await rulesFiredFor(
            APP_FEATURE,
            `import type { ToolDescriptor } from "@opencop/tools";\nimport type { PluginInstallContext } from "@opencop/contributions/plugin";\nexport type T = [ToolDescriptor, PluginInstallContext];\n`,
        );
        expect(fired).not.toContain("no-restricted-imports");
    });
});

describe("host and shared code may not statically import plugin packages", () => {
    it.each([
        ["@opencop/mil-symbols-plugin", APP_FEATURE],
        ["@opencop/anything-plugin", APP_FEATURE],
        ["@opencop/mil-symbols-plugin", SHARED_PACKAGE],
        // An app test is app code for this rule: only the one installer helper is exempt.
        ["@opencop/mil-symbols-plugin", "packages/app/src/features/events/synthetic.test.tsx"],
    ])("rejects %s from %s", async (specifier, filePath) => {
        const fired = await rulesFiredFor(filePath, `import "${specifier}";\n`);
        expect(fired).toContain("no-restricted-imports");
    });

    // The ban matches by name, so it holds only while each plugin folder's package carries the
    // suffix: `plugins/acme` named `@opencop/acme` would resolve as a workspace and pass the ban.
    it("sees every plugin package, because each is named @opencop/<folder>-plugin", () => {
        const manifests = globSync("plugins/*/package.json", { cwd: import.meta.dirname });
        expect(manifests.length).toBeGreaterThan(0);
        for (const manifest of manifests) {
            const folder = manifest.split("/")[1];
            const { name } = JSON.parse(
                readFileSync(`${import.meta.dirname}/${manifest}`, "utf8"),
            ) as { name: string };
            expect(name, manifest).toBe(`@opencop/${folder}-plugin`);
        }
    });

    // Plugins load at run time from the plugin index, so the name ban holds in every file,
    // static or `import()`: the loader and the test harness included (the harness finds plugin
    // folders by their entry modules, never by name).
    it.each([
        "packages/app/src/features/plugin-manager/plugin-loader.ts",
        "packages/app/src/features/plugin-manager/synthetic-boundary-case.ts",
        "packages/app/src/test/plugins.ts",
    ])("rejects %s importing a plugin package", async (filePath) => {
        expect(await rulesFiredFor(filePath, `import "@opencop/mil-symbols-plugin";\n`)).toContain(
            "no-restricted-imports",
        );
    });
});

// A path reaches a plugin's source without spelling its package name, so the package-name
// ban cannot see it. `opencop/no-plugin-source-reach` resolves the path instead, so these
// fail when that rule is turned off. The config leaves out `plugin-packages.test.ts`, which
// globs every plugin folder to hold each `package.json` to its entry module; any other file that
// reaches a plugin folder on purpose says so with a disable comment on that line. The loader and
// the test harness may not reach a plugin's source either, and every other test is covered too.
describe("nothing reaches into a plugin's source by path", () => {
    const LOADER = "packages/app/src/features/plugin-manager/plugin-loader.ts";
    const INSTALLER = "packages/app/src/test/plugins.ts";
    const NATIVE_PLUGIN = "packages/app/src/plugins/shapes/synthetic-boundary-case.ts";
    const REACH = "opencop/no-plugin-source-reach";

    it.each([
        [PLUGIN_PACKAGE, "../../mil-example/src/core/graphics"],
        [PLUGIN_PACKAGE, "../../mil-example/src/core/graphics.ts"],
        [PLUGIN_PACKAGE, "../../mil-example//src/core"],
        [PLUGIN_PACKAGE, "../../mil-example"],
        ["plugins/mil-example/src/ui/synthetic.test.tsx", "../../../mil-symbols/src/core"],
        [
            "plugins/mil-example/src/core/mil-sym-ts/synthetic.ts",
            "../../../../mil-symbols/src/core/mil-sym-ts/capability",
        ],
        [APP_FEATURE, "../../../../../plugins/mil-symbols/src/core"],
        [APP_FEATURE, "~/../../../plugins/mil-symbols/src/core"],
        [SHARED_PACKAGE, "../../../plugins/mil-symbols/src/core"],
        [LOADER, "../../../../../plugins/mil-symbols/src/core/symbols"],
        [INSTALLER, "../../../../plugins/mil-symbols/src/core/symbols"],
        [NATIVE_PLUGIN, "../../../../../plugins/textbox/src/wire-message"],
        // Through a workspace link: node_modules/@opencop/textbox-plugin is plugins/textbox.
        [APP_FEATURE, "../../../../../node_modules/@opencop/textbox-plugin/src/wire-message"],
        [PLUGIN_PACKAGE, "../../../node_modules/@opencop/textbox-plugin/src/index"],
    ])("rejects %s importing %s", async (filePath, specifier) => {
        const fired = await rulesFiredFor(filePath, `import "${specifier}";\n`);
        expect(fired).toContain(REACH);
    });

    it("rejects the re-export, type-only and dynamic forms", async () => {
        const specifier = "../../mil-example/src/core";
        for (const code of [
            `export * from "${specifier}";\n`,
            `export type { T } from "${specifier}";\n`,
            `import type { T } from "${specifier}";\nexport type U = T;\n`,
            `export const load = () => import("${specifier}");\n`,
            `export type U = import("${specifier}").T;\n`,
        ]) {
            expect(await rulesFiredFor(PLUGIN_PACKAGE, code)).toContain(REACH);
        }
    });

    it("rejects an import.meta.glob pattern that lands in another plugin, alone or in a list", async () => {
        for (const code of [
            `export const m = import.meta.glob("../../mil-example/src/core/*.ts");\n`,
            `export const m = import.meta.glob(["./ui/*.tsx", "../../mil-example/src/**/*.ts"]);\n`,
        ]) {
            expect(await rulesFiredFor(PLUGIN_PACKAGE, code)).toContain(REACH);
        }
        // A glob over every plugin folder is no single plugin's, so it is never the importer's own.
        expect(
            await rulesFiredFor(
                APP_FEATURE,
                `export const m = import.meta.glob("../../../../../plugins/*/src/index.ts");\n`,
            ),
        ).toContain(REACH);
    });

    it("rejects an import.meta.glob pattern written from the web root, as Vite reads it", async () => {
        for (const [filePath, pattern] of [
            [APP_FEATURE, "/plugins/*/src/index.ts"],
            [PLUGIN_PACKAGE, "/plugins/mil-example/src/core/*.ts"],
        ]) {
            const code = `export const m = import.meta.glob("${pattern}");\n`;
            expect(await rulesFiredFor(filePath, code)).toContain(REACH);
        }
        expect(
            await rulesFiredFor(
                PLUGIN_PACKAGE,
                `export const m = import.meta.glob("/plugins/mil-symbols/src/ui/*.tsx");\n`,
            ),
        ).not.toContain(REACH);
    });

    it("excepts only plugin-packages.test.ts, not a test beside it", async () => {
        const code = `export const m = import.meta.glob("../../../../../plugins/*/package.json");\n`;
        const folder = "packages/app/src/features/plugin-manager";
        expect(await rulesFiredFor(`${folder}/plugin-packages.test.ts`, code)).not.toContain(REACH);
        for (const filePath of [`${folder}/plugin-manager.test.ts`, `${folder}/plugin-loader.ts`])
            expect(await rulesFiredFor(filePath, code)).toContain(REACH);
    });

    it("lets a plugin glob its own files and exclude another plugin's", async () => {
        const fired = await rulesFiredFor(
            PLUGIN_PACKAGE,
            `export const m = import.meta.glob(["./ui/*.tsx", "!../../mil-example/src/**"]);\n`,
        );
        expect(fired).not.toContain(REACH);
    });

    it("still reports when ESLint runs in the checkout through a symlinked folder", async () => {
        const link = join(mkdtempSync(join(tmpdir(), "boundaries-")), "web");
        symlinkSync(import.meta.dirname, link);
        try {
            const [result] = await new ESLint({ cwd: link }).lintText(
                `import "../../mil-example/src/core";\n`,
                { filePath: join(link, PLUGIN_PACKAGE) },
            );
            expect(result?.messages.map((m) => m.ruleId)).toContain(REACH);
        } finally {
            rmSync(join(link, ".."), { recursive: true, force: true });
        }
    });

    // Not over-firing: a plugin's own modules, a module whose name merely ends in `-plugin`,
    // and the native plugins, whose folder is also called `plugins`.
    it.each([
        [PLUGIN_PACKAGE, "./core/symbols"],
        ["plugins/mil-symbols/src/ui/synthetic.ts", "../core/symbols"],
        ["plugins/mil-symbols/src/ui/synthetic.ts", "../../package.json"],
        ["packages/contributions/src/validation/synthetic.ts", "../plugin/define-plugin"],
        ["packages/contributions/src/plugin/synthetic.ts", "./define-plugin"],
        [
            "packages/app/src/features/contributions/install-built-in-subjects.ts",
            "../../plugins/shapes/install-shapes",
        ],
        [
            "packages/app/src/features/contributions/install-built-in-subjects.ts",
            "~/plugins/shapes/install-shapes",
        ],
        [NATIVE_PLUGIN, "./install-shapes"],
    ])("allows %s importing %s", async (filePath, specifier) => {
        const fired = await rulesFiredFor(filePath, `import "${specifier}";\n`);
        expect(fired).not.toContain(REACH);
    });
});

// Each `plugins/<name>` folder is its own `boundaries` element. With `plugins/**` the whole
// folder would be one element, so a plugin importing another plugin's (existing, non-test)
// file would be an internal import and pass; with a suffix match the native plugins in
// packages/app/src/plugins would become `plugin` elements too.
describe("each plugin folder is its own boundaries element", () => {
    it("reports a plugin importing another plugin's file", async () => {
        const fired = await rulesFiredFor(
            "plugins/mil-example/src/synthetic-boundary-case.ts",
            `import "../../mil-symbols/src/plugin.tsx";\n`,
        );
        expect(fired).toContain("boundaries/dependencies");
    });

    it("reports a plugin importing another plugin's entry file", async () => {
        const fired = await rulesFiredFor(
            "plugins/mil-example/src/synthetic-boundary-case.ts",
            `import "../../mil-symbols/src/index.ts";\n`,
        );
        expect(fired).toContain("boundaries/dependencies");
    });

    it("leaves a plugin's own files internal", async () => {
        const fired = await rulesFiredFor(PLUGIN_PACKAGE, `import "./plugin.tsx";\n`);
        expect(fired).not.toContain("boundaries/dependencies");
    });

    it("does not make the native plugins plugin elements", async () => {
        const fired = await rulesFiredFor(
            "packages/app/src/features/contributions/install-built-in-subjects.ts",
            `import "../../plugins/shapes/install-shapes.tsx";\n`,
        );
        expect(fired).not.toContain("boundaries/dependencies");
    });
});

describe("plugins may not import host source", () => {
    // Depth is what matters, so it is covered explicitly: `group` is matched
    // gitignore-style rather than with minimatch, so both a bare `~` and `~/*`
    // already reach arbitrary depth. These cases pin that behaviour rather than a
    // past defect — a future switch to a `/`-bounded matcher would break the deep
    // cases here first.
    it.each(["~", "~/features", "~/features/map/thing", "~/features/map/deeply/nested"])(
        "rejects a plugin importing %s",
        async (specifier) => {
            const fired = await rulesFiredFor(PLUGIN_PACKAGE, `import "${specifier}";\n`);
            expect(fired).toContain("no-restricted-imports");
        },
    );

    it("rejects a plugin statically importing another plugin", async () => {
        const fired = await rulesFiredFor(PLUGIN_PACKAGE, `import "@opencop/other-plugin";\n`);
        expect(fired).toContain("no-restricted-imports");
    });

    // A relative path escapes into host source without spelling `~`. The specifier
    // rule catches every spelling. `boundaries/dependencies` also catches the escape
    // into a file it resolves that is in an element or file category, but not into a
    // file it cannot resolve or one in no element (`i18n/`, `locales/`, `test/`,
    // `plugins/`), and never from a test: for those the specifier rule is the only guard.
    it.each([
        "../../../packages/app/src/features/contributions/tool-registry.ts",
        "../../../packages/app/src/features/contributions/tool-registry",
        "../../../packages/app/src/features/toolbar/tool-registry",
        "../../../packages/app/src/i18n/config",
    ])("rejects a plugin importing host source relatively via %s", async (specifier) => {
        const fired = await rulesFiredFor(PLUGIN_PACKAGE, `import "${specifier}";\n`);
        expect(fired).toContain("no-restricted-imports");
    });

    it.each([
        // The target does not exist, so no resolver resolves it.
        [PLUGIN_PACKAGE, "../../../packages/app/src/features/toolbar/tool-registry"],
        // The target is in no element.
        [PLUGIN_PACKAGE, "../../../packages/app/src/i18n/config"],
        // `boundaries/ignore` skips test files.
        [
            "plugins/mil-symbols/src/synthetic-boundary-case.test.ts",
            "../../../packages/app/src/features/contributions/tool-registry",
        ],
    ])("leaves %s importing %s to the specifier rule alone", async (filePath, specifier) => {
        const fired = await rulesFiredFor(filePath, `import "${specifier}";\n`);
        expect(fired).toContain("no-restricted-imports");
        expect(fired).not.toContain("boundaries/dependencies");
    });
});

// `no-restricted-imports` does not see `import()`, so the name bans above miss the dynamic
// form; `opencop/no-plugin-source-reach` holds them for it. These fail with its `import()`
// name checks removed.
describe("the name bans hold for import()", () => {
    const REACH = "opencop/no-plugin-source-reach";
    const INSTALLER = "packages/app/src/test/plugins.ts";
    const dynamic = (specifier: string) => `export const load = () => import("${specifier}");\n`;

    it.each(["~", "~/features", "~/features/map/thing"])(
        "rejects a plugin importing %s with import()",
        async (specifier) => {
            expect(await rulesFiredFor(PLUGIN_PACKAGE, dynamic(specifier))).toContain(REACH);
        },
    );

    // The relative escape, as the `**/app/src/**` pattern bans it statically. A root-absolute
    // path resolves from the web root, Vite's root; a workspace link resolves to its folder.
    it.each([
        "../../../packages/app/src/features/contributions/tool-registry",
        "../../../packages/app/src",
        "../../../packages/app/src/i18n/config.ts",
        "/packages/app/src/features/contributions/tool-registry",
        "../../../node_modules/@opencop/app/src/features/contributions/tool-registry",
    ])(
        "rejects a plugin importing host source relatively via %s with import()",
        async (specifier) => {
            expect(await rulesFiredFor(PLUGIN_PACKAGE, dynamic(specifier))).toContain(REACH);
        },
    );

    it.each([
        [APP_FEATURE, "@opencop/textbox-plugin"],
        [APP_FEATURE, "@opencop/anything-plugin/src/index"],
        ["packages/app/src/features/plugin-manager/plugin-loader.ts", "@opencop/textbox-plugin"],
        ["packages/app/src/features/events/synthetic.test.tsx", "@opencop/textbox-plugin"],
        [SHARED_PACKAGE, "@opencop/mil-symbols-plugin"],
        [PLUGIN_PACKAGE, "@opencop/textbox-plugin"],
        [INSTALLER, "@opencop/textbox-plugin"],
    ])("rejects %s importing %s with import()", async (filePath, specifier) => {
        expect(await rulesFiredFor(filePath, dynamic(specifier))).toContain(REACH);
    });

    // Not over-firing: a plugin's own relative imports, the host's own `~` and relative paths,
    // a native plugin's `~`, and packages that are not plugins.
    it.each([
        [PLUGIN_PACKAGE, "./core/symbols"],
        ["plugins/mil-symbols/src/ui/synthetic.ts", "../core/symbols"],
        ["plugins/mil-symbols/src/ui/synthetic.ts", "../../package.json"],
        [PLUGIN_PACKAGE, "../../../packages/app/package.json"],
        [APP_FEATURE, "../contributions/tool-registry"],
        [APP_FEATURE, "~/features/map/thing"],
        ["packages/app/src/plugins/shapes/synthetic-boundary-case.ts", "~/features/map/thing"],
        [APP_FEATURE, "@opencop/contributions"],
        [PLUGIN_PACKAGE, "@opencop/plugin-sdk"],
    ])("allows %s importing %s with import()", async (filePath, specifier) => {
        expect(await rulesFiredFor(filePath, dynamic(specifier))).not.toContain(REACH);
    });
});

// The same guarantee one layer down. A leaf is what makes a subject's move into a
// plugin a re-registration rather than a rewrite — both sides consume the same
// declaration — and that only holds while the leaf itself is host-free. The
// `boundaries` rule cannot enforce it (it does not resolve the `~` alias, pinned
// below), so without the specifier rule a leaf importing `~/features/...` lints
// clean. These cases fail with that config block removed.
describe("leaf and shared packages may not import host source", () => {
    it.each([
        "packages/layers/src/element-renderer.ts",
        "packages/tools/src/tool.ts",
        "packages/elements/src/element.ts",
        "packages/ui/src/inputs/OcSelect.tsx",
    ])("rejects %s importing host source", async (filePath) => {
        const fired = await rulesFiredFor(filePath, `import "~/features/map/thing";\n`);
        expect(fired).toContain("no-restricted-imports");
    });

    // The rule must not over-fire: a leaf depending on another leaf is the whole
    // point of the layering, and is how a plugin and a native subject end up
    // consuming the same declaration.
    it("still allows a leaf importing another leaf package", async () => {
        const fired = await rulesFiredFor(
            "packages/layers/src/element-renderer.ts",
            `import type { Element } from "@opencop/elements";\nexport type P = Element;\n`,
        );
        expect(fired).not.toContain("no-restricted-imports");
    });
});

// The leaves below @opencop/elements never import it; specifier-based for the same reason as
// the host-source rule. These cases fail with that config block removed.
describe("the leaves below @opencop/elements do not import it", () => {
    it.each([
        "packages/scene/src/binding/RenderPipeline.ts",
        "packages/utils/src/index.ts",
        "packages/proto/src/index.ts",
        "packages/binary/src/index.ts",
        "packages/vec/src/index.ts",
    ])("rejects %s importing it, even for a type", async (filePath) => {
        const fired = await rulesFiredFor(
            filePath,
            `import type { Element } from "@opencop/elements";\nexport type E = Element;\n`,
        );
        expect(fired).toContain("no-restricted-imports");
    });

    it("keeps the leaf rules there: host source is still refused", async () => {
        const fired = await rulesFiredFor(
            "packages/scene/src/binding/RenderPipeline.ts",
            `import "~/features/map/thing";\n`,
        );
        expect(fired).toContain("no-restricted-imports");
    });

    it("still lets a leaf above it import it", async () => {
        const fired = await rulesFiredFor(
            "packages/ingest/src/ElementStore.ts",
            `import type { Element } from "@opencop/elements";\nexport type E = Element;\n`,
        );
        expect(fired).not.toContain("no-restricted-imports");
    });
});

describe("the MIL-STD library is reachable only through a MIL-STD plugin's core", () => {
    // Every path that re-declares `no-restricted-imports` gets its own case: flat
    // config replaces a rule's options wholesale, so a block that forgets to
    // restate these un-bans them for everything it matches.
    it.each([
        ["@armyc2.c5isr.renderer/mil-sym-ts-web", SHARED_PACKAGE],
        ["@armyc2.c5isr.renderer/mil-sym-ts-web", APP_FEATURE],
        ["@armyc2.c5isr.renderer/mil-sym-ts-web", PLUGIN_PACKAGE],
        ["@armyc2.c5isr.renderer/mil-sym-ts-web", "plugins/textbox/src/synthetic.ts"],
        ["milsymbol", SHARED_PACKAGE],
        ["milsymbol", APP_FEATURE],
        ["milsymbol", PLUGIN_PACKAGE],
        ["milsymbol", "plugins/mil-symbols/src/core/synthetic.ts"],
        ["milsymbol", "packages/mil-std-core/src/synthetic-boundary-case.ts"],
    ])("rejects a direct %s import from %s", async (specifier, filePath) => {
        const fired = await rulesFiredFor(filePath, `import "${specifier}";\n`);
        expect(fired).toContain("no-restricted-imports");
    });
});

// The shared core reaches the library only through its own seam, like each plugin, and its
// main entry holds no React. These cases fail with the matching block or ignore removed.
describe("@opencop/mil-std-core", () => {
    const LIBRARY = `import "@armyc2.c5isr.renderer/mil-sym-ts-web";\n`;

    it.each([
        "packages/mil-std-core/src/synthetic-boundary-case.ts",
        "packages/mil-std-core/src/editor/synthetic-boundary-case.tsx",
    ])("rejects a direct library import from %s", async (filePath) => {
        expect(await rulesFiredFor(filePath, LIBRARY)).toContain("no-restricted-imports");
    });

    it.each([
        "packages/mil-std-core/src/mil-sym-ts/synthetic-boundary-case.ts",
        "packages/mil-std-core/src/__contract__/synthetic.browser.test.ts",
    ])("allows the library import in %s", async (filePath) => {
        expect(await rulesFiredFor(filePath, LIBRARY)).not.toContain("no-restricted-imports");
    });

    it.each([
        "packages/mil-std-core/src/milsymbol/synthetic-boundary-case.ts",
        "packages/mil-std-core/src/__contract__/synthetic.browser.test.ts",
    ])("allows a milsymbol import in %s", async (filePath) => {
        expect(await rulesFiredFor(filePath, `import "milsymbol";\n`)).not.toContain(
            "no-restricted-imports",
        );
    });

    it.each(["react", "@chakra-ui/react", "@opencop/ui"])(
        "keeps %s out of the main entry",
        async (specifier) => {
            expect(
                await rulesFiredFor(
                    "packages/mil-std-core/src/synthetic-boundary-case.ts",
                    `import "${specifier}";\n`,
                ),
            ).toContain("@typescript-eslint/no-restricted-imports");
        },
    );

    it("allows React in the editor subpath", async () => {
        expect(
            await rulesFiredFor(
                "packages/mil-std-core/src/editor/synthetic-boundary-case.tsx",
                `import "react";\nimport "@opencop/ui";\n`,
            ),
        ).not.toContain("@typescript-eslint/no-restricted-imports");
    });

    it.each([
        [
            "@opencop/mil-symbols-plugin",
            "packages/mil-std-core/src/editor/synthetic-boundary-case.tsx",
        ],
        ["@opencop/mil-example-plugin", "packages/mil-std-core/src/synthetic-boundary-case.ts"],
        [
            "~/features/map/MapManagerContext",
            "packages/mil-std-core/src/synthetic-boundary-case.ts",
        ],
        [
            "~/features/map/MapManagerContext",
            "packages/mil-std-core/src/editor/synthetic-boundary-case.tsx",
        ],
    ])("rejects %s, a plugin or app code, from %s", async (specifier, filePath) => {
        expect(await rulesFiredFor(filePath, `import "${specifier}";\n`)).toContain(
            "no-restricted-imports",
        );
    });

    it.each([
        "packages/mil-std-core/src/mil-sym-ts/synthetic-boundary-case.ts",
        "packages/mil-std-core/src/__contract__/synthetic.browser.test.ts",
        "packages/mil-std-core/src/editor/synthetic-boundary-case.tsx",
    ])("keeps the multipoint API out of %s", async (filePath) => {
        for (const name of [
            "WebRenderer",
            "clsRenderer",
            "DrawRules",
            "MODrawRules",
            "DistanceUnit",
        ]) {
            expect(
                await rulesFiredFor(
                    filePath,
                    `import { ${name} } from "@armyc2.c5isr.renderer/mil-sym-ts-web";\nexport const x = ${name};\n`,
                ),
            ).toContain("@typescript-eslint/no-restricted-imports");
        }
    });

    it("allows the single-point API in its seam", async () => {
        expect(
            await rulesFiredFor(
                "packages/mil-std-core/src/mil-sym-ts/synthetic-boundary-case.ts",
                `import { MilStdIconRenderer } from "@armyc2.c5isr.renderer/mil-sym-ts-web";\nexport const x = MilStdIconRenderer;\n`,
            ),
        ).not.toContain("@typescript-eslint/no-restricted-imports");
    });
});

// Only the MIL-STD packages import the core; the host takes its translations. These cases fail
// with `mil-std-core-translations-only` off.
describe("only the MIL-STD plugins import @opencop/mil-std-core", () => {
    const RULE = "opencop/mil-std-core-translations-only";

    it.each([
        ["@opencop/mil-std-core", APP_FEATURE],
        ["@opencop/mil-std-core/editor", APP_FEATURE],
        ["@opencop/mil-std-core", SHARED_PACKAGE],
        ["@opencop/mil-std-core", "plugins/textbox/src/synthetic-boundary-case.ts"],
    ])("rejects %s from %s", async (specifier, filePath) => {
        expect(await rulesFiredFor(filePath, `import "${specifier}";\n`)).toContain(RULE);
        expect(
            await rulesFiredFor(filePath, `export const load = () => import("${specifier}");\n`),
        ).toContain(RULE);
        expect(
            await rulesFiredFor(filePath, `export const load = () => import(\`${specifier}\`);\n`),
        ).toContain(RULE);
        expect(
            await rulesFiredFor(filePath, `export type Code = import("${specifier}").SIDC;\n`),
        ).toContain(RULE);
    });

    it.each([
        ["../../../../mil-std-core/src/sidc", APP_FEATURE],
        ["../../mil-std-core/src/translations", SHARED_PACKAGE],
        ["~/../../mil-std-core/src/index", APP_FEATURE],
    ])("rejects the path %s from %s", async (specifier, filePath) => {
        expect(await rulesFiredFor(filePath, `import "${specifier}";\n`)).toContain(RULE);
    });

    it("allows the translations subpath in the host", async () => {
        expect(
            await rulesFiredFor(APP_FEATURE, `import "@opencop/mil-std-core/translations";\n`),
        ).not.toContain(RULE);
    });

    it.each([
        "plugins/mil-symbols/src/synthetic-boundary-case.ts",
        "plugins/mil-example/src/ui/synthetic-boundary-case.tsx",
    ])("allows the core and its editor in %s", async (filePath) => {
        expect(
            await rulesFiredFor(
                filePath,
                `import "@opencop/mil-std-core";\nimport "@opencop/mil-std-core/editor";\n`,
            ),
        ).not.toContain(RULE);
    });
});

// The MIL-STD import rules match the library's package name, so a file inside the package, an
// `import()` or a type written as `import("…")` would slip past them. These cases fail with
// `mil-std-library-entry-only` off.
describe("the MIL-STD library is imported by its package name, statically", () => {
    const LIBRARY = "@armyc2.c5isr.renderer/mil-sym-ts-web";
    const RULE = "opencop/mil-std-library-entry-only";

    it.each([
        [
            "a file inside it",
            `import { WebRenderer } from "${LIBRARY}/C5Ren.mjs";\nexport const x = WebRenderer;\n`,
        ],
        ["a re-export of a file inside it", `export * from "${LIBRARY}/C5Ren.mjs";\n`],
        ["an import()", `export const load = () => import("${LIBRARY}");\n`],
        ["a type written as import()", `export type R = import("${LIBRARY}").WebRenderer;\n`],
    ])("rejects %s, even in a seam", async (_, code) => {
        for (const filePath of [
            "packages/mil-std-core/src/mil-sym-ts/synthetic-boundary-case.ts",
            "plugins/mil-symbols/src/core/mil-sym-ts/synthetic-boundary-case.ts",
            "plugins/mil-example/src/core/mil-sym-ts/synthetic-boundary-case.ts",
            APP_FEATURE,
        ]) {
            expect(await rulesFiredFor(filePath, code)).toContain(RULE);
        }
    });

    it("allows the package name in a seam", async () => {
        expect(
            await rulesFiredFor(
                "plugins/mil-example/src/core/mil-sym-ts/synthetic-boundary-case.ts",
                `import { WebRenderer } from "${LIBRARY}";\nexport const x = WebRenderer;\n`,
            ),
        ).not.toContain(RULE);
    });

    it.each([
        [
            "a file inside milsymbol",
            `import ms from "milsymbol/index.mjs";\nexport const x = ms;\n`,
        ],
        ["an import() of milsymbol", `export const load = () => import("milsymbol");\n`],
        [
            "a type written as import() of milsymbol",
            `export type S = import("milsymbol").Symbol;\n`,
        ],
    ])("rejects %s, even in its seam", async (_, code) => {
        for (const filePath of [
            "packages/mil-std-core/src/milsymbol/synthetic-boundary-case.ts",
            APP_FEATURE,
        ]) {
            expect(await rulesFiredFor(filePath, code)).toContain(RULE);
        }
    });
});

// milsymbol has one seam, in the open core: the mil-sym-ts seams may not import it. These
// cases fail with `paths: [MILSYMBOL_ONLY_IN_ITS_SEAM]` dropped from the seam blocks.
describe("milsymbol is reachable only through the core's milsymbol seam", () => {
    it.each([
        "packages/mil-std-core/src/mil-sym-ts/synthetic-boundary-case.ts",
        "plugins/mil-symbols/src/core/mil-sym-ts/synthetic-boundary-case.ts",
        "plugins/mil-example/src/core/mil-sym-ts/synthetic-boundary-case.ts",
        "plugins/mil-symbols/src/core/__contract__/synthetic.browser.test.ts",
    ])("rejects a milsymbol import in %s", async (filePath) => {
        expect(await rulesFiredFor(filePath, `import "milsymbol";\n`)).toContain(
            "no-restricted-imports",
        );
    });
});

// The open symbols plugin takes the single-point API only; another plugin's seam is not held to
// that list. These cases fail with the symbols plugin's allowlist block removed.
describe("the open @opencop/mil-symbols-plugin", () => {
    const importOf = (name: string) =>
        `import { ${name} } from "@armyc2.c5isr.renderer/mil-sym-ts-web";\nexport const x = ${name};\n`;

    it.each([
        "plugins/mil-symbols/src/core/mil-sym-ts/synthetic-boundary-case.ts",
        "plugins/mil-symbols/src/core/__contract__/synthetic.browser.test.ts",
    ])("keeps the multipoint API out of %s", async (filePath) => {
        for (const name of [
            "WebRenderer",
            "clsRenderer",
            "DrawRules",
            "MODrawRules",
            "DistanceUnit",
        ]) {
            expect(await rulesFiredFor(filePath, importOf(name))).toContain(
                "@typescript-eslint/no-restricted-imports",
            );
        }
    });

    it.each(["MSLookup", "C2DLookup", "SectorModUtils"])("allows %s in its seam", async (name) => {
        expect(
            await rulesFiredFor(
                "plugins/mil-symbols/src/core/mil-sym-ts/synthetic-boundary-case.ts",
                importOf(name),
            ),
        ).not.toContain("@typescript-eslint/no-restricted-imports");
    });

    it("allows the 2525C conversion table in the open core's seam", async () => {
        expect(
            await rulesFiredFor(
                "packages/mil-std-core/src/mil-sym-ts/synthetic-boundary-case.ts",
                importOf("C2DLookup"),
            ),
        ).not.toContain("@typescript-eslint/no-restricted-imports");
    });

    it("leaves the multipoint API to another plugin's seam", async () => {
        expect(
            await rulesFiredFor(
                "plugins/mil-example/src/core/mil-sym-ts/synthetic-boundary-case.ts",
                importOf("WebRenderer"),
            ),
        ).not.toContain("@typescript-eslint/no-restricted-imports");
    });
});

describe.each(["mil-symbols", "mil-example"])(
    "%s reaches the MIL-STD library only through its own core's seam",
    (plugin) => {
        const LIBRARY = `import "@armyc2.c5isr.renderer/mil-sym-ts-web";\n`;
        const OTHER_PLUGIN =
            plugin === "mil-symbols"
                ? "@opencop/mil-example-plugin"
                : "@opencop/mil-symbols-plugin";
        const SEAM = `plugins/${plugin}/src/core/mil-sym-ts/synthetic-boundary-case.ts`;
        const SEAM_TEST = `plugins/${plugin}/src/core/mil-sym-ts/synthetic-case.test.ts`;
        const CONTRACT = `plugins/${plugin}/src/core/__contract__/synthetic.browser.test.ts`;

        it.each([
            `plugins/${plugin}/src/ui/synthetic-boundary-case.tsx`,
            `plugins/${plugin}/src/map/synthetic-boundary-case.ts`,
            `plugins/${plugin}/src/core/synthetic-boundary-case.ts`,
            `plugins/${plugin}/src/core/synthetic-case.test.ts`,
            `plugins/${plugin}/src/ui/synthetic-case.test.tsx`,
        ])("rejects a direct library import from %s", async (filePath) => {
            expect(await rulesFiredFor(filePath, LIBRARY)).toContain("no-restricted-imports");
        });

        it.each([SEAM, SEAM_TEST, CONTRACT])(
            "allows the library import in %s",
            async (filePath) => {
                expect(await rulesFiredFor(filePath, LIBRARY)).not.toContain(
                    "no-restricted-imports",
                );
            },
        );

        // A plugin never imports another: the two share only leaf packages, so each
        // carries its own core.
        it.each([
            `plugins/${plugin}/src/ui/synthetic-boundary-case.tsx`,
            `plugins/${plugin}/src/core/synthetic-boundary-case.ts`,
            `plugins/${plugin}/src/ui/synthetic-case.test.tsx`,
            SEAM,
            SEAM_TEST,
            CONTRACT,
        ])("rejects importing the other MIL-STD plugin from %s", async (filePath) => {
            const fired = await rulesFiredFor(filePath, `import "${OTHER_PLUGIN}";\n`);
            expect(fired).toContain("no-restricted-imports");
        });

        // The seam blocks restate the plugin rules without the library ban; a block that
        // forgot to restate them would let the seam reach host source or the SDK.
        it.each([
            ["~/features/map/thing", SEAM],
            ["~/features/map/thing", SEAM_TEST],
            ["~/features/map/thing", CONTRACT],
            ["@opencop/plugin-sdk", SEAM],
        ])("still rejects %s from %s", async (specifier, filePath) => {
            const fired = await rulesFiredFor(filePath, `import "${specifier}";\n`);
            expect(fired).toContain("no-restricted-imports");
        });
    },
);

describe("the interaction session shape and derivations stay pure", () => {
    const SESSION_FILE = "packages/app/src/features/map/interaction-runtime/session/session.ts";
    const DERIVE_FILE =
        "packages/app/src/features/map/interaction-runtime/arbitration/derive/synthetic-case.ts";
    const SESSION_DERIVE_FILE =
        "packages/app/src/features/map/interaction-runtime/session/derive/synthetic-case.ts";

    it.each([SESSION_FILE, DERIVE_FILE, SESSION_DERIVE_FILE])(
        "rejects an app-alias import from %s",
        async (file) => {
            const fired = await rulesFiredFor(
                file,
                `import { useMapStore } from "~/features/map/core/map.store";\nexport const t = useMapStore;\n`,
            );
            expect(fired).toContain("no-restricted-imports");
        },
    );

    it.each([SESSION_FILE, DERIVE_FILE])(
        "rejects a non-leaf @opencop package from %s",
        async (file) => {
            const fired = await rulesFiredFor(
                file,
                `import { Registry } from "@opencop/contributions/host";\nexport const t = Registry;\n`,
            );
            expect(fired).toContain("no-restricted-imports");
        },
    );

    it.each([SESSION_FILE, DERIVE_FILE])("rejects framework imports from %s", async (file) => {
        const fired = await rulesFiredFor(file, `import "zustand";\n`);
        expect(fired).toContain("no-restricted-imports");
    });

    it("allows the leaf packages and the sibling session shape", async () => {
        const fired = await rulesFiredFor(
            DERIVE_FILE,
            `import type { Element } from "@opencop/elements";\n` +
                `import { resolveClaims, type ToolDescriptor } from "@opencop/tools";\n` +
                `import type { Session } from "../../session/session";\n` +
                `export type T = [Element, ToolDescriptor, Session, typeof resolveClaims];\n`,
        );
        expect(fired).not.toContain("no-restricted-imports");
    });
});

describe("only commands write the interaction session", () => {
    const COMMANDS = "packages/app/src/features/map/interaction-runtime/session/commands.ts";
    const TEST_HELPER = "packages/app/src/test/interaction.ts";
    const RUNTIME_FILE =
        "packages/app/src/features/map/interaction-runtime/arbitration/synthetic-case.ts";
    const APP_TEST = "packages/app/src/features/map/synthetic-case.test.tsx";

    const aliasedWriter = `import { setSession } from "~/features/map/interaction-runtime/session/interaction.store";\nexport const w = setSession;\n`;
    const relativeWriter = `import { bumpRev } from "../session/interaction.store";\nexport const w = bumpRev;\n`;
    const readers =
        `import { getInteractionState, subscribeInteraction, useInteraction } from "~/features/map/interaction-runtime/session/interaction.store";\n` +
        `export const r = [getInteractionState, subscribeInteraction, useInteraction];\n`;

    it("rejects an app feature importing a writer by alias", async () => {
        expect(await rulesFiredFor(APP_FEATURE, aliasedWriter)).toContain("no-restricted-syntax");
    });

    it("rejects a runtime module importing a writer relatively", async () => {
        expect(await rulesFiredFor(RUNTIME_FILE, relativeWriter)).toContain("no-restricted-syntax");
    });

    it("rejects an app test importing a writer — tests go through ~/test/interaction", async () => {
        expect(await rulesFiredFor(APP_TEST, aliasedWriter)).toContain("no-restricted-syntax");
    });

    it("allows commands.ts and the test helper", async () => {
        expect(await rulesFiredFor(COMMANDS, aliasedWriter)).not.toContain("no-restricted-syntax");
        expect(await rulesFiredFor(TEST_HELPER, aliasedWriter)).not.toContain(
            "no-restricted-syntax",
        );
    });

    it("refuses an app feature reading the store, and leaves a test and the runtime alone", async () => {
        expect(await rulesFiredFor(APP_FEATURE, readers)).toContain("no-restricted-syntax");
        expect(await rulesFiredFor(APP_TEST, readers)).not.toContain("no-restricted-syntax");
        expect(await rulesFiredFor(RUNTIME_FILE, readers)).not.toContain("no-restricted-syntax");
    });

    it("allows an app feature reading through the selectors", async () => {
        const throughSelectors = readers.replace("session/interaction.store", "session/selectors");
        expect(await rulesFiredFor(APP_FEATURE, throughSelectors)).not.toContain(
            "no-restricted-syntax",
        );
    });
});

/**
 * `boundaries/dependencies` is set to `error`, but it classifies imports by
 * resolving the specifier to a file and silently skips whatever it cannot resolve.
 * Its `import/resolver` is the node resolver with the `.ts`/`.tsx` extensions: it
 * resolves a relative specifier with or without its extension, and **no**
 * `@opencop/*` or `~/*` alias. For an aliased import every one of its
 * cross-package rules is advisory in practice, which is why the guarantees above
 * are specifier-based instead.
 *
 * This test pins that gap deliberately. If the aliased case starts failing, an
 * alias-aware resolver has been configured and the `boundaries` rules became real
 * for aliases too: delete that case, and then decide which of the specifier-based
 * rules above are now redundant.
 */
describe("boundaries/* is weak for aliases, live for relative imports", () => {
    it("does not report boundaries/dependencies for an aliased cross-boundary import", async () => {
        const fired = await rulesFiredFor(
            SHARED_PACKAGE,
            `import { thing } from "~/features/map/thing";\nexport const t = thing;\n`,
        );
        expect(fired).not.toContain("boundaries/dependencies");
    });

    // Weak, not inert: a relative import DOES resolve, with or without its
    // extension, and the dependencies rule errors on it. This pins the fact that
    // deleting eslint-plugin-boundaries would lose a live guard — if a case here
    // ever stops firing, the plugin or its resolver has gone inert and that
    // decision should be revisited.
    it.each([
        "../../../packages/app/src/features/contributions/tool-registry.ts",
        "../../../packages/app/src/features/contributions/tool-registry",
    ])(
        "reports boundaries/dependencies for the relative cross-package import %s",
        async (specifier) => {
            const fired = await rulesFiredFor(PLUGIN_PACKAGE, `import "${specifier}";\n`);
            expect(fired).toContain("boundaries/dependencies");
        },
    );
});

/**
 * A package is imported only through its entry files: the files the `@opencop/*` aliases
 * in `tsconfig.app.json` resolve to, subpath entries included. Like every `boundaries`
 * case, this is live only for relative imports, with or without the extension; an aliased
 * deep import already fails typecheck, because each alias maps to its entry file alone.
 * A file in no element and no file category (`packages/app/src/plugins/`, `i18n/`,
 * `test/`) is not checked by any `boundaries` policy.
 * The target files are real: an import of a missing file does not resolve and is skipped.
 */
describe("another package is imported only through its entry files", () => {
    const UI_FILE = "packages/ui/src/data/synthetic-boundary-case.ts";
    // An app-root file has no element, so the policy's path template renders "!".
    const APP_ROOT = "packages/app/src/synthetic-boundary-case.ts";

    it.each([
        [APP_FEATURE, "../../../../ui/src/data/ColumnPicker.tsx"],
        [APP_ROOT, "../../ui/src/data/ColumnPicker.tsx"],
        [APP_FEATURE, "../../../../contributions/src/plugin/manifest.ts"],
        [SHARED_PACKAGE, "../../ui/src/data/ColumnPicker.tsx"],
        [SHARED_PACKAGE, "../../../plugins/mil-symbols/src/plugin.tsx"],
        [APP_FEATURE, "../../../../ui/src/data/ColumnPicker"],
        [APP_FEATURE, "../../../../contributions/src/plugin/manifest"],
        // A generated `.js` file: the resolver keeps the default extensions after `.ts`/`.tsx`.
        [UI_FILE, "../../../proto/src/ts/elements"],
    ])("rejects %s importing the internal file %s", async (filePath, specifier) => {
        expect(await rulesFiredFor(filePath, `import "${specifier}";\n`)).toContain(
            "boundaries/dependencies",
        );
    });

    it.each([
        [APP_FEATURE, "../../../../ui/src/index.ts"],
        [APP_ROOT, "../../ui/src/index.ts"],
        [SHARED_PACKAGE, "../../ui/src/index.ts"],
        [APP_FEATURE, "../../../../contributions/src/plugin/index.ts"],
        // The resolver resolves a folder to its index file, which is the entry file.
        [APP_FEATURE, "../../../../ui/src"],
        [APP_FEATURE, "../../../../contributions/src/plugin"],
    ])("allows %s importing the entry file %s", async (filePath, specifier) => {
        expect(await rulesFiredFor(filePath, `import "${specifier}";\n`)).not.toContain(
            "boundaries/dependencies",
        );
    });

    it.each([
        [UI_FILE, "./ColumnPicker.tsx"],
        [UI_FILE, "../index.ts"],
        [UI_FILE, "./ColumnPicker"],
    ])("allows %s importing its own package's file %s", async (filePath, specifier) => {
        expect(await rulesFiredFor(filePath, `import "${specifier}";\n`)).not.toContain(
            "boundaries/dependencies",
        );
    });
});

/**
 * The files directly under `packages/app/src` are a file category in `boundaries/files`, not
 * an element: they belong to no element. These cases pin that they keep the verdicts they
 * had as a `mode: "file"` element.
 */
describe("the composition root keeps its boundaries", () => {
    const APP_ROOT = "packages/app/src/synthetic-boundary-case.ts";
    const LAYOUT = "packages/app/src/layouts/synthetic-boundary-case.ts";
    const VIEW = "packages/app/src/views/synthetic-boundary-case.ts";
    const OTHER_FEATURE = "packages/app/src/features/auth/synthetic-boundary-case.ts";

    it.each([
        [VIEW, "../features/plugin-manager/plugin-loader.ts"],
        [APP_ROOT, "../../plugin-sdk/src/index.ts"],
        [VIEW, "../App.tsx"],
    ])("rejects %s importing %s", async (filePath, specifier) => {
        expect(await rulesFiredFor(filePath, `import "${specifier}";\n`)).toContain(
            "boundaries/dependencies",
        );
    });

    it.each([
        [OTHER_FEATURE, "../plugin-manager/plugin-loader.ts"],
        [LAYOUT, "../features/auth/AuthContext.tsx"],
        [APP_ROOT, "./App.tsx"],
        [APP_ROOT, "./features/auth/AuthContext.tsx"],
        [APP_ROOT, "./views/MapView.tsx"],
    ])("allows %s importing %s", async (filePath, specifier) => {
        expect(await rulesFiredFor(filePath, `import "${specifier}";\n`)).not.toContain(
            "boundaries/dependencies",
        );
    });
});

describe("the interaction runtime imports no feature", () => {
    // Infrastructure, not a leaf feature: the runtime declares what it requires
    // in `interaction-runtime/contract.ts` and the host supplies it through
    // `MapManager.bindInteraction`. Features import the runtime; the runtime
    // imports leaf packages and `~/keyboard.util`, nothing under `~/features`.
    const SESSION_MODULE =
        "packages/app/src/features/map/interaction-runtime/session/synthetic-case.ts";
    const ARBITRATION_MODULE =
        "packages/app/src/features/map/interaction-runtime/arbitration/synthetic-case.ts";
    const UMBRELLA_TOP = "packages/app/src/features/map/interaction-runtime/synthetic-case.ts";
    const RUNTIME_TEST =
        "packages/app/src/features/map/interaction-runtime/session/synthetic-case.test.ts";

    const featureImport = `import { useMapStore } from "~/features/map/core/map.store";\nexport const t = useMapStore;\n`;
    const registryImport = `import { getTool } from "~/features/contributions/tool-registry";\nexport const t = getTool;\n`;
    const keyboardUtil = `import { isOverlayOpen } from "~/keyboard.util";\nexport const t = isOverlayOpen;\n`;

    it.each([SESSION_MODULE, ARBITRATION_MODULE, UMBRELLA_TOP])(
        "rejects a feature import from %s",
        async (file) => {
            expect(await rulesFiredFor(file, featureImport)).toContain("no-restricted-imports");
            expect(await rulesFiredFor(file, registryImport)).toContain("no-restricted-imports");
        },
    );

    it("allows ~/keyboard.util, which is not a feature", async () => {
        expect(await rulesFiredFor(ARBITRATION_MODULE, keyboardUtil)).not.toContain(
            "no-restricted-imports",
        );
    });

    it("leaves the runtime's own tests alone — they build their fakes from features", async () => {
        expect(await rulesFiredFor(RUNTIME_TEST, featureImport)).not.toContain(
            "no-restricted-imports",
        );
    });
});

describe("the interaction runtime owns every input source", () => {
    // The router is the app's one keydown listener; the runner binds every
    // contended pointer handler through the sources the manager hands it. A
    // feature that wants a key or a click registers — it does not listen.
    const FEATURE = "packages/app/src/features/events/synthetic-case.tsx";
    const ROUTER =
        "packages/app/src/features/map/interaction-runtime/arbitration/synthetic-case.ts";
    const SESSION_MODULE =
        "packages/app/src/features/map/interaction-runtime/session/synthetic-case.ts";
    const MANAGER = "packages/app/src/features/map/MapManager.ts";
    const FEATURE_TEST = "packages/app/src/features/events/synthetic-case.test.tsx";
    const HARNESS = "packages/app/src/test/synthetic-harness.ts";

    const documentKeydown = `document.addEventListener("keydown", () => {}, true);\n`;
    const windowKeydown = `window.addEventListener("keydown", () => {});\n`;
    const documentKeyup = `document.addEventListener("keyup", () => {});\n`;
    const pointerOnMap = `declare const m: { onMap(e: string, l: () => void): void };\nm.onMap("mousemove", () => {});\n`;
    const cameraOnMap = `declare const m: { onMap(e: string, l: () => void): void };\nm.onMap("moveend", () => {});\n`;
    const deckPick = `declare const m: { onDeck(e: string, l: () => void): void };\nm.onDeck("onClick", () => {});\n`;
    const documentBinding = `declare const m: { onDocument(e: string, l: () => void): void };\nm.onDocument("mouseup", () => {});\n`;

    it("rejects a document or window keydown listener in a feature", async () => {
        expect(await rulesFiredFor(FEATURE, documentKeydown)).toContain("no-restricted-syntax");
        expect(await rulesFiredFor(FEATURE, windowKeydown)).toContain("no-restricted-syntax");
    });

    it("allows the router's own keydown listener, and any other key", async () => {
        expect(await rulesFiredFor(ROUTER, documentKeydown)).not.toContain("no-restricted-syntax");
        expect(await rulesFiredFor(FEATURE, documentKeyup)).not.toContain("no-restricted-syntax");
    });

    it("rejects a keydown listener even inside the runtime's session module — it is arbitration's alone", async () => {
        expect(await rulesFiredFor(SESSION_MODULE, documentKeydown)).toContain(
            "no-restricted-syntax",
        );
    });

    it("rejects a contended onMap event, a deck pick and a document binding in a feature", async () => {
        expect(await rulesFiredFor(FEATURE, pointerOnMap)).toContain("no-restricted-syntax");
        expect(await rulesFiredFor(FEATURE, deckPick)).toContain("no-restricted-syntax");
        expect(await rulesFiredFor(FEATURE, documentBinding)).toContain("no-restricted-syntax");
    });

    it("allows a camera event anywhere", async () => {
        expect(await rulesFiredFor(FEATURE, cameraOnMap)).not.toContain("no-restricted-syntax");
    });

    it("allows the pointer bindings inside the runtime, in the manager that is the source, and in tests", async () => {
        for (const file of [SESSION_MODULE, ROUTER, MANAGER, FEATURE_TEST, HARNESS]) {
            expect(await rulesFiredFor(file, pointerOnMap), file).not.toContain(
                "no-restricted-syntax",
            );
            expect(await rulesFiredFor(file, deckPick), file).not.toContain("no-restricted-syntax");
        }
    });
});

// A native plugin is compiled into the app but held to a plugin's boundary: it
// reaches the host only through its contribution context and the `@opencop/*`
// packages, and only the composition root names it. These cases fail with either
// config block removed.
describe("the host and its native plugins may not import each other", () => {
    const RULE = "@typescript-eslint/no-restricted-imports";
    const HOST_ROOT_FILE = "packages/app/src/synthetic-boundary-case.tsx";
    const PLUGIN_ROOT_FILE = "packages/app/src/plugins/example/synthetic-boundary-case.ts";
    const PLUGIN_NESTED_FILE = "packages/app/src/plugins/example/editors/synthetic-case.tsx";
    const PLUGIN_DEEP_FILE = "packages/app/src/plugins/example/a/b/c/d/e/synthetic-case.ts";

    it.each([
        [APP_FEATURE, "~/plugins/example/install-example"],
        [APP_FEATURE, "../../plugins/example/model"],
        [HOST_ROOT_FILE, "./plugins/example/install-example"],
    ])("rejects host file %s importing %s", async (file, specifier) => {
        expect(await rulesFiredFor(file, `import "${specifier}";\n`)).toContain(RULE);
    });

    it("allows the host the plugin manager, which is not a native plugin", async () => {
        expect(
            await rulesFiredFor(
                APP_FEATURE,
                `import "~/features/plugin-manager/plugin-registrar";\n`,
            ),
        ).not.toContain(RULE);
    });

    it("exempts the composition root and host tests, and no other host file", async () => {
        const importPlugin = `import "~/plugins/example/install-example";\n`;
        for (const file of [
            "packages/app/src/features/contributions/install-built-in-subjects.ts",
            "packages/app/src/features/map/some-other.test.tsx",
        ]) {
            expect(await rulesFiredFor(file, importPlugin), file).not.toContain(RULE);
        }
        expect(
            await rulesFiredFor(
                "packages/app/src/features/contributions/some-other.ts",
                importPlugin,
            ),
        ).toContain(RULE);
    });

    it("lets the consumed-features list import a plugin's feature declaration, and nothing else of it", async () => {
        const file = "packages/app/src/features/contributions/consumed-features.ts";
        expect(
            await rulesFiredFor(file, `import "~/plugins/example/example.feature";\n`),
        ).not.toContain(RULE);
        expect(
            await rulesFiredFor(file, `import "~/plugins/example/install-example";\n`),
        ).toContain(RULE);
        expect(
            await rulesFiredFor(
                "packages/app/src/features/contributions/some-other.ts",
                `import "~/plugins/example/example.feature";\n`,
            ),
        ).toContain(RULE);
    });

    it.each([
        [PLUGIN_ROOT_FILE, "~"],
        [PLUGIN_ROOT_FILE, "~/features/map/core/map.store"],
        [PLUGIN_ROOT_FILE, "~/queryClient"],
        [PLUGIN_ROOT_FILE, "~/plugins/example/model"],
        [PLUGIN_ROOT_FILE, "../other/model"],
        [PLUGIN_ROOT_FILE, "../../features/map/core/map.store"],
        [PLUGIN_ROOT_FILE, "../../queryClient"],
        [PLUGIN_NESTED_FILE, "../../other/model"],
        [PLUGIN_NESTED_FILE, "../../../queryClient"],
        [PLUGIN_NESTED_FILE, "../../../views/MapView"],
        [PLUGIN_DEEP_FILE, "../../../../../../../queryClient"],
    ])("rejects native-plugin file %s importing %s", async (file, specifier) => {
        expect(await rulesFiredFor(file, `import "${specifier}";\n`)).toContain(RULE);
    });

    it("lets a native plugin's tests reach the host's registries and test harness, and only its tests", async () => {
        const code = `import "~/test";\nimport "~/features/contributions/details-registry";\n`;
        expect(
            await rulesFiredFor("packages/app/src/plugins/example/editors/thing.test.tsx", code),
        ).not.toContain(RULE);
        expect(await rulesFiredFor(PLUGIN_NESTED_FILE, code)).toContain(RULE);
    });

    it("allows a native plugin its own files, however deep, and the @opencop packages", async () => {
        const packages = `import "@opencop/contributions";\nimport "@opencop/tools";\n`;
        expect(
            await rulesFiredFor(
                PLUGIN_ROOT_FILE,
                `import "./model";\nimport "./editors/x";\n${packages}`,
            ),
        ).not.toContain(RULE);
        expect(
            await rulesFiredFor(
                PLUGIN_NESTED_FILE,
                `import "./x";\nimport "../model";\n${packages}`,
            ),
        ).not.toContain(RULE);
        expect(
            await rulesFiredFor(
                "packages/app/src/plugins/example/a/b/c/synthetic-case.ts",
                `import "../../../model";\n`,
            ),
        ).not.toContain(RULE);
    });
});

// `@opencop/utils` is the one package every other package may import, so it must
// import none of them. These cases fail with its config block removed.
describe("@opencop/utils imports none of our packages, no React and no i18n instance", () => {
    const RULE = "@typescript-eslint/no-restricted-imports";
    const UTILS_FILE = "packages/utils/src/formatting/synthetic-boundary-case.ts";

    it.each([
        "@opencop/elements",
        "@opencop/layers",
        "react",
        "react-dom/client",
        "i18next",
        "react-i18next",
    ])("rejects %s", async (specifier) => {
        expect(await rulesFiredFor(UTILS_FILE, `import "${specifier}";\n`)).toContain(RULE);
    });

    it("rejects host source", async () => {
        expect(await rulesFiredFor(UTILS_FILE, `import "~/queryClient";\n`)).toContain(
            "no-restricted-imports",
        );
    });

    it("allows third-party libraries, its own modules, and a type-only i18next import", async () => {
        const code =
            `import { length } from "@turf/turf";\nimport { MILS_PER_DEGREE } from "../units/angle";\n` +
            `import type { TFunction } from "i18next";\nexport const x = [length, MILS_PER_DEGREE];\nexport type T = TFunction;\n`;
        expect(await rulesFiredFor(UTILS_FILE, code)).not.toContain(RULE);
    });

    it("lets its own tests import other packages", async () => {
        expect(
            await rulesFiredFor(
                "packages/utils/src/formatting/synthetic.test.ts",
                `import "@opencop/elements";\n`,
            ),
        ).not.toContain(RULE);
    });
});

// The design system knows no subject. These cases fail with its block removed.
describe("@opencop/ui imports no plugin and no MIL-STD code", () => {
    const RULE = "@typescript-eslint/no-restricted-imports";

    it.each([
        ["@opencop/mil-symbols-plugin", "packages/ui/src/surfaces/synthetic-boundary-case.tsx"],
        ["@opencop/mil-example-plugin", "packages/ui/src/data/synthetic-boundary-case.test.tsx"],
        ["@opencop/mil-std-core", "packages/ui/src/surfaces/synthetic-boundary-case.tsx"],
        ["@opencop/mil-std-core/editor", "packages/ui/src/data/synthetic-boundary-case.tsx"],
    ])("rejects %s from %s", async (specifier, file) => {
        const fired = await rulesFiredFor(file, `import "${specifier}";\n`);
        expect(fired).toContain(RULE);
    });

    it("allows the other leaf packages", async () => {
        const fired = await rulesFiredFor(
            "packages/ui/src/surfaces/synthetic-boundary-case.tsx",
            `import "@opencop/utils";\n`,
        );
        expect(fired).not.toContain(RULE);
    });
});

// Filter rules are generic: every field, with its path and its symbol rules,
// arrives from the provider. These cases fail with its block removed.
describe("filter rules in @opencop/ui know no field", () => {
    const FILTER_FILE = "packages/ui/src/data/FilterRules/synthetic-boundary-case.ts";

    it("rejects importing the plugin that owns the SIDC fields", async () => {
        const fired = await rulesFiredFor(FILTER_FILE, `import "@opencop/mil-symbols-plugin";\n`);
        expect(fired).toContain("@typescript-eslint/no-restricted-imports");
    });

    it("rejects naming an element property path", async () => {
        const fired = await rulesFiredFor(
            FILTER_FILE,
            `export const path = "properties.opencop.displayName";\n`,
        );
        expect(fired).toContain("no-restricted-syntax");
    });

    it("allows the generic predicate language", async () => {
        const fired = await rulesFiredFor(
            FILTER_FILE,
            `import { v4 } from "uuid";\nexport const id = v4();\n`,
        );
        expect(fired).not.toContain("@typescript-eslint/no-restricted-imports");
        expect(fired).not.toContain("no-restricted-syntax");
    });
});

// Nearly every package imports `@opencop/elements`, so it imports only the lowest
// tier. These cases fail with its block removed.
describe("@opencop/elements imports only utils among our packages", () => {
    const RULE = "@typescript-eslint/no-restricted-imports";
    const ELEMENTS_FILE = "packages/elements/src/types/synthetic-boundary-case.ts";

    it.each(["@opencop/layers", "@opencop/tools", "@opencop/ui", "@opencop/utils-extra"])(
        "rejects %s",
        async (specifier) => {
            expect(await rulesFiredFor(ELEMENTS_FILE, `import "${specifier}";\n`)).toContain(RULE);
        },
    );

    it("allows utils", async () => {
        const code = `import "@opencop/utils";\n`;
        expect(await rulesFiredFor(ELEMENTS_FILE, code)).not.toContain(RULE);
    });
});

// The host names no element type: each type's subject contributes what used to
// be a branch in host code. These cases fail with the rule switched off.
describe("the host names no element type", () => {
    const RULE = "opencop/no-element-type-branch";
    const HOST_FILE = "packages/app/src/features/events/synthetic-boundary-case.ts";

    it.each([
        ["an equality test", `export const f = (t: string) => t === "polygon";\n`],
        ["an inequality test", `export const f = (t: string) => "symbol" !== t;\n`],
        [
            "a case label",
            `export const f = (t: string) => { switch (t) { case "arrow": return 1; } return 0; };\n`,
        ],
        [
            "a type guard",
            `declare const Angle: { is(e: unknown): boolean };\nexport const f = (e: unknown) => Angle.is(e);\n`,
        ],
        [
            "a layer-spec rebuild by type",
            `declare const m: { updateLayerSpec(t: string): void };\nm.updateLayerSpec("graphic");\n`,
        ],
        ["a media-icon equality test", `export const f = (t: string) => t === "media-icon";\n`],
        [
            "a media-icon type guard",
            `declare const MediaIcon: { is(e: unknown): boolean };\nexport const f = (e: unknown) => MediaIcon.is(e);\n`,
        ],
        ["a list of types", `export const TYPES = ["line", "polygon"];\n`],
        ["a subject tool's id", `export const TOOL = "pointTool";\n`],
    ])("rejects %s in host code", async (_, code) => {
        expect(await rulesFiredFor(HOST_FILE, code)).toContain(RULE);
    });

    it("rejects a type branch in ingest, which decodes through each type's owner", async () => {
        const code = `export const f = (t: string) => { switch (t) { case "symbol": return 1; } return 0; };\n`;
        expect(
            await rulesFiredFor("packages/ingest/src/synthetic-boundary-case.ts", code),
        ).toContain(RULE);
    });

    it("allows the same in a native plugin and in host tests", async () => {
        const code = `export const f = (t: string) => t === "polygon";\nexport const TOOL = "pointTool";\n`;
        for (const file of [
            "packages/app/src/plugins/example/thing.ts",
            "packages/app/src/features/events/thing.test.ts",
        ]) {
            expect(await rulesFiredFor(file, code), file).not.toContain(RULE);
        }
    });

    it("does not flag a single type name that is not a branch, such as a field name", async () => {
        const code = `export const field = { name: "polygon" };\nexport const t = "symbol";\n`;
        expect(await rulesFiredFor(HOST_FILE, code)).not.toContain(RULE);
    });
});

// A plugin's state is made in install and handed to its registrations, so a reload or a
// second host starts clean. `opencop/no-module-state` refuses state at module scope in a
// plugin package or a native plugin; these fail when the rule is turned off.
describe("a plugin keeps no state at module scope", () => {
    const STATE = "opencop/no-module-state";
    const NATIVE = "packages/app/src/plugins/shapes/synthetic-boundary-case.ts";

    it.each([
        [PLUGIN_PACKAGE, "let count = 0;\nexport const next = () => ++count;\n"],
        [NATIVE, "var seen = false;\nexport const see = () => (seen = true);\n"],
        [
            PLUGIN_PACKAGE,
            "const cache = new Map();\nexport const put = (k, v) => cache.set(k, v);\n",
        ],
        [NATIVE, "const ids = new Set();\nexport const add = (id) => void ids.add(id);\n"],
        [PLUGIN_PACKAGE, "const items = [];\nexport const push = (item) => items.push(item);\n"],
        [NATIVE, "const state = {};\nexport const set = (v) => { state.value = v; };\n"],
        [PLUGIN_PACKAGE, "const store = createSessionStore();\nexport { store };\n"],
        [PLUGIN_PACKAGE, "const useBox = create()(() => ({}));\nexport { useBox };\n"],
        [NATIVE, "const store = createStore()(() => ({}));\nexport { store };\n"],
        [NATIVE, "const st = { a: {} };\nexport const set = (v) => { st.a.v = v; };\n"],
        [
            PLUGIN_PACKAGE,
            "class Box { v = 0; }\nconst box = new Box();\nexport const set = (v) => { box.v = v; };\n",
        ],
        [
            NATIVE,
            "const holder = { seen: new Set() };\nexport const see = (k) => holder.seen.add(k);\n",
        ],
    ])("rejects %s holding state: %s", async (file, code) => {
        expect(await rulesFiredFor(file, code)).toContain(STATE);
    });

    it.each([
        [
            PLUGIN_PACKAGE,
            "const CODES = new Set(['a', 'b']);\nexport const known = (c) => CODES.has(c);\n",
        ],
        [NATIVE, "const LIMITS = { min: 1, max: 2 };\nexport const max = () => LIMITS.max;\n"],
        [
            PLUGIN_PACKAGE,
            "const format = new Intl.NumberFormat('en');\nexport const show = (n) => format.format(n);\n",
        ],
        [NATIVE, "const NESTED = { a: { b: 1 } };\nexport const b = () => NESTED.a.b;\n"],
        [
            NATIVE,
            "export function install() {\n    const cache = new Map();\n    cache.set('a', 1);\n}\n",
        ],
        [APP_FEATURE, "let count = 0;\nexport const next = () => ++count;\n"],
        [
            "plugins/mil-symbols/src/synthetic.test.ts",
            "let count = 0;\nexport const next = () => ++count;\n",
        ],
    ])("allows %s: %s", async (file, code) => {
        expect(await rulesFiredFor(file, code)).not.toContain(STATE);
    });
});

// The interaction runtime's state is made per runtime and handed on, so two runtimes share
// nothing. The same rule covers the runtime's folder; these fail when it is turned off there.
describe("the interaction runtime keeps no state at module scope", () => {
    const STATE = "opencop/no-module-state";
    const RUNTIME = "packages/app/src/features/map/interaction-runtime/arbitration/synthetic.ts";

    it.each([
        "let host = null;\nexport const attach = (h) => (host = h);\n",
        "const owners = new Map();\nexport const register = (k, o) => owners.set(k, o);\n",
        "const store = createStore(() => ({}));\nexport { store };\n",
    ])("rejects runtime state at module scope: %s", async (code) => {
        expect(await rulesFiredFor(RUNTIME, code)).toContain(STATE);
    });

    it("allows a constant the runtime only reads, and state a runtime test holds", async () => {
        expect(
            await rulesFiredFor(
                RUNTIME,
                "const SLOTS = ['session'];\nexport const has = (s) => SLOTS.includes(s);\n",
            ),
        ).not.toContain(STATE);
        expect(
            await rulesFiredFor(
                "packages/app/src/features/map/interaction-runtime/arbitration/synthetic.test.ts",
                "let count = 0;\nexport const next = () => ++count;\n",
            ),
        ).not.toContain(STATE);
    });
});

// The composition root builds the app's host and hands it on; nothing else imports it.
// `opencop/no-app-host-import` resolves the specifier, so these fail with the rule off.
describe("only the composition root imports the app host", () => {
    const ROOT_ONLY = "opencop/no-app-host-import";
    const CONSUMER = "packages/app/src/features/toolbar/synthetic-boundary-case.tsx";

    it.each([
        [CONSUMER, "~/features/contributions/app-host"],
        [CONSUMER, "../contributions/app-host"],
        ["packages/app/src/features/contributions/synthetic.ts", "./app-host"],
    ])("rejects %s importing %s", async (file, specifier) => {
        const code = `import { appHost } from "${specifier}";\nexport const h = appHost;\n`;
        expect(await rulesFiredFor(file, code)).toContain(ROOT_ONLY);
    });

    it.each([
        "packages/app/src/router.tsx",
        "packages/app/src/i18n/config.ts",
        "packages/app/src/features/toolbar/synthetic.test.tsx",
        "packages/app/src/test/synthetic.ts",
    ])("allows %s", async (file) => {
        const code = `import { appHost } from "~/features/contributions/app-host";\nexport const h = appHost;\n`;
        expect(await rulesFiredFor(file, code)).not.toContain(ROOT_ONLY);
    });
});
