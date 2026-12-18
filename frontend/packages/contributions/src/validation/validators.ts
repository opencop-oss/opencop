// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ContributionKind, Contributions } from "./contributions.ts";
import {
    withContributedTranslations,
    withoutOwnNamespaces,
    type ValidationEnvironment,
} from "./environment.ts";
import { problemCollector, type ContributionRule, type Problem } from "./problem.ts";
import { validateOwnReferences, type HeldLookup } from "./references.ts";
import {
    validateBackgroundService,
    validateContextMenuItem,
    validateDetailsCoordinateRow,
    validateDetailsEditForm,
    validateDetailsInfoSection,
    validatePanel,
    validatePickResponse,
    validateDataSourceSection,
    validateDetailsHeader,
    validateElementMapper,
    validateElementType,
    validateFilterField,
    validatePipeline,
    validateTool,
    validateToolbarItem,
    validateTranslationIds,
    validateTranslationNamespace,
} from "./rules.ts";

/**
 * Checks one kind's slice of an owner's {@link Contributions} and returns every
 * problem: the rules each contribution must meet (`rules.ts`) and the ones over the
 * whole set — an id the owner uses twice, a namespace another owner holds.
 * `environment` already counts the owner's own translations.
 */
export type ContributionValidator = (
    contributes: Contributions,
    ownerId: string,
    environment: ValidationEnvironment,
) => Problem[];

/** Whether an item's own rules refused it for having no identity, so nothing more can name it. */
const lacksIdentity = (problems: readonly Problem[]) =>
    problems.some(
        (problem) => problem.rule.endsWith(".id-missing") || problem.rule.endsWith(".type-missing"),
    );

/**
 * Every problem in one kind's items: each item's own rules, and the kind's `duplicate` rule
 * for an identity the owner uses twice. An item its rules give no identity is not compared.
 */
function validateEach<T>(
    kind: ContributionKind,
    noun: string,
    items: readonly T[] | undefined,
    identityOf: (item: T) => string,
    rules: (item: T) => Problem[],
): Problem[] {
    const { problems, report } = problemCollector(kind);
    const seen = new Set<string>();
    for (const item of items ?? []) {
        const own = rules(item);
        if (!lacksIdentity(own)) {
            const identity = identityOf(item);
            if (seen.has(identity)) {
                report(
                    `${kind}.duplicate` as ContributionRule,
                    `${noun} "${identity}" registered twice`,
                    identity,
                );
                continue;
            }
            seen.add(identity);
        }
        problems.push(...own);
    }
    return problems;
}

const validateTools: ContributionValidator = (contributes, ownerId) =>
    validateEach(
        "tools",
        "tool",
        contributes.tools,
        (tool) => tool.id,
        (tool) => validateTool(tool, ownerId),
    );

const validateToolbarItems: ContributionValidator = (contributes, _ownerId, environment) =>
    validateEach(
        "toolbarItems",
        "toolbarItem",
        contributes.toolbarItems,
        (item) => item.id,
        (item) => validateToolbarItem(item, environment),
    );

const validateElementTypes: ContributionValidator = (contributes, ownerId, environment) =>
    validateEach(
        "elementTypes",
        "elementType",
        contributes.elementTypes,
        (registration) => registration.type,
        (registration) => validateElementType(registration, ownerId, environment),
    );

const validateElementMappers: ContributionValidator = (contributes, _ownerId, environment) =>
    validateEach(
        "elementMappers",
        "elementMapper",
        contributes.elementMappers,
        (mapper) => mapper.type,
        (mapper) => validateElementMapper(mapper, environment),
    );

const validateTranslations: ContributionValidator = (contributes, ownerId, environment) => {
    const { problems, report } = problemCollector("translations");
    const namespaces = new Set<string>();
    for (const bundle of contributes.translations ?? []) {
        if (typeof bundle.namespace !== "string" || bundle.namespace.length === 0) {
            report("translations.namespace-missing", "translations.namespace missing");
            continue;
        }
        // Its second registration would be refused as held by the owner itself; say so now.
        if (namespaces.has(bundle.namespace)) {
            report(
                "translations.namespace-held",
                `translations "${bundle.namespace}" contributed twice`,
                bundle.namespace,
            );
            continue;
        }
        namespaces.add(bundle.namespace);
        const holder = environment.namespaceHolder?.(bundle.namespace);
        // A replacement may name its namespace: the instance it replaces unloads first.
        problems.push(
            ...validateTranslationNamespace(
                bundle.namespace,
                holder === ownerId ? undefined : holder,
            ),
        );
        if (!bundle.resources || typeof bundle.resources !== "object")
            report(
                "translations.resources-missing",
                `translations "${bundle.namespace}" resources missing`,
                bundle.namespace,
            );
        else problems.push(...validateTranslationIds(bundle));
    }
    return problems;
};

const validateDetailsHeaders: ContributionValidator = (contributes) =>
    (contributes.detailsHeaders ?? []).flatMap(validateDetailsHeader);

const validateFilterFields: ContributionValidator = (contributes, _ownerId, environment) =>
    validateEach(
        "filterFields",
        "filterField",
        contributes.filterFields,
        (field) => field.id,
        (field) => validateFilterField(field, environment),
    );

const validatePipelines: ContributionValidator = (contributes) =>
    validateEach(
        "pipelines",
        "pipeline",
        contributes.pipelines,
        (pipeline) => pipeline.id,
        validatePipeline,
    );

const validateDataSourceSections: ContributionValidator = (contributes, _ownerId, environment) =>
    validateEach(
        "dataSourceSections",
        "dataSourceSection",
        contributes.dataSourceSections,
        (section) => section.id,
        (section) => validateDataSourceSection(section, environment),
    );

/**
 * One validator per contribution kind. Keyed by kind and `satisfies`-checked against
 * {@link Contributions}, so a kind added there without a validator here is a compile
 * error rather than a kind that is registered unchecked.
 */
export const contributionValidators = {
    tools: validateTools,
    toolbarItems: validateToolbarItems,
    elementTypes: validateElementTypes,
    elementMappers: validateElementMappers,
    translations: validateTranslations,
    detailsHeaders: validateDetailsHeaders,
    filterFields: validateFilterFields,
    pipelines: validatePipelines,
    dataSourceSections: validateDataSourceSections,
    pickResponses: (set) => (set.pickResponses ?? []).flatMap(validatePickResponse),
    detailsCoordinateRows: (set) =>
        (set.detailsCoordinateRows ?? []).flatMap(validateDetailsCoordinateRow),
    detailsEditForms: (set) => (set.detailsEditForms ?? []).flatMap(validateDetailsEditForm),
    detailsInfoSections: (set) =>
        (set.detailsInfoSections ?? []).flatMap(validateDetailsInfoSection),
    contextMenuItems: (set) => (set.contextMenuItems ?? []).flatMap(validateContextMenuItem),
    backgroundServices: (set) => (set.backgroundServices ?? []).flatMap(validateBackgroundService),
    panels: (set, _ownerId, environment) =>
        (set.panels ?? []).flatMap((panel) => validatePanel(panel, environment)),
} satisfies Record<ContributionKind, ContributionValidator>;

/**
 * Every problem in one owner's recorded set, across every kind, and every reference to its
 * own items the set (or what the owner already holds, `held`) does not resolve. The same
 * rules for a native subject and a plugin, before anything of the set registers. Its own
 * translations count as registered, since they commit first. Given `held` (a gate's set), the
 * bundles its owner already registered count too.
 */
export function validateContributionSet(
    set: Contributions,
    ownerId: string,
    environment: ValidationEnvironment,
    held?: HeldLookup,
): Problem[] {
    // An install's set ships its owner's bundles, and a replacement's old ones are going; a
    // gate's set may name the bundles its owner's install already registered.
    const base = held ? environment : withoutOwnNamespaces(environment, ownerId);
    const withOwn = withContributedTranslations(base, set.translations);
    return [
        ...Object.values(contributionValidators).flatMap((validate) =>
            validate(set, ownerId, withOwn),
        ),
        ...validateOwnReferences(set, held),
    ];
}
