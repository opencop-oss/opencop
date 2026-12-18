// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The rules for a plugin's imports, shared by the plugin build (`./index.ts`) and the plugin
 * check (`../check-plugin/`). Every import is either **provided** — a module OpenCOP gives
 * every plugin at run time through its import map, left as a bare import — or **bundled** into
 * the plugin. A few modules are neither: the host's own, which a plugin may not use at all.
 * Plain Node runs this file, so it imports nothing.
 */

/**
 * Modules a plugin may neither import from the host nor bundle: deck.gl and luma.gl (the host
 * patches them; a plugin draws through `@opencop/scene`), the API client, the app, the plugin
 * SDK (tests and tooling only) and the host-only entries of `@opencop/contributions`.
 */
const HOST_INTERNAL: readonly RegExp[] = [
    /^@deck\.gl\//,
    /^@luma\.gl\//,
    /^@opencop\/api(\/|$)/,
    /^@opencop\/plugin-sdk(\/|$)/,
    /^@opencop\/app(\/|$)/,
    /^@opencop\/contributions\/(host|validation|containment)$/,
];

/** The package a bare specifier belongs to (`@scope/name` or `name`). */
export function packageOf(specifier: string): string {
    const parts = specifier.split("/");
    return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]!;
}

/**
 * Whether `id` names a package (a bare specifier), not a path, a URL (`node:fs` included) or a
 * virtual module.
 */
export function isPackageSpecifier(id: string): boolean {
    return !/^[./\0~]/.test(id) && !/^[a-z]+:/i.test(id) && !id.startsWith("/");
}

/**
 * Whether `specifier` is a module only the host may use. The release's provided list is built
 * without these, so the rule holds whether or not a list provides one.
 */
export function isHostInternal(specifier: string): boolean {
    return HOST_INTERNAL.some((rule) => rule.test(specifier));
}

/**
 * Why a plugin may not import `specifier`, or null when it may: it is provided (exactly), or
 * no rule covers it (so it is bundled).
 */
export function refusalFor(specifier: string, provided: readonly string[]): string | null {
    if (provided.includes(specifier)) return null;
    if (isHostInternal(specifier))
        return `imports ${specifier}, which only the OpenCOP host may use (a plugin draws through @opencop/scene)`;
    const pkg = packageOf(specifier);
    if (provided.some((entry) => packageOf(entry) === pkg))
        return `imports ${specifier}, which OpenCOP does not provide; import it from a provided entry of ${pkg}`;
    return null;
}
