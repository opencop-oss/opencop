// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import {
    CONTRIBUTION_RULES,
    contributionValidators,
    validateBackgroundService,
    validateContextMenuItem,
    validateDataSourceSection,
    validateDetailsEditForm,
    validateDetailsHeader,
    validateDetailsInfoSection,
    validateDetailsCoordinateRow,
    validateElementMapper,
    validateElementType,
    validateFilterField,
    validatePanel,
    validatePickResponse,
    validatePipeline,
    validateContributionSet,
    validateTool,
    validateToolbarItem,
    withContributedTranslations,
    type Contributions,
    type Problem,
    type ProblemKind,
    type ValidationEnvironment,
} from "./index.ts";
import {
    CONTRIBUTION_FIXTURES,
    FIXTURE_PLUGIN_ID,
    FIXTURE_TRANSLATIONS,
    REFERENCED_CONTRIBUTIONS,
    VALID_CONTRIBUTIONS,
    type ContributionFixture,
} from "./contribution-fixtures.ts";

/** Namespaces the host already holds, as every host holds `@opencop/ui`'s. */
const HELD = new Map([["common", "@opencop/ui"]]);

/** The host knows no key; the fixture plugin's own bundle supplies every one that resolves. */
const ENVIRONMENT: ValidationEnvironment = withContributedTranslations(
    { translationExists: () => false, namespaceHolder: (namespace) => HELD.get(namespace) },
    [FIXTURE_TRANSLATIONS],
);

/** Each kind's per-item rules, the ones every owner meets. Translations have none. */
const ITEM_RULES: Partial<Record<ProblemKind, (item: never) => Problem[]>> = {
    tools: (tool) => validateTool(tool, FIXTURE_PLUGIN_ID),
    toolbarItems: (item) => validateToolbarItem(item, ENVIRONMENT),
    elementTypes: (registration) =>
        validateElementType(registration, FIXTURE_PLUGIN_ID, ENVIRONMENT),
    elementMappers: (mapper) => validateElementMapper(mapper, ENVIRONMENT),
    detailsHeaders: validateDetailsHeader,
    filterFields: (field) => validateFilterField(field, ENVIRONMENT),
    pipelines: validatePipeline,
    dataSourceSections: (section) => validateDataSourceSection(section, ENVIRONMENT),
    detailsCoordinateRows: validateDetailsCoordinateRow,
    detailsEditForms: validateDetailsEditForm,
    detailsInfoSections: validateDetailsInfoSection,
    contextMenuItems: validateContextMenuItem,
    backgroundServices: validateBackgroundService,
    panels: (panel) => validatePanel(panel, ENVIRONMENT),
    pickResponses: validatePickResponse,
};

const isPluginKind = (kind: ProblemKind): kind is keyof Contributions =>
    Object.hasOwn(contributionValidators, kind);

/** The set rules' problems, with the fixture's translations registered alongside, as an owner would. */
function setRules(fixture: ContributionFixture): string[] {
    const contributes = {
        ...REFERENCED_CONTRIBUTIONS,
        translations: fixture.kind === "translations" ? [] : [FIXTURE_TRANSLATIONS],
        [fixture.kind]: fixture.items,
    } as unknown as Contributions;
    return validateContributionSet(contributes, FIXTURE_PLUGIN_ID, ENVIRONMENT).map(
        (problem) => problem.rule,
    );
}

const label = (fixture: ContributionFixture) => `${fixture.rule} (${fixture.owners})`;

describe("the valid contributions", () => {
    it.each(Object.entries(VALID_CONTRIBUTIONS))("%s breaks no rule", (kind, item) => {
        const rules = ITEM_RULES[kind as ProblemKind];
        if (rules) expect(rules(item as never)).toEqual([]);
        if (isPluginKind(kind as ProblemKind))
            expect(
                validateContributionSet(
                    {
                        ...REFERENCED_CONTRIBUTIONS,
                        translations: [FIXTURE_TRANSLATIONS],
                        [kind]: [item],
                    } as unknown as Contributions,
                    FIXTURE_PLUGIN_ID,
                    ENVIRONMENT,
                ),
            ).toEqual([]);
    });
});

describe("each fixture", () => {
    it.each(CONTRIBUTION_FIXTURES.map((fixture) => [label(fixture), fixture] as const))(
        "%s breaks exactly its rule",
        (_, fixture) => {
            const rules = ITEM_RULES[fixture.kind];
            if (fixture.owners === "any") {
                expect(rules, `${fixture.kind} has no per-item rules`).toBeDefined();
                expect(
                    fixture.items.flatMap((item) => rules!(item as never)).map((p) => p.rule),
                ).toEqual([fixture.rule]);
            } else if (rules) {
                // A set rule: the per-item rules do not refuse it.
                expect(fixture.items.flatMap((item) => rules(item as never))).toEqual([]);
            }
            if (isPluginKind(fixture.kind))
                expect(setRules(fixture).sort()).toEqual(
                    [fixture.rule, ...(fixture.alsoInSet ?? [])].sort(),
                );
        },
    );
});

describe("rule coverage", () => {
    it("has a fixture for every rule", () => {
        const covered = new Set(CONTRIBUTION_FIXTURES.map((fixture) => fixture.rule));
        expect(CONTRIBUTION_RULES.filter((rule) => !covered.has(rule))).toEqual([]);
    });

    it("files each fixture under its rule's kind", () => {
        for (const fixture of CONTRIBUTION_FIXTURES)
            expect(fixture.rule.startsWith(`${fixture.kind}.`), fixture.rule).toBe(true);
    });
});
