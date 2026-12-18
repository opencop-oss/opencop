// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, beforeEach } from "vitest";
import { OWNER_COMPOSITION, PluginManager } from "@opencop/contributions/host";
import { type PluginInstallContext } from "@opencop/contributions/plugin";

import {
    contributionValidators,
    errorsOf,
    formatProblem,
    namesAString,
    validateContributionSet,
    type Contributions,
    type ContributionKind,
} from "@opencop/contributions/validation";
import {
    CONTRIBUTION_FIXTURES,
    FIXTURE_PLUGIN_ID,
    FIXTURE_TRANSLATIONS,
    MANIFEST_FIXTURES,
    VALID_CONTRIBUTIONS,
    REFERENCED_CONTRIBUTIONS,
    VALID_MANIFEST,
} from "@opencop/contributions/validation";
import { i18n } from "~/i18n/config";

import { createPluginRegistrar } from "./plugin-registrar";
import { getAllTools, getElementMapperEntries, getRegisteredFilterFields } from "~/test/registries";
import { testHost } from "~/test/host";
import { CONTRIBUTION_KINDS, registerAs } from "~/test/plugin-register";

/**
 * The real host refuses a plugin for exactly the problems the shared validators list —
 * so a plugin whose own checks pass is one this host loads. Each fixture is loaded as a
 * plugin through the real {@link PluginManager} and the real host services.
 */

/** The app host's legacy type owners, by name. */
const LEGACY_OWNERS = new Map<string, string>(Object.entries(OWNER_COMPOSITION.legacyTypeOwners));
const MANIFEST = { ...VALID_MANIFEST, id: FIXTURE_PLUGIN_ID };

/** A plugin that contributes `items` of `kind`, with its own bundle alongside. */
function pluginOf(kind: ContributionKind, items: readonly object[]) {
    return {
        manifest: MANIFEST,
        install: (ctx: PluginInstallContext) => {
            if (kind !== "translations") ctx.registerTranslations(FIXTURE_TRANSLATIONS);
            // What the valid items name among their owner's own: a tool, a pipeline.
            if (kind !== "tools")
                for (const tool of REFERENCED_CONTRIBUTIONS.tools) ctx.registerTool(tool as never);
            if (kind !== "pipelines")
                for (const pipeline of REFERENCED_CONTRIBUTIONS.pipelines)
                    ctx.registerPipeline(pipeline as never);
            for (const item of items) registerAs(ctx, kind, item);
        },
    };
}

const isPluginKind = (kind: string): kind is ContributionKind =>
    Object.hasOwn(contributionValidators, kind);

let manager: PluginManager;
beforeEach(() => {
    manager = new PluginManager(createPluginRegistrar(testHost()));
});

afterEach(() => {
    for (const record of manager.list()) manager.unload(record.manifest.id);
    expect(getAllTools().filter((tool) => tool.id.startsWith(FIXTURE_PLUGIN_ID))).toEqual([]);
    expect(
        getElementMapperEntries().filter((entry) => entry.ownerId === FIXTURE_PLUGIN_ID),
    ).toEqual([]);
    expect(
        getRegisteredFilterFields().filter((field) => field.id.startsWith(FIXTURE_PLUGIN_ID)),
    ).toEqual([]);
});

describe("the real host and the shared validators", () => {
    it.each(CONTRIBUTION_KINDS)("load a plugin's valid %s contribution", (kind) => {
        const record = manager.load(pluginOf(kind, [VALID_CONTRIBUTIONS[kind]]));
        expect(record).toMatchObject({ status: "active" });
    });

    it.each(
        CONTRIBUTION_FIXTURES.filter((fixture) => isPluginKind(fixture.kind)).map(
            (fixture) => [fixture.rule, fixture] as const,
        ),
    )("refuse a plugin breaking %s, for exactly the validators' problems", (_, fixture) => {
        const kind = fixture.kind as ContributionKind;
        const contributes = {
            ...REFERENCED_CONTRIBUTIONS,
            translations: kind === "translations" ? [] : [FIXTURE_TRANSLATIONS],
            [kind]: fixture.items,
        } as unknown as Contributions;
        const expected = validateContributionSet(contributes, FIXTURE_PLUGIN_ID, {
            translationExists: (key) => namesAString(i18n, key),
            namespaceHolder: testHost().registries.translations.holderOf,
            legacyTypeOwner: (type) => LEGACY_OWNERS.get(type),
        });

        const record = manager.load(pluginOf(kind, fixture.items));

        expect(expected.map((problem) => problem.rule)).toContain(fixture.rule);
        const refused = errorsOf(expected);
        expect(record).toMatchObject(
            refused.length > 0
                ? { status: "failed", error: refused.map(formatProblem).join("; ") }
                : { status: "active" },
        );
        expect(record.problems.map((problem) => problem.rule)).toEqual(
            expected.map((problem) => problem.rule),
        );
    });

    it.each(
        MANIFEST_FIXTURES.filter((fixture) => !fixture.reservedOwnerIds).map(
            (fixture) => [fixture.rule, fixture] as const,
        ),
    )("refuse a manifest breaking %s", (_, fixture) => {
        const record = manager.load({ manifest: fixture.manifest, install: () => undefined });
        expect(record.status).not.toBe("active");
        expect(record.problems.map((problem) => problem.rule)).toContain(fixture.rule);
    });
});
