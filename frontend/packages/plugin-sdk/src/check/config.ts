// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The namespace an unprefixed key resolves in at run time: the host app's, which is i18next's
 * default. Every other owner names the namespace of each key it uses (`<namespace>:<key>`),
 * so an unprefixed key in its code is one it may not use.
 *
 * A copy of `@opencop/contributions/validation`'s `HOST_NAMESPACE`, which the host checks a
 * registration with: plain Node, which runs the checker, resolves no `@opencop/*` path. A test
 * holds the two equal.
 */
export const HOST_NAMESPACE = "translation";

/**
 * One owner of translated strings: the code whose keys it owns and the bundles they live in.
 * Every owner is checked the same way — the host, a shared package, a native or a plugin.
 * Discovery (`discover.ts`) finds them from the layout.
 */
export interface TranslationOwner {
    /** Names the owner in every report: `host`, `ui`, `shapes`. */
    readonly name: string;
    /**
     * Each namespace it owns, to the path of its bundle from the root, with `{{language}}`
     * for the locale (`packages/ui/src/locales/{{language}}/common.json`).
     */
    readonly bundles: Readonly<Record<string, string>>;
    /** Globs of the source files whose keys it owns. None: its bundles are vocabulary only. */
    readonly sources?: readonly string[];
    /** Globs under {@link sources} that belong to another owner. */
    readonly ignore?: readonly string[];
    /** Other owners' namespaces its code may name by prefix (`common:save`). */
    readonly uses?: readonly string[];
    /**
     * Its namespaces whose keys are only ever computed, typed `Record<string, string>` in the
     * generated key types because no type can check a computed key.
     */
    readonly untyped?: readonly string[];
    /**
     * Where this owner's own generated key types go, from the root, when it types its
     * namespaces itself (an owner under a folder the root `package.json` lists in
     * `i18nSelfTypedFolders`); absent, the host's generated file types them.
     */
    readonly types?: string;
}

/** Every owner a check run covers, and the locales each must have, as discovered under a root. */
export interface TranslationConfig {
    /** The locale whose bundle defines the keys; the others must match it. */
    readonly primaryLocale: string;
    readonly secondaryLocales: readonly string[];
    readonly owners: readonly TranslationOwner[];
    /**
     * Where the host's generated key types are written, from the root; absent without a host.
     * The key check over every owner fails when the file is stale, and rewrites it with `write`;
     * it does the same for each owner's own file ({@link TranslationOwner.types}).
     */
    readonly types?: string;
}

/** The checks: keys the code uses exist, and every locale's bundle is complete. */
export type TranslationCheck = "keys" | "completeness";

export const TRANSLATION_CHECKS: readonly TranslationCheck[] = ["keys", "completeness"];

/** `template` with its `{{language}}` placeholder filled. */
export function bundlePath(template: string, locale: string): string {
    return template.replaceAll("{{language}}", locale);
}

/** Every locale `config` covers, the primary first. */
export function localesOf(config: TranslationConfig): string[] {
    return [config.primaryLocale, ...config.secondaryLocales];
}
