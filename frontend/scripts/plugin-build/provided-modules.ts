// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// The modules the host provides to plugins at run time, one instance each: the import map's
// specifiers. A plugin build (the SDK's `opencopPlugin`) leaves exactly these external, so every
// import of one stays a bare import the browser resolves through the host's import map;
// anything else a plugin imports is bundled into it, except a host-internal module, which the
// build refuses (the rules: `@opencop/plugin-sdk/vite`).
import { readFileSync } from "node:fs";
import path from "node:path";
import { isHostInternal } from "@opencop/plugin-sdk/vite";

const root = path.resolve(import.meta.dirname, "../..");

/**
 * The plugin-facing workspace packages (folders under `packages/`): every entry in their
 * `exports` is provided, except the entries the SDK's host-internal rule names.
 */
export const PLUGIN_FACING: readonly string[] = [
    "contributions",
    "ui",
    "tools",
    "elements",
    "scene",
    "layers",
    "utils",
    "mil-std-core",
];

/**
 * Third-party modules that must be one instance across the host and every plugin: React (a
 * second copy breaks hooks), Emotion and Chakra (one theme, one style cache), React Query (one
 * client), i18next (one translation registry), mil-sym-ts (large, and shared by the MIL-STD
 * plugins) and js-logger (one log configuration). Exact specifiers, subpaths included.
 */
const THIRD_PARTY = [
    "react",
    "react/jsx-runtime",
    "react-dom",
    "react-dom/client",
    "@emotion/react",
    "@chakra-ui/react",
    "@tanstack/react-query",
    "i18next",
    "react-i18next",
    "@armyc2.c5isr.renderer/mil-sym-ts-web",
    "js-logger",
];

/** Every `exports` entry of the plugin-facing packages as a specifier, host-internal ones included. */
export function workspaceEntries(): string[] {
    return PLUGIN_FACING.flatMap((dir) => {
        const pkg = JSON.parse(readFileSync(path.join(root, "packages", dir, "package.json"), "utf8")) as {
            name: string;
            exports?: Record<string, string>;
        };
        return Object.keys(pkg.exports ?? {}).map((key) => (key === "." ? pkg.name : `${pkg.name}/${key.slice(2)}`));
    });
}

/**
 * Every provided specifier, sorted: the import map's keys. The workspace entries pass through
 * the SDK's host-internal rule, the same rule the plugin build refuses by, so a module that
 * rule names is never provided and never slips past the refusal.
 */
export const PROVIDED: readonly string[] = [
    ...THIRD_PARTY,
    ...workspaceEntries().filter((spec) => !isHostInternal(spec)),
].sort();

export { packageOf } from "@opencop/plugin-sdk/vite";

/** The Rollup entry name of a specifier's facade. */
export const facadeName = (specifier: string): string =>
    `provided__${specifier.replace(/^@/, "").replace(/[/.]/g, "_")}`;
