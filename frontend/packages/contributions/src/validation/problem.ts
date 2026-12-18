// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { Contributions } from "./contributions.ts";

/** Every surface a problem can be about. */
export type ProblemKind = keyof Contributions;

// Keyed, so a kind added to either set without one here does not compile.
const KINDS = {
    tools: true,
    toolbarItems: true,
    elementMappers: true,
    elementTypes: true,
    translations: true,
    detailsHeaders: true,
    filterFields: true,
    pipelines: true,
    dataSourceSections: true,
    detailsCoordinateRows: true,
    detailsEditForms: true,
    detailsInfoSections: true,
    contextMenuItems: true,
    backgroundServices: true,
    panels: true,
    pickResponses: true,
} satisfies Record<ProblemKind, true>;

export const PROBLEM_KINDS = Object.keys(KINDS) as readonly ProblemKind[];

/**
 * Every rule a contribution validator applies, by stable id. A {@link Problem} can only
 * name one of these, so the list is complete by construction: a check added without
 * its id here does not compile.
 */
export const CONTRIBUTION_RULES = [
    "tools.id-missing",
    "tools.grammar-missing",
    "tools.grammar-member-missing",
    "tools.editor-not-component",
    "tools.edit-model-invalid",
    "tools.hints-invalid",
    "tools.duplicate",
    "tools.production-invalid",
    "tools.store-unregistered",
    "tools.id-has-colon",
    "tools.store-not-owned",
    "toolbarItems.id-missing",
    "toolbarItems.id-has-colon",
    "toolbarItems.tool-id-missing",
    "toolbarItems.label-missing",
    "toolbarItems.label-key-unresolved",
    "toolbarItems.icon-not-component",
    "toolbarItems.shortcut-invalid",
    "toolbarItems.placement-invalid",
    "toolbarItems.anchor-unknown",
    "toolbarItems.duplicate",
    "toolbarItems.tool-unregistered",
    "elementTypes.type-missing",
    "elementTypes.type-has-colon",
    "elementTypes.legacy-name-owner",
    "elementTypes.from-message-not-function",
    "elementTypes.from-feature-not-function",
    "elementTypes.style-not-list",
    "elementTypes.on-commit-not-function",
    "elementTypes.duplicate",
    "elementMappers.type-missing",
    "elementMappers.duplicate",
    "elementMappers.map-missing",
    "elementMappers.selector-invalid",
    "elementMappers.preview-not-function",
    "elementMappers.text-label-key-missing",
    "elementMappers.text-label-key-unresolved",
    "elementMappers.text-placement-invalid",
    "elementMappers.text-anchor-unknown",
    "translations.namespace-missing",
    "translations.resources-missing",
    "translations.namespace-held",
    "translations.namespace-invalid",
    "translations.language-invalid",
    "translations.primary-language-missing",
    "detailsHeaders.type-missing",
    "detailsHeaders.type-icon-not-component",
    "detailsHeaders.icon-frame-unknown",
    "filterFields.id-missing",
    "filterFields.id-reserved",
    "filterFields.id-has-colon",
    "filterFields.duplicate",
    "filterFields.label-key-missing",
    "filterFields.label-key-unresolved",
    "filterFields.notice-key-unresolved",
    "filterFields.path-missing",
    "filterFields.path-not-filterable",
    "filterFields.host-path-needs-claims",
    "filterFields.placement-invalid",
    "filterFields.anchor-unknown",
    "filterFields.operators-empty",
    "filterFields.operator-unknown",
    "filterFields.value-editor-not-component",
    "filterFields.member-not-function",
    "pipelines.id-missing",
    "pipelines.id-reserved",
    "pipelines.id-has-colon",
    "pipelines.duplicate",
    "pipelines.create-not-function",
    "dataSourceSections.id-missing",
    "dataSourceSections.id-has-colon",
    "dataSourceSections.duplicate",
    "dataSourceSections.integration-id-missing",
    "dataSourceSections.extension-id-missing",
    "dataSourceSections.label-key-missing",
    "dataSourceSections.label-key-unresolved",
    "dataSourceSections.icon-not-component",
    "dataSourceSections.placement-invalid",
    "dataSourceSections.anchor-unknown",
    "dataSourceSections.component-not-component",
    "detailsCoordinateRows.type-missing",
    "detailsCoordinateRows.id-missing",
    "detailsCoordinateRows.id-has-colon",
    "detailsCoordinateRows.placement-invalid",
    "detailsCoordinateRows.anchor-unknown",
    "detailsCoordinateRows.row-not-function",
    "detailsEditForms.type-missing",
    "detailsEditForms.id-missing",
    "detailsEditForms.id-has-colon",
    "detailsEditForms.placement-invalid",
    "detailsEditForms.anchor-unknown",
    "detailsEditForms.component-not-component",
    "detailsInfoSections.type-missing",
    "detailsInfoSections.id-missing",
    "detailsInfoSections.id-has-colon",
    "detailsInfoSections.placement-invalid",
    "detailsInfoSections.anchor-unknown",
    "detailsInfoSections.component-not-component",
    "contextMenuItems.id-missing",
    "contextMenuItems.id-has-colon",
    "contextMenuItems.placement-invalid",
    "contextMenuItems.anchor-unknown",
    "contextMenuItems.target-kind-unknown",
    "contextMenuItems.target-type-missing",
    "contextMenuItems.target-store-closed",
    "contextMenuItems.content-not-component",
    "contextMenuItems.label-key-missing",
    "contextMenuItems.activate-tool-missing",
    "backgroundServices.id-missing",
    "backgroundServices.id-has-colon",
    "backgroundServices.component-not-component",
    "panels.id-missing",
    "panels.id-has-colon",
    "panels.label-key-unresolved",
    "panels.icon-not-component",
    "panels.content-not-component",
    "panels.placement-invalid",
    "panels.anchor-unknown",
    "panels.id-reserved",
    "panels.tool-id-not-string",
    "panels.tool-unregistered",
    "pickResponses.id-missing",
    "pickResponses.id-has-colon",
    "pickResponses.id-reserved",
    "pickResponses.on-click-not-function",
    "pickResponses.on-hover-not-function",
    "pickResponses.store-unregistered",
] as const satisfies readonly `${ProblemKind}.${string}`[];

export type ContributionRule = (typeof CONTRIBUTION_RULES)[number];

/**
 * One thing wrong with a contribution. `error`: the host refuses it. `warning`: the
 * host accepts it, degraded.
 */
export interface Problem {
    readonly rule: ContributionRule;
    readonly kind: ProblemKind;
    /** The contribution's identity, when it has one to name. */
    readonly id?: string;
    readonly severity: "error" | "warning";
    readonly message: string;
}

/** `kind: message`, the form the plugin host reports a refusal in. */
export function formatProblem(problem: Problem): string {
    return `${problem.kind}: ${problem.message}`;
}

/** The problems that make the host refuse: everything but warnings. */
export function errorsOf(problems: readonly Problem[]): Problem[] {
    return problems.filter((problem) => problem.severity === "error");
}

/** Collects one kind's problems: `report` one the host refuses, `warn` one it only reports. */
export function problemCollector(kind: ProblemKind) {
    const problems: Problem[] = [];
    const add =
        (severity: Problem["severity"]) => (rule: ContributionRule, message: string, id?: string) =>
            void problems.push({ rule, kind, severity, message, ...(id ? { id } : null) });
    return { problems, report: add("error"), warn: add("warning") };
}
