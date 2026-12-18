// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import eslintReact from "@eslint-react/eslint-plugin";
import js from "@eslint/js";
import queryPlugin from "@tanstack/eslint-plugin-query";
import eslintConfigPrettier from "eslint-config-prettier";
import boundaries from "eslint-plugin-boundaries";
import i18next from "eslint-plugin-i18next";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import { globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";
import { existsSync, globSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";

/**
 * `@tanstack/react-virtual` is stubbed globally for tests (`resolve.alias` in
 * vitest.config.ts → packages/app/src/test/react-virtual-mock.ts), so a per-file
 * `vi.mock` both duplicates it and overrides it with a less faithful copy. Shared
 * between the app-test guard and the leaf-package guard below.
 */
const RESTRICT_VIRTUALIZER_MOCK = {
    selector:
        'CallExpression[callee.object.name="vi"][callee.property.name=/^(mock|doMock)$/] > Literal[value="@tanstack/react-virtual"]',
    message:
        "Don't mock @tanstack/react-virtual — the Vitest config aliases it to the shared stub. Use virtualizerMock from ~/test/react-virtual-mock to set the window or assert item counts.",
};

/**
 * E2E existence probes: `locator.isVisible({ timeout })` silently ignores its
 * timeout (the option is deprecated in Playwright), so the check returns
 * immediately and races the render — an existing row reads as missing, and the
 * spec creates a duplicate the server then rejects. This has bitten the
 * tile-source and layer setup specs. Bare `isVisible()` stays allowed: it makes
 * no promise to wait.
 */
const E2E_ISVISIBLE_IGNORES_TIMEOUT = {
    selector: 'CallExpression[callee.property.name="isVisible"][arguments.length>0]',
    message:
        "isVisible() ignores its `timeout` option, so it races the render. Use `locator.waitFor({ state: 'visible', timeout }).then(() => true).catch(() => false)` for an existence probe, or `expect(locator).toBeVisible({ timeout })` for an assertion.",
};

/**
 * The accessible names of the map toolbar's tools and the mapbar's panel
 * toggles, read from the English locales so a new tool or panel is covered the
 * moment it gets a label: the app's `mapbar.*` (less its overflow trigger), its
 * `toolbar.*Tool` plus the interact mode, and the `toolbar.*` of every plugin under
 * `packages/app/src/plugins/` and `plugins/`.
 */
const OVERFLOW_BAR_LABELS = (() => {
    const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
    const app = readJson("./packages/app/src/locales/en/translation.json");
    const mapbar = Object.entries(app.mapbar)
        .filter(([key]) => key !== "morePanels")
        .map(([, label]) => label);
    const tools = Object.entries(app.toolbar)
        .filter(([key]) => key.endsWith("Tool") || key === "interact")
        .map(([, label]) => label);
    const pluginTools = globSync(
        ["plugins/*/src/locales/en/*.json", "packages/app/src/plugins/*/locales/en/*.json"],
        { cwd: new URL(".", import.meta.url) },
    ).flatMap((path) => Object.values(readJson(`./${path}`).toolbar ?? {}));
    return [...new Set([...mapbar, ...tools, ...pluginTools])];
})();

/**
 * The map toolbar and the mapbar each fold the buttons they cannot fit behind a
 * "more" popover, and which ones fold shifts whenever a tool, plugin, panel or
 * feature flag is added — so a bare `getByRole("button", { name })` for one of
 * them passes until an unrelated change moves it, then fails. Specs and helpers
 * reach them through `map-helpers.ts`, which opens the overflow when needed.
 */
const E2E_OVERFLOW_BAR_BUTTON_BY_NAME = {
    selector: `CallExpression[callee.property.name="getByRole"][arguments.0.value="button"] > ObjectExpression > Property[key.name="name"][value.value=/^(${OVERFLOW_BAR_LABELS.map((label) => label.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")).join("|")})$/]`,
    message:
        "This toolbar tool or mapbar panel may be folded into its bar's overflow popover. Use selectTool / withToolButton / expectToolEnabled / expectToolDisabled or togglePanel / withPanelToggle from e2e/helpers/map-helpers.ts.",
};

/**
 * The interaction session store has two writers — `setSession` and `bumpRev`
 * — and they belong to `features/map/interaction-runtime/session/commands.ts` alone (tests reach them
 * through `~/test/interaction`). Every other module reads: `useInteraction`,
 * `getInteractionState`, `subscribeInteraction`.
 *
 * Encoded as `no-restricted-syntax` because the store is imported by relative
 * AND aliased specifiers, which `no-restricted-imports` cannot name together.
 * Shared between the app-source and app-test blocks because that rule, too,
 * replaces its options wholesale. Pinned by eslint.boundaries.test.ts.
 */
const INTERACTION_WRITERS_ARE_COMMANDS_ONLY = {
    selector:
        "ImportDeclaration[source.value=/interaction\\.store$/] > ImportSpecifier[imported.name=/^(setSession|bumpRev)$/]",
    message:
        "Only features/map/interaction-runtime/session/commands.ts writes the interaction session (tests: ~/test/interaction). " +
        "Read it through features/map/interaction-runtime/session/selectors.",
};

/**
 * Outside the interaction runtime, the session is read through one file,
 * `session/selectors.ts`, never the store itself, so the session's shape can change
 * behind it. Applies to app code outside the runtime and its tests; pinned by
 * eslint.boundaries.test.ts.
 */
const INTERACTION_READS_GO_THROUGH_SELECTORS = {
    selector:
        "ImportDeclaration[source.value=/interaction-runtime\\/session\\/interaction\\.store$/]",
    message:
        "Read the interaction session through features/map/interaction-runtime/session/selectors, not its store.",
};

/**
 * The interaction runtime's keyboard router is the app's ONE `document` keydown
 * listener. A second listener is a party the Escape ladder cannot rank — the
 * events panel kept one, the router's rung silently preempted it, and only a
 * human pressing the key found out. A party that wants a key registers: an
 * Escape claimant (`registerEscapeClaimant`), a chord (`registerKeyBinding`),
 * or the descriptor's `shortcut`. Applies everywhere but `arbitration/`;
 * mirrored by `arbitration/escape-census.test.ts`; pinned by
 * eslint.boundaries.test.ts.
 */
const NO_KEYDOWN_LISTENER_OUTSIDE_ARBITRATION = {
    selector:
        'CallExpression[callee.object.name=/^(document|window)$/][callee.property.name="addEventListener"][arguments.0.value="keydown"]',
    message:
        "The interaction runtime's keyboard router is the one document keydown listener. " +
        "Register instead: ctx.registerEscapeClaimant for Escape, registerKeyBinding for a Ctrl/Cmd chord, " +
        "the descriptor's `shortcut` for a tool letter. See docs/best-practices/interaction-runtime.md.",
};

/**
 * A contended pointer event — a press, move, release, click, double-click or
 * right-click on the map, any deck pick, any capture-phase document event —
 * belongs to whichever slot owns the pointer, and the runner binds that
 * owner's set through the `InteractionSources` value `MapManager.bindInteraction`
 * hands the runtime. A subscription anywhere else is a party the runner cannot
 * arbitrate: bound under a live session, gating itself per event. The public
 * `MapManager.onMap` already takes camera events only and `onDeck` is private,
 * so this is the belt to that type's braces (`as any` and fake hosts pass a
 * type). Applies outside the runtime, the manager and the tests; mirrored by
 * `arbitration/pointer-census.test.ts`; pinned by eslint.boundaries.test.ts.
 */
const NO_CONTENDED_POINTER_SUBSCRIPTION_OUTSIDE_RUNTIME = [
    {
        selector:
            'CallExpression[callee.property.name="onMap"][arguments.0.value=/^(mousedown|mousemove|mouseup|click|dblclick|contextmenu)$/]',
        message:
            "A pointer event belongs to whichever slot owns the pointer; only the interaction runtime binds it. " +
            "Camera events (move, zoom, idle) are free; the pointer's position is MapManager.pointerLngLat(); " +
            "a click on something your feature draws is ctx.registerPointerClaimant. See docs/best-practices/interaction-runtime.md.",
    },
    {
        selector: "CallExpression[callee.property.name=/^(onDeck|onDocument)$/]",
        message:
            "Deck picks and capture-phase document events reach the interaction runtime alone, through MapManager.bindInteraction. " +
            "Hover is the store's to read; a click on something your feature draws is ctx.registerPointerClaimant. " +
            "See docs/best-practices/interaction-runtime.md.",
    },
];

/**
 * Reach the MIL-STD stack only through a MIL-STD core: the shared `@opencop/mil-std-core`
 * (seams `src/mil-sym-ts` and `src/milsymbol`) or a MIL-STD plugin's own `src/core` (seam
 * `src/core/mil-sym-ts`). milsymbol has one seam only, in the open core, so both plugins draw
 * through the same calls.
 *
 * Shared between config blocks because ESLint flat config replaces a rule's
 * options **wholesale** rather than merging them: a later block that re-declares
 * `no-restricted-imports` silently drops every restriction it does not restate.
 */
const MILSYMBOL_ONLY_IN_ITS_SEAM = {
    name: "milsymbol",
    message:
        "Reach milsymbol only through @opencop/mil-std-core (whose seam is src/milsymbol). " +
        "Don't import the library directly.",
};
const MIL_STD_WRAPPER_ONLY = [
    {
        name: "@armyc2.c5isr.renderer/mil-sym-ts-web",
        message:
            "Reach mil-sym-ts-web only through a MIL-STD core: @opencop/mil-std-core, or inside a " +
            "MIL-STD plugin its src/core (whose seam is src/core/mil-sym-ts). Don't import the library directly.",
    },
    MILSYMBOL_ONLY_IN_ITS_SEAM,
];

/** The folders that may import milsymbol: the core's milsymbol seam and its library contract tests. */
const MILSYMBOL_SEAMS = [
    "packages/mil-std-core/src/milsymbol/**",
    "packages/mil-std-core/src/__contract__/**",
];

/**
 * Every folder that may import a MIL-STD rendering library: the shared MIL-STD core's library
 * seams, each MIL-STD plugin's own, and the library contract tests beside each. Only
 * {@link MILSYMBOL_SEAMS} may import milsymbol; the seam blocks below restate that.
 */
const MIL_STD_LIBRARY_SEAMS = [
    "packages/mil-std-core/src/mil-sym-ts/**",
    "packages/mil-std-core/src/milsymbol/**",
    "packages/mil-std-core/src/__contract__/**",
    // Each MIL-STD plugin (a `plugins/mil-*` folder) has its own seam and contract tests.
    "plugins/mil-*/src/core/mil-sym-ts/**",
    "plugins/mil-*/src/core/__contract__/**",
];

/**
 * What the open `@opencop/mil-std-core` may take from the library: its single-point API and the
 * 2525C → 2525D code table (`C2DLookup`), by name. Everything else — the multipoint renderers (`WebRenderer`, `clsRenderer`), their draw
 * rules and units — is rejected, so multipoint rendering cannot move into the open package.
 * Grow the list when the core needs another single-point name. Shared because flat config
 * replaces a rule's options wholesale.
 */
const MIL_STD_CORE_SINGLE_POINT_ONLY = {
    name: "@armyc2.c5isr.renderer/mil-sym-ts-web",
    allowImportNames: [
        "C2DLookup",
        "GENCLookup",
        "isReady",
        "MilStdAttributes",
        "MilStdIconRenderer",
        "Modifiers",
        "MSLookup",
        "SVGLookup",
        "SymbolID",
        "SymbolUtilities",
    ],
    message:
        "@opencop/mil-std-core takes only the library's single-point API: multipoint rendering belongs to another plugin.",
};

/**
 * `@opencop/ui` imports no plugin package and no MIL-STD code, tests included: a subject's
 * data reaches a component as props. Shared because flat config replaces a rule's options wholesale.
 */
const UI_KNOWS_NO_SUBJECT = {
    regex: "^@opencop/(.+-plugin|mil-std-core)(/|$)",
    message:
        "@opencop/ui knows no subject: take the subject's data as props, or keep the component in its plugin.",
};

/**
 * `packages/ui/src/theme/` imports only its own files and npm packages. `docker/Dockerfile` copies
 * the folder alone before `npm ci`, whose postinstall runs Chakra typegen on `theme.ts`, so an
 * import of another folder or workspace package fails the image build while lint, typecheck and
 * the MR pipeline pass.
 */
const THEME_IS_SELF_CONTAINED = {
    regex: "^(\\.\\./|~/|@opencop/)",
    message:
        "theme/ is copied alone for Chakra typegen in docker/Dockerfile: keep what it needs inside theme/.",
};

/**
 * Plugin boundary (hard error): host and shared code must never statically import a plugin
 * package — plugins load at runtime through the plugin manager, which is what keeps every
 * plugin's code out of the host bundle. The ban matches by name, so every `plugins/<name>` package is
 * named `@opencop/<name>-plugin` (pinned by `eslint.boundaries.test.ts`). It has no
 * exception: the loader imports each plugin by its URL in the plugin index. Reaching into a
 * plugin's source by path is the `opencop/no-plugin-source-reach` rule's, which leaves out
 * {@link PLUGIN_FOLDERS_TEST}. That rule also holds this ban for `import()`, which
 * `no-restricted-imports` does not see.
 */
const NO_STATIC_PLUGIN_IMPORTS = [
    {
        group: ["@opencop/*-plugin"],
        message:
            "Do not statically import plugin packages — they load at runtime " +
            "via the plugin manager (this is what keeps plugin code out of the host bundle).",
    },
];

/**
 * A plugin never imports host source (`~`), by alias or by a relative escape into
 * `packages/app`. Shared by every block that re-declares `no-restricted-imports` for
 * plugin files. `opencop/no-plugin-source-reach` holds the `~` ban for `import()`.
 */
const NO_PLUGIN_HOST_SOURCE = [
    {
        // `group` is matched gitignore-style, not minimatch, so a bare `~` already
        // covers every path beneath it and the second entry is belt-and-braces.
        // `~/**` over `~/*` states the intent explicitly; both behave identically
        // here (see eslint.boundaries.test.ts).
        group: ["~", "~/**"],
        message:
            "Plugins must not import host source (~). Depend only on " +
            "@opencop/contributions and shared @opencop/* packages.",
    },
    {
        // A relative path escapes the plugin into host source without ever
        // spelling `~`. Matching the specifier TEXT catches every spelling.
        // `boundaries/dependencies` also errors on the escape, but only from a
        // non-test file into a file it resolves that belongs to an element or file
        // category: not from a test, and not into `plugins/`, `i18n/`, `locales/`
        // or `test/`. Pinned by eslint.boundaries.test.ts.
        group: ["**/app/src/**"],
        message:
            "Plugins must not import host source (relative escape " +
            "into packages/app). Depend only on @opencop/contributions " +
            "and shared @opencop/* packages.",
    },
];

/**
 * No production code imports `@opencop/plugin-sdk`: it holds only tooling — the test
 * hosts (Vitest, Testing Library) and the Node-only checks — so an import outside a test
 * or a script would pull a test framework or Node built-ins into a bundle. The plugin
 * protocol and every contract live in `@opencop/contributions`. One rule for the whole
 * package, applied to the app, shared packages and plugins; tests and the app's test
 * harness are exempt.
 */
const NO_SDK_IN_PRODUCTION = [
    {
        group: ["@opencop/plugin-sdk", "@opencop/plugin-sdk/*"],
        message:
            "Only tests and scripts may import @opencop/plugin-sdk — it is test and CI " +
            "tooling. Take the plugin protocol and the contracts from @opencop/contributions.",
    },
];

/**
 * Barrel files are banned in app code (app-organization Golden Rule 5). Scoped to
 * `~/features/` because it is the only app directory of sub-directories, so a single
 * segment there names a feature's barrel rather than a module.
 */
const NO_APP_BARRELS = [
    {
        // `regex`, not `group`: group patterns use gitignore semantics and would also
        // match every module nested under a feature.
        regex: "^~/features/[^/]+$",
        message:
            "Barrel files are banned in app code. Import the concrete module " +
            "(`~/features/<feature>/<Module>`). See " +
            "docs/best-practices/app-organization/imports.md.",
    },
];

/**
 * Native plugins live in `packages/app/src/plugins/<subject>/`, a sibling of
 * `features/`. The host may not import one, and a native plugin may not import
 * the host: it reaches the host only through its contribution context and the
 * `@opencop/*` packages. Both rules use `@typescript-eslint/no-restricted-imports`
 * — a different rule id from the core `no-restricted-imports` the other blocks
 * re-declare — so no later block replaces their options wholesale. `regex`, not
 * `group`: gitignore-style groups miss deep relative escapes such as
 * `../../../queryClient`.
 *
 * A relative climb is legal only while it stays inside the plugin, so its limit
 * depends on how deep the importing file sits: one block per depth up to
 * `NATIVE_PLUGIN_EXACT_DEPTH`, and files deeper than that get that depth's limit,
 * which over-flags rather than lets an escape through.
 */
const COMPOSITION_ROOT = "packages/app/src/features/contributions/install-built-in-subjects.ts";
/**
 * The host's list of the backend features native plugins read. It may import a native
 * plugin's `*.feature.ts` declaration and nothing else of it: the admin pages and the
 * feature id's type need the declarations whether or not any plugin is installed.
 */
const CONSUMED_FEATURES_ROOT = "packages/app/src/features/contributions/consumed-features.ts";
const HOST_MAY_NOT_IMPORT_A_NATIVE_PLUGIN = [
    {
        regex: "(^|/)plugins(/|$)",
        message:
            "The host may not import a native plugin: it contributes through its install(ctx). " +
            "Only the composition root names native plugins (and the consumed-features list, a plugin's *.feature.ts only).",
    },
];
const NATIVE_PLUGIN_MAY_NOT_IMPORT_THE_HOST = [
    {
        regex: "^~(/|$)",
        message:
            "A native plugin may not import host source (`~`). Use @opencop/* packages and its contribution context.",
    },
];
const NATIVE_PLUGIN_EXACT_DEPTH = 4;
const NATIVE_PLUGIN_TESTS = "packages/app/src/plugins/**/*.test.{ts,tsx}";

/**
 * Every workspace package's entry files, as paths from the web root: the files its
 * `package.json` `exports` map names (`src/index.ts`, plus subpath entries such as
 * `@opencop/contributions/plugin`). The workspaces are the folders the root `workspaces`
 * globs match.
 */
const PACKAGE_ENTRY_FILES = (() => {
    const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
    const { workspaces } = readJson("./package.json");
    return globSync(
        workspaces.map((folder) => `${folder}/package.json`),
        { cwd: new URL(".", import.meta.url) },
    ).flatMap((manifest) => {
        const folder = manifest.replace(/\/package\.json$/, "");
        return Object.values(readJson(`./${manifest}`).exports ?? {}).map(
            (target) => `${folder}/${target.replace(/^\.\//, "")}`,
        );
    });
})();

/** What every shared and leaf package may not import: host source, the SDK, a static plugin. */
const LEAF_PACKAGE_PATTERNS = [
    {
        group: ["~", "~/**"],
        message:
            "Shared and leaf packages must not import host source (~). " +
            "The host and every plugin depend on this package; a host " +
            "import here would make that dependency circular.",
    },
    ...NO_SDK_IN_PRODUCTION,
    ...NO_STATIC_PLUGIN_IMPORTS,
];

/** The leaf packages below `@opencop/elements` in the layering, which never import it. */
const LEAVES_BELOW_ELEMENTS = ["scene", "utils", "proto", "binary", "vec"];

/** The `boundaries` element types that are packages other than the app; list every one. */
const PACKAGE_ELEMENT_TYPES = ["plugin-sdk", "plugin", "packages"];

/** A `boundaries/dependencies` policy: an element of type `from` may import elements of the `to` types. */
const elementPolicy = (from, to) => ({
    from: { element: { type: from } },
    allow: { to: { element: { type: to } } },
});

/**
 * `boundaries` selector for the files directly under `packages/app/src` (the composition
 * root). A file category, not an element: an element is a folder, so a single file can only
 * be described as a file.
 */
const APP_ROOT_FILE = { file: { categories: "app-root" } };

/**
 * The patterns for a native-plugin file `depth` folders below its plugin's root
 * (`plugins/<subject>/x.ts` is depth 0): climbing more than `depth` levels
 * leaves the plugin.
 */
function nativePluginPatterns(depth) {
    return [
        ...NATIVE_PLUGIN_MAY_NOT_IMPORT_THE_HOST,
        {
            regex: `^(\\.\\./){${depth + 1},}`,
            message:
                "A native plugin may not climb out of its own folder: that reaches the host or another plugin.",
        },
    ];
}

/**
 * The host names no element type: what a type looks like, how it is edited and
 * what it shows is its subject's contribution. Flags, in host code:
 * `=== / !==` or `case` on an element-type literal, a type guard
 * (`<Type>.is(…)`), `updateLayerSpec("<type>")`, an array of two or more
 * element-type literals, and a subject tool's id.
 */
const ELEMENT_TYPES = new Set([
    "symbol",
    "graphic",
    "point",
    "line",
    "arrow",
    "angle",
    "polygon",
    "circle",
    "rectangle",
    "ellipse",
    "media-icon",
]);
const ELEMENT_TYPE_GUARDS = new Set([
    "Symbol",
    "Graphic",
    "Point",
    "Line",
    "Arrow",
    "Angle",
    "Polygon",
    "Circle",
    "Rectangle",
    "Ellipse",
    "MediaIcon",
]);
const SHAPE_TOOL_IDS = [
    "pointTool",
    "lineTool",
    "arrowTool",
    "angleTool",
    "polygonTool",
    "circleTool",
    "rectangleTool",
];
// Each as a subject writes it and as the host stores it (`<ownerId>:<id>`).
const SUBJECT_TOOL_IDS = new Set([
    ...SHAPE_TOOL_IDS,
    ...SHAPE_TOOL_IDS.map((id) => `opencop.shapes:${id}`),
    "symbolTool",
    "opencop.mil-symbols:symbolTool",
]);
const isTypeLiteral = (node) => node?.type === "Literal" && ELEMENT_TYPES.has(node.value);
const noElementTypeBranch = {
    meta: {
        type: "problem",
        messages: {
            branch: 'The host branches on element type "{{type}}". Contribute the behaviour from its subject (a renderer field, a details surface, a menu item, a tool\'s edits).',
            guard: "The host narrows by `{{guard}}.is`. Contribute the behaviour from the type's subject.",
            list: "The host lists element types. Derive the list from the registered contributions.",
            tool: 'The host names the subject tool "{{tool}}". Let the subject contribute the action.',
        },
        schema: [],
    },
    create(context) {
        return {
            BinaryExpression(node) {
                if (!["===", "!==", "==", "!="].includes(node.operator)) return;
                const literal = isTypeLiteral(node.left)
                    ? node.left
                    : isTypeLiteral(node.right)
                      ? node.right
                      : null;
                if (literal)
                    context.report({ node, messageId: "branch", data: { type: literal.value } });
            },
            SwitchCase(node) {
                if (isTypeLiteral(node.test))
                    context.report({ node, messageId: "branch", data: { type: node.test.value } });
            },
            CallExpression(node) {
                const callee = node.callee;
                if (callee.type !== "MemberExpression" || callee.property.type !== "Identifier")
                    return;
                if (
                    callee.property.name === "is" &&
                    callee.object.type === "Identifier" &&
                    ELEMENT_TYPE_GUARDS.has(callee.object.name)
                ) {
                    context.report({
                        node,
                        messageId: "guard",
                        data: { guard: callee.object.name },
                    });
                }
                if (
                    callee.property.name === "updateLayerSpec" &&
                    isTypeLiteral(node.arguments[0])
                ) {
                    context.report({
                        node,
                        messageId: "branch",
                        data: { type: node.arguments[0].value },
                    });
                }
            },
            ArrayExpression(node) {
                if (node.elements.filter(isTypeLiteral).length >= 2)
                    context.report({ node, messageId: "list" });
            },
            Literal(node) {
                if (SUBJECT_TOOL_IDS.has(node.value))
                    context.report({ node, messageId: "tool", data: { tool: node.value } });
            },
        };
    },
};

/** The MIL-STD rendering libraries, each reached only through its seams. */
const MIL_STD_LIBRARIES = ["@armyc2.c5isr.renderer/mil-sym-ts-web", "milsymbol"];

/**
 * The specifier literal of a type written as `import("…")`. Newer typescript-estree puts it in
 * `source`; the parser this config loads (8.46) still holds it in `argument.literal`. Drop the
 * `argument` branch once every installed `@typescript-eslint/parser` is 8.5x or later.
 */
const typeImportSource = (node) => node.source ?? node.argument?.literal;

/** A module specifier written as a string or a backtick string with no `${}`; otherwise `null`. */
const specifierOf = (source) =>
    source?.type === "Literal" && typeof source.value === "string"
        ? source.value
        : source?.type === "TemplateLiteral" && source.expressions.length === 0
          ? source.quasis[0].value.cooked
          : null;

/**
 * A MIL-STD rendering library is imported by its package name only, and only statically. The
 * `no-restricted-imports` rules that keep it in its seams and hold the open code to its
 * single-point names match the package name, so a file path inside the package, an `import()`
 * or a type written as `import("…")` would pass them. A rule of its own, because flat config
 * replaces those rules' options wholesale.
 */
const milStdLibraryEntryOnly = {
    meta: {
        type: "problem",
        messages: {
            subpath:
                "Import {{library}} by its package name, not a file inside it, so the MIL-STD import rules can see it.",
            dynamic: "Import {{library}} statically, so the MIL-STD import rules can see it.",
            typeImport:
                'Import types from {{library}} with an `import type` declaration, not `import("…")`, so the MIL-STD import rules can see it.',
        },
        schema: [],
    },
    create(context) {
        const libraryOf = (specifier) =>
            MIL_STD_LIBRARIES.find(
                (library) => specifier === library || specifier?.startsWith(`${library}/`),
            );
        const checkStatic = (node) => {
            const specifier = specifierOf(node.source);
            const library = libraryOf(specifier);
            if (library && specifier !== library)
                context.report({ node, messageId: "subpath", data: { library } });
        };
        const checkDynamic = (node, source) => {
            const library = libraryOf(specifierOf(source));
            if (library) context.report({ node, messageId: "dynamic", data: { library } });
        };
        return {
            ImportDeclaration: checkStatic,
            ExportNamedDeclaration: checkStatic,
            ExportAllDeclaration: checkStatic,
            ImportExpression(node) {
                checkDynamic(node, node.source);
            },
            CallExpression(node) {
                if (node.callee.type === "Identifier" && node.callee.name === "require")
                    checkDynamic(node, node.arguments[0]);
            },
            TSImportType(node) {
                const library = libraryOf(specifierOf(typeImportSource(node)));
                if (library) context.report({ node, messageId: "typeImport", data: { library } });
            },
        };
    },
};

const MIL_STD_CORE = "@opencop/mil-std-core";

/**
 * The MIL-STD packages: the shared core and the plugins built on it, every `plugins/mil-*`
 * folder, so a new MIL-STD plugin joins by its folder name and no list names a plugin.
 */
const MIL_STD_PACKAGES = ["packages/mil-std-core/**", "plugins/mil-*/**"];

/** A relative or `~`-rooted path into the core's folder, which never spells its package name. */
const MIL_STD_CORE_BY_PATH = /^(\.{1,2}|~)\/(.*\/)?mil-std-core\//;

/**
 * `@opencop/mil-std-core` is the MIL-STD plugins' shared leaf: outside the MIL-STD packages,
 * code imports only its `/translations` subpath, which the host registers, and never reaches
 * its folder by path. A rule of its own, because flat config replaces the
 * `no-restricted-imports` rules' options wholesale.
 */
const milStdCoreTranslationsOnly = {
    meta: {
        type: "problem",
        messages: {
            core: `Only the MIL-STD plugins import ${MIL_STD_CORE}; elsewhere import ${MIL_STD_CORE}/translations only.`,
            path: `Do not reach into ${MIL_STD_CORE} by path; import ${MIL_STD_CORE}/translations by name.`,
        },
        schema: [],
    },
    create(context) {
        const check = (node, source) => {
            const specifier = specifierOf(source);
            if (specifier === null) return;
            if (MIL_STD_CORE_BY_PATH.test(specifier)) {
                context.report({ node, messageId: "path" });
                return;
            }
            if (
                (specifier === MIL_STD_CORE || specifier.startsWith(`${MIL_STD_CORE}/`)) &&
                specifier !== `${MIL_STD_CORE}/translations`
            )
                context.report({ node, messageId: "core" });
        };
        return {
            ImportDeclaration: (node) => check(node, node.source),
            ExportNamedDeclaration: (node) => check(node, node.source),
            ExportAllDeclaration: (node) => check(node, node.source),
            ImportExpression: (node) => check(node, node.source),
            TSImportType: (node) => check(node, typeImportSource(node)),
        };
    },
};

/**
 * The file this config leaves out of `opencop/no-plugin-source-reach` (an `ignores` entry): it
 * globs every plugin folder to hold each folder's `package.json` to its entry module (pinned by
 * `eslint.boundaries.test.ts`). Any other file that reaches a plugin folder on purpose says so
 * with a disable comment on that line.
 */
const PLUGIN_FOLDERS_TEST = "packages/app/src/features/plugin-manager/plugin-packages.test.ts";

/** The web root, which the plugin folders (`plugins/<name>/`) sit directly under. */
const WEB_ROOT = import.meta.dirname;
/** Where the host's `~` specifiers point. */
const APP_SOURCE = path.join(WEB_ROOT, "packages/app/src");

/** The web root with every symlink resolved, as every path below is compared in that form. */
const REAL_WEB_ROOT = realpathSync(WEB_ROOT);

/** Real locations of existing folders, so each is resolved once per lint run. */
const REAL_PATHS = new Map();

/**
 * `absolutePath` with every symlink resolved: its deepest existing folder is resolved to its
 * real location and the rest of the path, which need not exist, is kept as written. So a path
 * through a workspace link (`node_modules/@opencop/textbox-plugin` → `plugins/textbox`) or a checkout
 * opened through a symlinked folder (`/tmp` → `/private/tmp`) lands where the file really is.
 */
const realPathOf = (absolutePath) => {
    let existing = absolutePath;
    while (!existsSync(existing) && path.dirname(existing) !== existing)
        existing = path.dirname(existing);
    if (!REAL_PATHS.has(existing)) REAL_PATHS.set(existing, realpathSync(existing));
    return path.join(REAL_PATHS.get(existing), path.relative(existing, absolutePath));
};

/** An absolute path as a `/`-separated path from the web root, with every symlink resolved. */
const fromWebRoot = (absolutePath) =>
    path.relative(REAL_WEB_ROOT, realPathOf(absolutePath)).split(path.sep).join("/");

/** The plugin folder (`plugins/<name>`) an absolute path is really in, or `null`. */
const pluginFolderOf = (absolutePath) => {
    const [top, name] = fromWebRoot(absolutePath).split("/");
    return top === "plugins" && name ? `plugins/${name}` : null;
};

/** A plugin package's name, or a path inside it: what `NO_STATIC_PLUGIN_IMPORTS` bans. */
const PLUGIN_PACKAGE_NAME = /^@opencop\/[^/]+-plugin(\/|$)/;

/** Host source, from the web root: what a plugin may never import. */
const APP_SOURCE_FROM_ROOT = path.relative(WEB_ROOT, APP_SOURCE).split(path.sep).join("/");

/**
 * Nothing reaches into a plugin's source by path: not another plugin, not the host, not the
 * files allowed to import a plugin's entry, tests included. Plugins never share source. A
 * relative or `~` specifier never spells a package name, so the package-name ban cannot see
 * it; this rule resolves the specifier against the importing file instead, so it does not
 * depend on how plugin folders are named, and it needs no file to exist. Static imports,
 * re-exports, `import()`, `import("…")` types and `import.meta.glob` patterns alike (a glob
 * over `plugins/*` lands in no single plugin, so it is always another plugin's folder; a glob
 * pattern that starts with `/` is read from the web root, as Vite reads it). It reads no other
 * string: `vi.mock`, `vi.importActual` and `new URL(…)` paths pass it. It leaves out
 * {@link PLUGIN_FOLDERS_TEST}.
 *
 * It also holds the `no-restricted-imports` bans for `import()`, which that rule does not see:
 * a plugin file never imports host source with `import()`, by `~` or by a relative or
 * root-absolute path that resolves into `packages/app/src`, and no file imports a plugin
 * package (`@opencop/<name>-plugin`) with `import()`. The loader
 * imports plugins by their URL in the plugin index, never by name.
 */
const noPluginSourceReach = {
    meta: {
        type: "problem",
        messages: {
            reach:
                "Do not reach into {{plugin}} by path — plugins never share source. " +
                "Generic code may move to a shared @opencop/* package; subject-specific code is " +
                "copied into each plugin.",
            hostSource:
                "Plugins must not import host source (~ or a path into packages/app), import() " +
                "included. Depend only on " +
                "@opencop/contributions and shared @opencop/* packages.",
            pluginByName:
                "Do not import a plugin package by name, import() included — plugins load at " +
                "runtime by URL from the plugin index.",
        },
        schema: [],
    },
    create(context) {
        const own = pluginFolderOf(context.filename);
        // A root-absolute specifier resolves from the web root, which is Vite's root.
        const isHostSource = (specifier) => {
            if (specifier === "~" || specifier.startsWith("~/")) return true;
            const target = /^\.{1,2}(\/|$)/.test(specifier)
                ? path.resolve(path.dirname(context.filename), specifier)
                : specifier.startsWith("/")
                  ? path.join(WEB_ROOT, specifier)
                  : null;
            if (target === null) return false;
            const relative = fromWebRoot(target);
            return (
                relative === APP_SOURCE_FROM_ROOT || relative.startsWith(`${APP_SOURCE_FROM_ROOT}/`)
            );
        };
        const check = (node, source, isGlob = false) => {
            const specifier = specifierOf(source);
            if (specifier === null) return;
            const target = /^\.{1,2}(\/|$)/.test(specifier)
                ? path.resolve(path.dirname(context.filename), specifier)
                : specifier === "~" || specifier.startsWith("~/")
                  ? path.resolve(APP_SOURCE, specifier.slice(2))
                  : isGlob && specifier.startsWith("/")
                    ? path.join(WEB_ROOT, specifier)
                    : null;
            const plugin = target && pluginFolderOf(target);
            if (plugin && plugin !== own)
                context.report({ node, messageId: "reach", data: { plugin } });
        };
        return {
            ImportDeclaration: (node) => check(node, node.source),
            ExportNamedDeclaration: (node) => check(node, node.source),
            ExportAllDeclaration: (node) => check(node, node.source),
            ImportExpression: (node) => {
                check(node, node.source);
                const specifier = specifierOf(node.source);
                if (specifier === null) return;
                if (own && isHostSource(specifier))
                    context.report({ node, messageId: "hostSource" });
                else if (PLUGIN_PACKAGE_NAME.test(specifier))
                    context.report({ node, messageId: "pluginByName" });
            },
            TSImportType: (node) => check(node, typeImportSource(node)),
            // import.meta.glob(pattern | [patterns], options); a `!` pattern only excludes.
            CallExpression: (node) => {
                const { callee } = node;
                if (
                    callee.type !== "MemberExpression" ||
                    callee.object.type !== "MetaProperty" ||
                    callee.object.property.name !== "meta" ||
                    callee.property.name !== "glob"
                )
                    return;
                const [first] = node.arguments;
                for (const pattern of first?.type === "ArrayExpression" ? first.elements : [first])
                    if (!specifierOf(pattern)?.startsWith("!")) check(node, pattern, true);
            },
        };
    },
};

/** The methods that change a collection or an array in place. */
const MUTATING_METHODS = new Set([
    "push",
    "pop",
    "shift",
    "unshift",
    "splice",
    "sort",
    "reverse",
    "fill",
    "copyWithin",
    "set",
    "add",
    "delete",
    "clear",
]);

/** A store factory: zustand's `create`, `createStore`, or any `create…Store`. */
const STORE_FACTORY = /^create(\w*Store)?$/;

/**
 * Whether `init` makes a store, which holds state whoever writes it: `createFooStore(…)`, and
 * the curried `create<S>()(…)` / `createStore<S>()(…)`.
 */
function isStore(init) {
    if (init?.type !== "CallExpression") return false;
    const callee = init.callee.type === "CallExpression" ? init.callee.callee : init.callee;
    return callee.type === "Identifier" && STORE_FACTORY.test(callee.name);
}

/**
 * Whether `init` makes a value the module could write to: an array, an object, or any
 * instance (`new …`). Only a write reports, so a constant the module only reads passes.
 */
const isWritable = (init) =>
    init?.type === "ArrayExpression" ||
    init?.type === "ObjectExpression" ||
    init?.type === "NewExpression";

/**
 * Whether the reference `identifier` writes through, at any depth of member access:
 * `x.a = …`, `x.a.b[k]++`, `delete x.a`, `x.set(…)`, `x.a.b.add(…)`, `Object.assign(x, …)`.
 */
function writesThrough(identifier) {
    let member = identifier;
    while (member.parent.type === "MemberExpression" && member.parent.object === member)
        member = member.parent;
    if (member !== identifier) {
        const outer = member.parent;
        if (outer.type === "AssignmentExpression" && outer.left === member) return true;
        if (outer.type === "UpdateExpression") return true;
        if (outer.type === "UnaryExpression" && outer.operator === "delete") return true;
        if (
            outer.type === "CallExpression" &&
            outer.callee === member &&
            !member.computed &&
            MUTATING_METHODS.has(member.property.name)
        )
            return true;
    }
    const parent = identifier.parent;
    return (
        parent.type === "CallExpression" &&
        parent.arguments[0] === identifier &&
        parent.callee.type === "MemberExpression" &&
        parent.callee.object.type === "Identifier" &&
        parent.callee.object.name === "Object" &&
        parent.callee.property.name === "assign"
    );
}

/**
 * A plugin, or the interaction runtime, keeps no mutable state at module scope: its state is
 * made where its owner is made — a plugin's `install` (or a gate's `install`), the runtime's
 * `createRuntimeState` — and handed to what reads it, so removing the owner takes it along
 * and a second owner (a reload, a second host or runtime in one test run) starts clean.
 * Refuses a module-level `let` or `var`, a module-level store (`create…Store(…)`, zustand's
 * `create` or `createStore`, curried or not), and a module-level array, object or instance the
 * module writes to at any depth (`set`, `add`, `push`, an assignment). A constant lookup table
 * the module only reads passes. The option names the
 * owner and where its state is made, for the message.
 */
const noModuleState = {
    meta: {
        type: "problem",
        messages: {
            binding:
                "{{owner}} keeps no state at module scope: make '{{name}}' {{made}} and hand it to what reads it.",
            store: "{{owner}} keeps no store at module scope: make '{{name}}' {{made}} and hand it to what reads it.",
            written:
                "{{owner}} does not write to a module-level value: '{{name}}' is written here. Make it {{made}} and hand it to what reads it.",
        },
        schema: [
            {
                type: "object",
                properties: { owner: { type: "string" }, made: { type: "string" } },
                additionalProperties: false,
            },
        ],
    },
    create(context) {
        const { owner = "A plugin", made = "in install (or a gate's install)" } =
            context.options[0] ?? {};
        return {
            "Program:exit"(program) {
                const scope = context.sourceCode.getScope(program);
                const moduleScope =
                    scope.type === "module" ? scope : (scope.childScopes[0] ?? scope);
                for (const variable of moduleScope.variables) {
                    const [definition] = variable.defs;
                    if (definition?.type !== "Variable") continue;
                    const { name } = variable;
                    if (definition.parent.kind !== "const") {
                        context.report({
                            node: definition.name,
                            messageId: "binding",
                            data: { name, owner, made },
                        });
                        continue;
                    }
                    const init = definition.node.init;
                    if (isStore(init)) {
                        context.report({
                            node: definition.name,
                            messageId: "store",
                            data: { name, owner, made },
                        });
                        continue;
                    }
                    if (!isWritable(init)) continue;
                    for (const reference of variable.references)
                        if (!reference.init && writesThrough(reference.identifier))
                            context.report({
                                node: reference.identifier,
                                messageId: "written",
                                data: { name, owner, made },
                            });
                }
            },
        };
    },
};

/**
 * Only the composition root reaches the app's host by import: it builds the host and hands it
 * to what it constructs, as an argument or through `HostProvider`, so nothing else reaches
 * shared host state by importing a module. The root is the router (which hands the host to
 * `HostProviders`) and the i18n bootstrap (which builds it before the first render); tests
 * build their own host. Matches the module by its resolved path, so a relative, `~` or
 * re-exported specifier cannot slip past.
 */
const APP_HOST_MODULE = path.join(APP_SOURCE, "features/contributions/app-host");
const APP_HOST_IMPORTERS = new Set(
    ["router.tsx", "i18n/config.ts"].map((file) => path.join(APP_SOURCE, file)),
);
const noAppHostImport = {
    meta: {
        type: "problem",
        messages: {
            root: "Only the composition root imports the app host. Take the host as an argument, or read it with useAppHost().",
        },
        schema: [],
    },
    create(context) {
        if (APP_HOST_IMPORTERS.has(context.filename)) return {};
        const check = (node, source) => {
            const specifier = specifierOf(source);
            if (specifier === null) return;
            const target = /^\.{1,2}(\/|$)/.test(specifier)
                ? path.resolve(path.dirname(context.filename), specifier)
                : specifier === "~" || specifier.startsWith("~/")
                  ? path.resolve(APP_SOURCE, specifier.slice(2))
                  : null;
            if (target && target.replace(/\.tsx?$/, "") === APP_HOST_MODULE)
                context.report({ node, messageId: "root" });
        };
        return {
            ImportDeclaration: (node) => check(node, node.source),
            ExportNamedDeclaration: (node) => check(node, node.source),
            ExportAllDeclaration: (node) => check(node, node.source),
            ImportExpression: (node) => check(node, node.source),
        };
    },
};

const opencopPlugin = {
    rules: {
        "no-app-host-import": noAppHostImport,
        "no-module-state": noModuleState,
        "no-plugin-source-reach": noPluginSourceReach,
        "no-element-type-branch": noElementTypeBranch,
        "mil-std-library-entry-only": milStdLibraryEntryOnly,
        "mil-std-core-translations-only": milStdCoreTranslationsOnly,
    },
};

export default tseslint.config([
    globalIgnores(["dist", "dist-plugins", "packages/proto/src/ts"]),
    {
        files: ["**/*.{ts,tsx}"],
        extends: [
            js.configs.recommended,
            tseslint.configs.recommended,
            react.configs.flat.recommended,
            react.configs.flat["jsx-runtime"],
            reactHooks.configs.flat["recommended-latest"],
            reactRefresh.configs.vite,
            ...queryPlugin.configs["flat/recommended"],
            eslintReact.configs["recommended-typescript"],
            eslintReact.configs["disable-conflict-eslint-plugin-react"],
        ],
        languageOptions: {
            ecmaVersion: 2020,
            globals: globals.browser,
        },
        settings: {
            react: {
                version: "detect",
            },
        },
        plugins: { i18next },
        rules: {
            // Enforce hooks rules as errors
            "react-hooks/exhaustive-deps": "error",

            // Centralize logging through js-logger (`Logger.get("<category>")`)
            // instead of raw console. For an intentional, permanent console call
            // (e.g. a diagnostic that must bypass the logger), add an explicit
            // `// eslint-disable-line no-console -- <reason>`.
            "no-console": "error",

            // @eslint-react — React 19 context patterns
            "@eslint-react/no-context-provider": "error",
            "@eslint-react/no-use-context": "error",
            "@eslint-react/no-unstable-context-value": "error",
            "@eslint-react/prefer-use-state-lazy-initialization": "error",
            "@eslint-react/hooks-extra/no-direct-set-state-in-use-effect": "error",

            // Catch hardcoded strings that should use t()
            "i18next/no-literal-string": [
                "error",
                {
                    mode: "jsx-only",
                    words: {
                        exclude: [
                            "[0-9!-/:-@\\[-`{-~]+", // Default: ASCII punctuation, numbers, symbols
                            "[A-Z_-]+", // Default: UPPER_CASE constants
                            "[▸▾→←•×°—]+", // UI symbols: disclosure triangles, arrows, bullets, degree, em dash
                            /^[\p{Emoji}\s]+$/u, // Emoji (all Unicode emoji + surrounding whitespace)
                        ],
                    },
                    "jsx-attributes": {
                        include: [
                            // Standard HTML/ARIA
                            "placeholder",
                            "aria-label",
                            "title",
                            "alt",
                            // Dialog text props
                            "message",
                            "confirmLabel",
                            "cancelLabel",
                            "submitLabel",
                            "actionLabel",
                            "loadingText",
                            "secondaryText",
                            // Input/form text props
                            "label",
                            "labelEnd",
                            "emptyMessage",
                            // Display/navigation text props
                            "heading",
                            "content",
                            "tooltip",
                            "buttonLabel",
                            "subtitle",
                            // Table text props
                            "header",
                        ],
                    },
                    callees: {
                        exclude: [
                            // Defaults (specifying callees replaces built-in defaults)
                            "i18n(ext)?",
                            "t",
                            "require",
                            "addEventListener",
                            "removeEventListener",
                            "postMessage",
                            "getElementById",
                            "dispatch",
                            "commit",
                            "includes",
                            "indexOf",
                            "endsWith",
                            "startsWith",
                            // react-hook-form field registration
                            "register",
                            // Chakra UI transition helper
                            "getDefaultTransition",
                            // Luxon date formatting
                            "toFormat",
                        ],
                    },
                },
            ],
        },
    },
    // Package boundary enforcement
    {
        files: ["packages/**/*.{ts,tsx}", "plugins/**/*.{ts,tsx}"],
        plugins: { boundaries },
        settings: {
            "boundaries/elements": [
                { type: "views", pattern: "packages/app/src/views/**" },
                { type: "layouts", pattern: "packages/app/src/layouts/**" },
                { type: "features", pattern: "packages/app/src/features/**" },
                // Plugin architecture element types — MUST precede the packages
                // catch-all (first match wins). A `plugin` is runtime-loaded and
                // unimportable by the host. Each `plugins/<name>` folder is its own
                // element, matched from the web root: `plugins/**` would make the whole
                // folder one element, so a plugin could import another's source, and a
                // suffix match would also take the native plugins in packages/app/src/plugins.
                { type: "plugin-sdk", pattern: "packages/plugin-sdk/**" },
                { type: "plugin", pattern: "plugins/*", partialMatch: false },
                { type: "packages", pattern: "packages/!(app)/**" },
            ],
            "boundaries/files": [{ category: "app-root", pattern: "packages/app/src/*" }],
            "boundaries/ignore": ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
            // Patterns and file paths are relative to this root. Without it they are relative
            // to the linter's cwd, and an editor started in the parent folder misreads them.
            "boundaries/root-path": import.meta.dirname,
            // `boundaries` checks only the imports it can resolve to a file. The node resolver's
            // default extensions are JavaScript ones, so a relative `.ts` import resolved only when
            // it spelled its extension; with `.ts`/`.tsx` added it also resolves an extensionless
            // specifier and a folder's `index`. The list replaces the defaults, so it restates them
            // after the TypeScript ones: an extensionless import of a generated `.js` file still
            // resolves. It knows no `~` alias and reads no package `exports`, so a `~` or
            // `@opencop/*` import is still skipped. Keep `main` out of the workspace `package.json`
            // files: with it, the resolver would land in `node_modules` and call the import external.
            "import/resolver": {
                node: { extensions: [".ts", ".tsx", ".mjs", ".js", ".json", ".node"] },
            },
        },
        rules: {
            "boundaries/dependencies": [
                "error",
                {
                    default: "disallow",
                    // The last policy that matches decides: the internal allow stays first
                    // and the entry-file policy stays last.
                    policies: [
                        { allow: { dependency: { relationship: { to: "internal" } } } },
                        // Packages cannot import from app
                        elementPolicy("packages", ["packages"]),
                        // Features describe their own behaviour with the **leaf**
                        // contracts (`@opencop/tools`, `@opencop/layers`), never with
                        // the plugin SDK: app code that needs the SDK to say what its
                        // own toolbar or renderers are has the dependency backwards.
                        elementPolicy("features", ["packages", "features"]),
                        // Layouts can import from features and packages
                        elementPolicy("layouts", ["features", "packages"]),
                        // Views can import from packages
                        elementPolicy("views", ["packages"]),
                        // App root can import from everything EXCEPT the SDK — it
                        // mounts the plugin runtime, it does not describe plugins.
                        {
                            from: APP_ROOT_FILE,
                            allow: {
                                to: [
                                    APP_ROOT_FILE,
                                    {
                                        element: {
                                            type: ["views", "layouts", "features", "packages"],
                                        },
                                    },
                                ],
                            },
                        },
                        // SDK is standalone contracts; it may lean on shared packages.
                        elementPolicy("plugin-sdk", ["packages"]),
                        // Plugins depend on shared packages only — never host source,
                        // features, or the SDK (test tooling, imported by tests alone).
                        elementPolicy("plugin", ["packages"]),
                        // A package is imported only through its entry files. The path template
                        // keeps a package's imports of its own files out of this policy; for an
                        // importer with no element it renders "!", which matches every package.
                        // It assumes package folder names hold no glob or HTML-escaped characters.
                        {
                            disallow: {
                                to: {
                                    element: {
                                        type: PACKAGE_ELEMENT_TYPES,
                                        path: "!{{ from.element.path }}",
                                    },
                                    file: { path: `!{${PACKAGE_ENTRY_FILES.join(",")}}` },
                                },
                            },
                            message:
                                "{{ to.file.path }} is internal to {{ to.element.path }}. Import the package through its @opencop/* entry instead.",
                        },
                    ],
                },
            ],
        },
    },
    // MIL-STD library seams: enforce seam-only access to mil-sym-ts-web and milsymbol across
    // ALL packages. Each MIL-STD core's seam folder and its library contract suite
    // (`__contract__`, which tests the library itself) are the only permitted
    // importers (MIL_STD_LIBRARY_SEAMS); every other consumer goes through a
    // core — `@opencop/mil-std-core`, or the owning MIL-STD plugin's `src/core`.
    // Reintroducing a direct import anywhere else fails CI — do not add a
    // per-file override; route the consumer through the seam (growing a seam
    // export if needed) instead.
    {
        files: ["packages/**/*.{ts,tsx}", "plugins/**/*.{ts,tsx}"],
        ignores: MIL_STD_LIBRARY_SEAMS,
        rules: {
            "no-restricted-imports": [
                "error",
                {
                    paths: MIL_STD_WRAPPER_ONLY,
                    patterns: NO_STATIC_PLUGIN_IMPORTS,
                },
            ],
        },
    },
    // Plugins must never import host source (`~`). Error-level so it is a
    // guarantee, not the advisory `boundaries` warning.
    {
        files: ["plugins/**/*.{ts,tsx}"],
        ignores: ["**/*.test.{ts,tsx}", ...MIL_STD_LIBRARY_SEAMS],
        rules: {
            "no-restricted-imports": [
                "error",
                {
                    patterns: [
                        ...NO_PLUGIN_HOST_SOURCE,
                        ...NO_STATIC_PLUGIN_IMPORTS,
                        ...NO_SDK_IN_PRODUCTION,
                    ],
                    paths: MIL_STD_WRAPPER_ONLY,
                },
            ],
        },
    },
    // A plugin's tests may use the SDK's test kit; the host-source bans still apply.
    {
        files: ["plugins/**/*.test.{ts,tsx}"],
        ignores: MIL_STD_LIBRARY_SEAMS,
        rules: {
            "no-restricted-imports": [
                "error",
                {
                    patterns: [...NO_PLUGIN_HOST_SOURCE, ...NO_STATIC_PLUGIN_IMPORTS],
                    paths: MIL_STD_WRAPPER_ONLY,
                },
            ],
        },
    },
    // A MIL-STD library seam (MIL_STD_LIBRARY_SEAMS) may import mil-sym-ts-web, and only
    // the milsymbol seams (MILSYMBOL_SEAMS) may import milsymbol; every other plugin
    // restriction still applies, restated because flat config replaces the rule's options
    // wholesale. Production files first, then tests; the milsymbol seams' blocks come last
    // so they win.
    {
        files: MIL_STD_LIBRARY_SEAMS,
        ignores: ["**/*.test.{ts,tsx}"],
        rules: {
            "no-restricted-imports": [
                "error",
                {
                    paths: [MILSYMBOL_ONLY_IN_ITS_SEAM],
                    patterns: [
                        ...NO_PLUGIN_HOST_SOURCE,
                        ...NO_STATIC_PLUGIN_IMPORTS,
                        ...NO_SDK_IN_PRODUCTION,
                    ],
                },
            ],
        },
    },
    {
        files: MIL_STD_LIBRARY_SEAMS.map((seam) => `${seam}/*.test.{ts,tsx}`),
        rules: {
            "no-restricted-imports": [
                "error",
                {
                    paths: [MILSYMBOL_ONLY_IN_ITS_SEAM],
                    patterns: [...NO_PLUGIN_HOST_SOURCE, ...NO_STATIC_PLUGIN_IMPORTS],
                },
            ],
        },
    },
    {
        files: MILSYMBOL_SEAMS,
        ignores: ["**/*.test.{ts,tsx}"],
        rules: {
            "no-restricted-imports": [
                "error",
                {
                    patterns: [
                        ...NO_PLUGIN_HOST_SOURCE,
                        ...NO_STATIC_PLUGIN_IMPORTS,
                        ...NO_SDK_IN_PRODUCTION,
                    ],
                },
            ],
        },
    },
    {
        files: MILSYMBOL_SEAMS.map((seam) => `${seam}/*.test.{ts,tsx}`),
        rules: {
            "no-restricted-imports": [
                "error",
                { patterns: [...NO_PLUGIN_HOST_SOURCE, ...NO_STATIC_PLUGIN_IMPORTS] },
            ],
        },
    },
    // Leaf and shared packages must never import host source (`~`) either. The
    // host and every plugin depend on these packages, so a host import here makes
    // that dependency circular and takes the "one declaration both sides consume"
    // property with it — the thing that lets a native subject move into a plugin
    // as a re-registration rather than a rewrite.
    //
    // Needed as its own specifier rule for the same reason the plugin rule above
    // is: `boundaries/dependencies` cannot resolve the `~` alias, so it is
    // advisory here (pinned by eslint.boundaries.test.ts). Without this block a
    // leaf could import `~/features/...` and lint clean.
    // Flat config replaces a rule's options wholesale, so this block restates the
    // MIL-STD and static-plugin restrictions the general block above applies. It
    // ignores the app and every MIL-STD library seam.
    //
    // Test files are exempt from the `~` rule: a leaf's tests legitimately reach
    // the app's test harness and i18n setup (`~/test`, `~/i18n/config`), which
    // is a test-only dependency and not a runtime edge.
    {
        files: ["packages/**/*.{ts,tsx}"],
        ignores: ["packages/app/**", "**/*.test.{ts,tsx}", ...MIL_STD_LIBRARY_SEAMS],
        rules: {
            "no-restricted-imports": [
                "error",
                { patterns: LEAF_PACKAGE_PATTERNS, paths: MIL_STD_WRAPPER_ONLY },
            ],
        },
    },
    // The leaves below `@opencop/elements` never import it: `@opencop/scene` draws any
    // store's objects through `RenderSource` and owns `ObjectRef`, and the others hold no
    // element at all, so an element import there would point the layering the wrong way.
    // Restates the leaf block's patterns, since flat config replaces a rule's options.
    // Pinned by eslint.boundaries.test.ts.
    {
        files: LEAVES_BELOW_ELEMENTS.map((leaf) => `packages/${leaf}/src/**/*.{ts,tsx}`),
        ignores: ["**/*.test.{ts,tsx}"],
        rules: {
            "no-restricted-imports": [
                "error",
                {
                    patterns: [
                        ...LEAF_PACKAGE_PATTERNS,
                        {
                            group: ["@opencop/elements", "@opencop/elements/**"],
                            message:
                                "This leaf sits below @opencop/elements and must not import it. " +
                                "@opencop/scene reads the objects it draws through RenderSource.",
                        },
                    ],
                    paths: MIL_STD_WRAPPER_ONLY,
                },
            ],
        },
    },
    // App production code never imports `@opencop/plugin-sdk` (NO_SDK_IN_PRODUCTION);
    // its tests and the test harness may, through the block after this one.
    //
    // Specifier-based (`no-restricted-imports`) rather than the `boundaries`
    // dependencies rule, for the same reason as the plugin `~` rule above: this is
    // a guarantee. `boundaries` resolves import specifiers to files and skips the
    // ones it cannot resolve; its `import/resolver` is the node resolver, which
    // reads no package `exports` and knows no `~` alias — so for `@opencop/*` and
    // `~` specifiers (the dominant form) its cross-package rules are advisory. It is weak, not inert: a RELATIVE
    // import, with or without its extension, does resolve and errors. Both facts
    // are pinned by `eslint.boundaries.test.ts`.
    {
        files: ["packages/app/src/**/*.{ts,tsx}"],
        rules: {
            "no-restricted-imports": [
                "error",
                {
                    // Restated, not inherited: this block re-declares the rule, so
                    // omitting these would silently un-ban the MIL-STD stack and the
                    // plugin packages across the whole app.
                    paths: MIL_STD_WRAPPER_ONLY,
                    patterns: [
                        ...NO_STATIC_PLUGIN_IMPORTS,
                        ...NO_SDK_IN_PRODUCTION,
                        ...NO_APP_BARRELS,
                    ],
                },
            ],
        },
    },
    // App tests and the test harness may use the SDK's test kit; everything else applies.
    {
        files: ["packages/app/src/**/*.test.{ts,tsx}", "packages/app/src/test/**/*.{ts,tsx}"],
        rules: {
            "no-restricted-imports": [
                "error",
                {
                    paths: MIL_STD_WRAPPER_ONLY,
                    patterns: [...NO_STATIC_PLUGIN_IMPORTS, ...NO_APP_BARRELS],
                },
            ],
        },
    },
    // The interaction runtime is infrastructure, not a leaf feature: it declares
    // what it requires of its host (`interaction-runtime/contract.ts`) and reaches
    // the map and the app only through the value `MapManager.bindInteraction`
    // hands it. It therefore imports no feature — features import it. The one
    // app-alias import it keeps is `~/keyboard.util`, which is not a feature.
    // Restated fully because `no-restricted-imports` replaces rather than
    // merges; the runtime's own tests are exempt (they build fakes from
    // features). Pinned by eslint.boundaries.test.ts.
    {
        files: ["packages/app/src/features/map/interaction-runtime/**/*.{ts,tsx}"],
        ignores: ["packages/app/src/features/map/interaction-runtime/**/*.test.{ts,tsx}"],
        rules: {
            "no-restricted-imports": [
                "error",
                {
                    paths: MIL_STD_WRAPPER_ONLY,
                    patterns: [
                        ...NO_STATIC_PLUGIN_IMPORTS,
                        ...NO_SDK_IN_PRODUCTION,
                        {
                            group: ["~/features/*", "~/features/**"],
                            message:
                                "the interaction runtime imports no feature — it declares what it needs in interaction-runtime/contract.ts and the host supplies it through MapManager.bindInteraction. Features import the runtime, never the reverse.",
                        },
                    ],
                },
            ],
        },
    },
    // The interaction session shape and its derivations must stay PURE: same
    // input, same answer, no store handle, no map, no React. These are host
    // policy and stay app-side permanently (the tool-facing contract lives in
    // `@opencop/tools`), so the rule is about testability and about keeping
    // arbitration out of the effect layer — not about promotion readiness.
    // Restated fully because `no-restricted-imports` replaces rather than
    // merges (see the note at the top of this file); pinned by
    // eslint.boundaries.test.ts.
    {
        files: [
            "packages/app/src/features/map/interaction-runtime/session/session.ts",
            "packages/app/src/features/map/interaction-runtime/**/derive/**/*.{ts,tsx}",
        ],
        rules: {
            "no-restricted-imports": [
                "error",
                {
                    paths: MIL_STD_WRAPPER_ONLY,
                    patterns: [
                        ...NO_STATIC_PLUGIN_IMPORTS,
                        ...NO_SDK_IN_PRODUCTION,
                        {
                            group: ["~/*", "~/**"],
                            message:
                                "the interaction session shape and derivations are pure — no app-alias imports (host policy, not effects).",
                        },
                        {
                            group: [
                                "@opencop/*",
                                "!@opencop/elements",
                                "!@opencop/tools",
                                "!@opencop/layers",
                                "!@opencop/utils",
                            ],
                            message:
                                "the interaction session shape and derivations may import only the leaf packages: @opencop/elements, @opencop/tools, @opencop/layers, @opencop/utils.",
                        },
                        {
                            group: ["react", "react-*", "zustand", "maplibre-gl", "@deck.gl/*"],
                            message:
                                "the interaction session shape and derivations are framework-free — no React, stores, or map libraries.",
                        },
                    ],
                },
            ],
        },
    },
    // Plugins own their translations (plugin-local i18next namespace bundles), so the
    // host's literal-string rule doesn't police them.
    {
        files: ["plugins/**/*.{ts,tsx}"],
        rules: {
            "i18next/no-literal-string": "off",
        },
    },
    // Theme browser: don't require i18n
    {
        files: ["**/themes/**", "**/ThemeView.tsx"],
        rules: {
            "i18next/no-literal-string": "off",
        },
    },
    // Context modules and route table are not HMR targets
    {
        files: ["**/*Context.{ts,tsx}", "**/app/src/router.tsx"],
        rules: {
            "react-refresh/only-export-components": "off",
        },
    },
    // UI library: whitelist known non-component exports (recipes, hooks, config)
    {
        files: ["packages/ui/src/**/*.{ts,tsx}"],
        rules: {
            "react-refresh/only-export-components": [
                "error",
                {
                    allowConstantExport: true,
                    customHOCs: ["chakra"],
                    allowExportNames: [
                        "toastRecipe",
                        "toaster",
                        "useColorMode",
                        "useColorModeValue",
                        "useDisplayPreferences",
                        "useFilterFields",
                        "DialogContainerContext",
                        "DrawerPanelHeadingContext",
                    ],
                },
            ],
        },
    },
    // Node / test tooling: console is the right output channel here. Build
    // config and Playwright e2e specs run outside the browser app, where the
    // js-logger app logger isn't available — so don't force js-logger on them.
    {
        files: [
            "**/*.config.ts",
            "e2e/**/*.{ts,tsx}",
            "scripts/**/*.{ts,js}",
            "packages/plugin-sdk/src/check/**/*.ts",
            "packages/plugin-sdk/src/check-plugin/**/*.ts",
        ],
        rules: {
            "no-console": "off",
        },
    },
    // Component/hook test harness (`~/test`): infra module, not a fast-refresh
    // boundary, so it re-exports RTL utilities and factories. `_`-prefixed
    // params are the intentional-unused convention in the websocket stub, whose
    // signatures must match the real client.
    {
        files: ["packages/app/src/test/**/*.{ts,tsx}"],
        rules: {
            "react-refresh/only-export-components": "off",
            "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
        },
    },
    // The interaction session's writers stay inside commands.ts (see the
    // constant's note). Non-test app source here; app tests restate it below.
    {
        files: ["packages/app/src/**/*.{ts,tsx}"],
        ignores: [
            "packages/app/src/features/map/interaction-runtime/session/commands.ts",
            "packages/app/src/test/interaction.ts",
        ],
        rules: {
            "no-restricted-syntax": ["error", INTERACTION_WRITERS_ARE_COMMANDS_ONLY],
        },
    },
    // The interaction runtime owns every input source (see the two constants'
    // notes). Feature code — outside the runtime, the manager that IS the
    // source, and the tests that build fakes — may not bind a keydown listener
    // or a contended pointer event. `no-restricted-syntax` replaces its options
    // wholesale, so the writers rule is restated here.
    {
        files: ["packages/app/src/**/*.{ts,tsx}"],
        ignores: [
            "packages/app/src/features/map/interaction-runtime/**",
            "packages/app/src/features/map/MapManager.ts",
            "packages/app/src/test/**",
            "packages/app/src/**/*.test.{ts,tsx}",
        ],
        rules: {
            "no-restricted-syntax": [
                "error",
                INTERACTION_WRITERS_ARE_COMMANDS_ONLY,
                INTERACTION_READS_GO_THROUGH_SELECTORS,
                NO_KEYDOWN_LISTENER_OUTSIDE_ARBITRATION,
                ...NO_CONTENDED_POINTER_SUBSCRIPTION_OUTSIDE_RUNTIME,
            ],
        },
    },
    // Inside the runtime the pointer bindings are legitimate (the session's
    // draw setups and edit interpreter bind through the sources the runner
    // hands them), but a keydown listener still belongs to `arbitration/` alone.
    {
        files: ["packages/app/src/features/map/interaction-runtime/**/*.{ts,tsx}"],
        ignores: [
            "packages/app/src/features/map/interaction-runtime/arbitration/**",
            "packages/app/src/features/map/interaction-runtime/session/commands.ts",
            "packages/app/src/features/map/interaction-runtime/**/*.test.{ts,tsx}",
        ],
        rules: {
            "no-restricted-syntax": [
                "error",
                INTERACTION_WRITERS_ARE_COMMANDS_ONLY,
                NO_KEYDOWN_LISTENER_OUTSIDE_ARBITRATION,
            ],
        },
    },
    // Component/hook test guard: app tests must render through the ~/test harness
    // and must not mock framework libraries or the API client. Mock the HTTP
    // boundary with MSW (server.use) instead. Legitimate system-boundary mocks
    // (websocket/native clients) and narrow internal mocks stay allowed.
    // Encoded as no-restricted-syntax (not no-restricted-imports) so it doesn't
    // replace the mil-sym no-restricted-imports rule on test files.
    {
        files: ["packages/app/**/*.test.{ts,tsx}"],
        rules: {
            "no-restricted-syntax": [
                "error",
                INTERACTION_WRITERS_ARE_COMMANDS_ONLY,
                {
                    // Named form: import { render } from "@testing-library/react".
                    selector:
                        'ImportDeclaration[source.value="@testing-library/react"] > ImportSpecifier[imported.name=/^(render|renderHook)$/]',
                    message:
                        "Import render/renderHook from ~/test to use the app-provider harness, not the raw @testing-library/react exports.",
                },
                {
                    // Namespace form: import * as RTL from "@testing-library/react" (RTL.render).
                    selector:
                        'ImportDeclaration[source.value="@testing-library/react"] > ImportNamespaceSpecifier',
                    message:
                        "Import test utilities from ~/test and use named exports, not a namespace import of the raw @testing-library/react library.",
                },
                {
                    // Matches vi.mock(...) and vi.doMock(...).
                    selector:
                        'CallExpression[callee.object.name="vi"][callee.property.name=/^(mock|doMock)$/] > Literal[value=/^@chakra-ui/]',
                    message:
                        "Don't mock @chakra-ui — render through the ~/test harness and query the real ARIA tree.",
                },
                {
                    selector:
                        'CallExpression[callee.object.name="vi"][callee.property.name=/^(mock|doMock)$/] > Literal[value="react-i18next"]',
                    message:
                        "Don't mock react-i18next — the shared harness supplies real translations; assert user-visible text.",
                },
                {
                    // Matches @opencop/api and any subpath (@opencop/api/...).
                    selector:
                        'CallExpression[callee.object.name="vi"][callee.property.name=/^(mock|doMock)$/] > Literal[value=/^@opencop\\/api/]',
                    message:
                        "Don't mock @opencop/api — register an MSW HTTP handler with server.use so tests exercise the real apiFetch path.",
                },
                RESTRICT_VIRTUALIZER_MOCK,
            ],
        },
    },
    // The virtualizer stub is installed for every Vitest project, so the ban applies to
    // leaf-package tests too — `packages/ui` is where VirtualList and ResourceTable live,
    // and both had their own copy of the mock before it was centralised. The rest of the
    // block above stays app-only (leaf tests can't mount the app-layer render harness).
    {
        files: ["packages/{ui,ingest,layers,elements}/**/*.test.{ts,tsx}"],
        rules: {
            "no-restricted-syntax": ["error", RESTRICT_VIRTUALIZER_MOCK],
        },
    },
    // E2E guards (see the constants' notes). map-helpers.ts owns the overflow-aware
    // toolbar / mapbar lookups, so it alone may name their buttons directly;
    // `no-restricted-syntax` replaces its options wholesale, so it restates the rest.
    {
        files: ["e2e/**/*.{ts,tsx}"],
        ignores: ["e2e/helpers/map-helpers.ts"],
        rules: {
            "no-restricted-syntax": [
                "error",
                E2E_ISVISIBLE_IGNORES_TIMEOUT,
                E2E_OVERFLOW_BAR_BUTTON_BY_NAME,
            ],
        },
    },
    {
        files: ["e2e/helpers/map-helpers.ts"],
        rules: {
            "no-restricted-syntax": ["error", E2E_ISVISIBLE_IGNORES_TIMEOUT],
        },
    },
    {
        // The host may not import a native plugin (see HOST_MAY_NOT_IMPORT_A_NATIVE_PLUGIN).
        files: ["packages/app/src/**/*.{ts,tsx}"],
        ignores: [
            "packages/app/src/plugins/**",
            "packages/app/src/**/*.test.{ts,tsx}",
            COMPOSITION_ROOT,
            CONSUMED_FEATURES_ROOT,
        ],
        rules: {
            "@typescript-eslint/no-restricted-imports": [
                "error",
                { patterns: HOST_MAY_NOT_IMPORT_A_NATIVE_PLUGIN },
            ],
        },
    },
    {
        // The consumed-features list may name a native plugin's feature declaration only.
        files: [CONSUMED_FEATURES_ROOT],
        rules: {
            "@typescript-eslint/no-restricted-imports": [
                "error",
                {
                    patterns: [
                        {
                            regex: "(^|/)plugins(/(?!.*\\.feature$)|$)",
                            message:
                                "The consumed-features list may import a native plugin's *.feature.ts declaration and nothing else of it.",
                        },
                    ],
                },
            ],
        },
    },
    {
        // A native plugin may not import the host (see NATIVE_PLUGIN_MAY_NOT_IMPORT_THE_HOST).
        files: ["packages/app/src/plugins/**/*.{ts,tsx}"],
        // A native plugin's tests run it against the real host registries and the
        // app's test harness: a test-only edge, not a runtime one (the same
        // exemption the leaf packages' tests have).
        ignores: [NATIVE_PLUGIN_TESTS],
        rules: {
            "@typescript-eslint/no-restricted-imports": [
                "error",
                { patterns: nativePluginPatterns(NATIVE_PLUGIN_EXACT_DEPTH) },
            ],
        },
    },
    ...Array.from({ length: NATIVE_PLUGIN_EXACT_DEPTH }, (_, depth) => ({
        files: [`packages/app/src/plugins/*/${"*/".repeat(depth)}*.{ts,tsx}`],
        ignores: [NATIVE_PLUGIN_TESTS],
        rules: {
            "@typescript-eslint/no-restricted-imports": [
                "error",
                { patterns: nativePluginPatterns(depth) },
            ],
        },
    })),
    {
        // `@opencop/elements` is imported by nearly every package, so anything it
        // imports becomes reachable from all of them: only the lowest tier,
        // `@opencop/utils`, which imports none of ours.
        files: ["packages/elements/src/**/*.ts"],
        ignores: ["packages/elements/src/**/*.test.ts"],
        rules: {
            "@typescript-eslint/no-restricted-imports": [
                "error",
                {
                    patterns: [
                        {
                            regex: "^@opencop/(?!utils$)",
                            message:
                                "@opencop/elements imports only @opencop/utils: everything depends on it.",
                        },
                    ],
                },
            ],
        },
    },
    {
        // `@opencop/ui` is what the host and every plugin render with, so it knows no
        // subject: a subject's data reaches its components as props, never as an
        // import of the plugin that owns it. Tests included. The filter-rules block
        // below restates the ban.
        files: ["packages/ui/src/**/*.{ts,tsx}"],
        rules: {
            "@typescript-eslint/no-restricted-imports": [
                "error",
                { patterns: [UI_KNOWS_NO_SUBJECT] },
            ],
        },
    },
    {
        // The theme is built alone during the image's `npm ci` (see THEME_IS_SELF_CONTAINED).
        // Restates the package's plugin ban, which this block's options replace.
        files: ["packages/ui/src/theme/**/*.{ts,tsx}"],
        rules: {
            "@typescript-eslint/no-restricted-imports": [
                "error",
                { patterns: [UI_KNOWS_NO_SUBJECT, THEME_IS_SELF_CONTAINED] },
            ],
        },
    },
    {
        // Filter rules in `@opencop/ui` are the generic predicate language and its
        // builder. What a filter can be about — property paths, the SIDC — arrives as
        // fields from their owners, so this code names neither. Restates the
        // package's plugin ban, which this block's options replace.
        files: ["packages/ui/src/data/FilterRules/**/*.{ts,tsx}"],
        ignores: ["packages/ui/src/data/FilterRules/**/*.test.{ts,tsx}"],
        rules: {
            "@typescript-eslint/no-restricted-imports": [
                "error",
                {
                    patterns: [
                        {
                            ...UI_KNOWS_NO_SUBJECT,
                            message:
                                "Filter rules know no field: a SIDC field is contributed by its owner (registerFilterField).",
                        },
                    ],
                },
            ],
            "no-restricted-syntax": [
                "error",
                {
                    selector: "Literal[value=/^properties\\.opencop/]",
                    message: "Filter rules know no property path: a field names its own path.",
                },
            ],
        },
    },
    {
        // The MIL-STD core is open source: it takes only the library's single-point API, so
        // multipoint rendering belongs to another plugin. Tests included.
        files: ["packages/mil-std-core/src/**/*.{ts,tsx}"],
        rules: {
            "@typescript-eslint/no-restricted-imports": [
                "error",
                { paths: [MIL_STD_CORE_SINGLE_POINT_ONLY] },
            ],
        },
    },
    {
        // The symbols plugin is open source too: its seam takes the core's single-point names
        // plus the catalog's sector modifiers, never multipoint.
        files: ["plugins/mil-symbols/src/**/*.{ts,tsx}"],
        rules: {
            "@typescript-eslint/no-restricted-imports": [
                "error",
                {
                    paths: [
                        {
                            ...MIL_STD_CORE_SINGLE_POINT_ONLY,
                            allowImportNames: [
                                ...MIL_STD_CORE_SINGLE_POINT_ONLY.allowImportNames,
                                "SectorModUtils",
                            ],
                            message:
                                "@opencop/mil-symbols-plugin is open source: it takes only the library's single-point API, and multipoint rendering belongs to another plugin.",
                        },
                    ],
                },
            ],
        },
    },
    {
        // The MIL-STD core's main entry is headless: the editor parts, React and the design
        // system live in its `/editor` subpath. Flat config replaces the block above's options
        // for these files, so the single-point allowlist is restated.
        files: ["packages/mil-std-core/src/**/*.ts"],
        ignores: ["packages/mil-std-core/src/editor/**", "packages/mil-std-core/src/**/*.test.ts"],
        rules: {
            "@typescript-eslint/no-restricted-imports": [
                "error",
                {
                    paths: [MIL_STD_CORE_SINGLE_POINT_ONLY],
                    patterns: [
                        {
                            regex: "^(react(-dom)?|@chakra-ui/.+|@opencop/ui)(/|$)",
                            message:
                                "The @opencop/mil-std-core main entry holds no React: put editor parts in its /editor subpath.",
                        },
                    ],
                },
            ],
        },
    },
    {
        // `@opencop/utils` is the lowest tier: every package may import it, so it
        // imports none of ours, holds no React and no i18n instance (translated
        // text comes in as a `t` argument). Third-party libraries are fine.
        files: ["packages/utils/src/**/*.ts"],
        ignores: ["packages/utils/src/**/*.test.ts"],
        rules: {
            "@typescript-eslint/no-restricted-imports": [
                "error",
                {
                    patterns: [
                        {
                            regex: "^@opencop/",
                            message:
                                "@opencop/utils imports none of our packages: every package depends on it.",
                        },
                        {
                            regex: "^react(-dom)?(/|$)",
                            message:
                                "@opencop/utils holds no React: put a hook or component in its owner's package.",
                        },
                        {
                            regex: "^(react-)?i18next(/|$)",
                            allowTypeImports: true,
                            message:
                                "@opencop/utils holds no i18n instance: take translated text as a `t` argument.",
                        },
                    ],
                },
            ],
        },
    },
    {
        // The host, and ingest: since element types became a registration, ingest decodes
        // every type through its owner's decoders and names none.
        files: ["packages/app/src/**/*.{ts,tsx}", "packages/ingest/src/**/*.{ts,tsx}"],
        ignores: [
            "packages/app/src/plugins/**",
            "packages/app/src/test/**",
            "packages/app/src/**/*.test.{ts,tsx}",
            "packages/ingest/src/test-support/**",
            "packages/ingest/src/**/*.test.{ts,tsx}",
        ],
        plugins: { opencop: opencopPlugin },
        rules: { "opencop/no-element-type-branch": "error" },
    },
    {
        files: ["**/*.{ts,tsx,js,mjs,cjs}"],
        plugins: { opencop: opencopPlugin },
        rules: { "opencop/mil-std-library-entry-only": "error" },
    },
    {
        files: ["**/*.{ts,tsx,js,mjs,cjs}"],
        ignores: MIL_STD_PACKAGES,
        plugins: { opencop: opencopPlugin },
        rules: { "opencop/mil-std-core-translations-only": "error" },
    },
    {
        files: ["packages/**/*.{ts,tsx}", "plugins/**/*.{ts,tsx}"],
        ignores: [PLUGIN_FOLDERS_TEST],
        plugins: { opencop: opencopPlugin },
        rules: { "opencop/no-plugin-source-reach": "error" },
    },
    {
        files: ["packages/app/src/**/*.{ts,tsx}"],
        ignores: [
            "packages/app/src/**/*.test.{ts,tsx}",
            "packages/app/src/test/**",
            "packages/app/src/features/contributions/app-host.ts",
        ],
        plugins: { opencop: opencopPlugin },
        rules: { "opencop/no-app-host-import": "error" },
    },
    {
        // A plugin's state is made in install and handed to its registrations: a reload or a
        // second host starts clean, and the host's removal takes the state along.
        files: ["plugins/**/*.{ts,tsx}", "packages/app/src/plugins/**/*.{ts,tsx}"],
        ignores: [
            "**/*.test.{ts,tsx}",
            "**/*.browser.test.{ts,tsx}",
            "**/test-support/**",
            "**/__contract__/**",
            "**/*.config.{ts,js}",
        ],
        plugins: { opencop: opencopPlugin },
        rules: { "opencop/no-module-state": "error" },
    },
    {
        // The interaction runtime's state is made by `createRuntimeState` and handed to every
        // function that reads it: two runtimes share nothing, and a test builds its own.
        files: ["packages/app/src/features/map/interaction-runtime/**/*.{ts,tsx}"],
        ignores: ["packages/app/src/features/map/interaction-runtime/**/*.test.{ts,tsx}"],
        plugins: { opencop: opencopPlugin },
        rules: {
            "opencop/no-module-state": [
                "error",
                { owner: "The interaction runtime", made: "in createRuntimeState (state.ts)" },
            ],
        },
    },
    // this will turn off any formatting rules that conflict with prettier
    eslintConfigPrettier,
]);
