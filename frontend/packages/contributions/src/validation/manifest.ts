// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { LEGACY_TYPE_NAMES } from "@opencop/elements";
import type { PluginManifest } from "../plugin/manifest.ts";

/** Every rule a manifest must meet, by stable id. */
export const MANIFEST_RULES = [
    "manifest.id-missing",
    "manifest.id-malformed",
    "manifest.id-reserved",
    "manifest.name-missing",
    "manifest.version-missing",
    "manifest.legacy-types-invalid",
    "manifest.legacy-type-held",
] as const;

export type ManifestRule = (typeof MANIFEST_RULES)[number];

/**
 * The manifest rules a host stops a load on, before running `install`: who the plugin is
 * (every contribution rule is namespaced by its id). On any other manifest problem the host
 * goes on to check the contributions, so every problem is reported in one pass — and still
 * refuses the plugin.
 */
export const STOPPING_MANIFEST_RULES: ReadonlySet<ManifestRule> = new Set([
    "manifest.id-missing",
    "manifest.id-malformed",
    "manifest.id-reserved",
]);

/**
 * One thing wrong with a manifest. Every one makes the host refuse the plugin. Shaped
 * like a contribution `Problem`, so a plugin's checks report one list.
 */
export interface ManifestProblem {
    readonly rule: ManifestRule;
    readonly kind: "manifest";
    readonly severity: "error";
    readonly message: string;
}

/**
 * A plugin id is an owner id, `<namespace>.<name>`: lower-case words joined by
 * hyphens, with at least one dot (`opencop.mil-symbols`, `acme.heatmap`). It
 * cannot contain `:`, which joins an owner to the ids of its contributions. The plugin SDK's
 * package rules (`PLUGIN_ID`) apply the same rule to a plugin package's `opencop.plugin.id`; a
 * test there holds the two equal.
 */
const OWNER_ID = /^[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+(-[a-z0-9]+)*)+$/;

/**
 * Every problem with a plugin's manifest. `reservedOwnerIds` are ids no plugin may
 * take — the host's native plugins' (`NATIVE_OWNER_IDS` in
 * `@opencop/contributions/validation`). `legacyTypeOwner` is the owner the host assigns a
 * legacy type name to now, if any: a claimed name another owner holds is refused. Release
 * compatibility is not a manifest rule: the plugin index checks the plugin package's
 * `@opencop/*` peer version before loading it.
 */
export function validateManifest(
    manifest: PluginManifest,
    reservedOwnerIds: readonly string[],
    legacyTypeOwner: (type: string) => string | undefined = () => undefined,
): ManifestProblem[] {
    const problems: ManifestProblem[] = [];
    const report = (rule: ManifestRule, message: string) =>
        void problems.push({ rule, kind: "manifest", severity: "error", message });
    if (typeof manifest.id !== "string" || manifest.id.length === 0)
        report("manifest.id-missing", "manifest.id missing");
    else if (!OWNER_ID.test(manifest.id))
        report(
            "manifest.id-malformed",
            `manifest.id "${manifest.id}" must be "<namespace>.<name>": lower case, at least one ".", no ":"`,
        );
    else if (reservedOwnerIds.includes(manifest.id))
        report(
            "manifest.id-reserved",
            `manifest.id "${manifest.id}" is reserved by a native plugin`,
        );
    if (typeof manifest.name !== "string" || manifest.name.length === 0)
        report("manifest.name-missing", "manifest.name missing");
    if (typeof manifest.version !== "string")
        report("manifest.version-missing", "manifest.version missing");
    const legacyTypes: unknown = manifest.legacyTypes;
    if (legacyTypes !== undefined) {
        if (!Array.isArray(legacyTypes))
            report("manifest.legacy-types-invalid", "manifest.legacyTypes is not a list");
        else
            for (const [index, type] of legacyTypes.entries()) {
                if (typeof type !== "string" || !LEGACY_TYPE_NAMES.has(type))
                    report(
                        "manifest.legacy-types-invalid",
                        `manifest.legacyTypes: ${JSON.stringify(type)} is not a legacy type name`,
                    );
                else if (legacyTypes.indexOf(type) !== index)
                    report(
                        "manifest.legacy-types-invalid",
                        `manifest.legacyTypes: "${type}" is listed twice`,
                    );
                else {
                    const holder = legacyTypeOwner(type);
                    if (holder !== undefined && holder !== manifest.id)
                        report(
                            "manifest.legacy-type-held",
                            `manifest.legacyTypes: "${type}" is held by "${holder}"`,
                        );
                }
            }
    }
    return problems;
}

/** The legacy type names a manifest claims: its `legacyTypes` that are legacy names. */
export function legacyTypesOf(manifest: PluginManifest): readonly string[] {
    const legacyTypes: unknown = manifest.legacyTypes;
    if (!Array.isArray(legacyTypes)) return [];
    return [
        ...new Set(
            legacyTypes.filter(
                (type): type is string => typeof type === "string" && LEGACY_TYPE_NAMES.has(type),
            ),
        ),
    ];
}
