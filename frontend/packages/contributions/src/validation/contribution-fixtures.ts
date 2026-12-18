// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { TranslationContribution } from "../translation.ts";
import type { ContributionRule, ProblemKind } from "./problem.ts";

/** The plugin id every fixture is contributed under. */
export const FIXTURE_PLUGIN_ID = "acme.fixture";

const FIXTURE_TYPE = "fixture-type";
const noop = () => null;

/**
 * The fixture plugin's own bundle. Every key a fixture means to resolve is in it, so a
 * key resolves wherever the fixture's translations are registered — and only there.
 */
export const FIXTURE_TRANSLATIONS: TranslationContribution = {
    namespace: FIXTURE_PLUGIN_ID,
    resources: { en: { label: "Fixture label", notice: "Fixture notice" } },
};

/**
 * One contribution of each kind that breaks no rule, for any owner or a plugin
 * contributing under {@link FIXTURE_PLUGIN_ID}. Each fixture below breaks exactly one.
 */
export const VALID_CONTRIBUTIONS = {
    tools: {
        id: "fixture-tool",
        produces: { store: "elements", type: "thing" },
        draw: { grammar: { bind: () => [], hints: () => [], create: noop } },
    },
    toolbarItems: {
        id: "fixture-button",
        toolId: "fixture-tool",
        label: "Fixture",
        labelKey: `${FIXTURE_PLUGIN_ID}:label`,
        icon: noop,
    },
    elementTypes: { type: FIXTURE_TYPE, fromMessage: noop, fromFeature: noop },
    elementMappers: { type: FIXTURE_TYPE, map: () => [] },
    translations: FIXTURE_TRANSLATIONS,
    detailsHeaders: { type: FIXTURE_TYPE },
    filterFields: {
        id: "field",
        labelKey: `${FIXTURE_PLUGIN_ID}:label`,
        path: "properties.opencop.element.symbol",
    },
    pipelines: {
        id: "things",
        create: () => ({ initialize: noop, dispose: noop }),
    },
    dataSourceSections: {
        id: "section",
        integrationId: "fixture-integration",
        extensionId: "fixture-extension",
        labelKey: `${FIXTURE_PLUGIN_ID}:label`,
        icon: noop,
        Component: noop,
    },
    detailsCoordinateRows: { id: "fixture-row", type: FIXTURE_TYPE, row: noop },
    detailsEditForms: { id: "fixture-form", type: FIXTURE_TYPE, Component: noop },
    detailsInfoSections: { id: "fixture-section", type: FIXTURE_TYPE, Component: noop },
    backgroundServices: { id: "fixture-service", Component: noop },
    panels: {
        id: "fixture-panel",
        labelKey: `${FIXTURE_PLUGIN_ID}:label`,
        Icon: noop,
        Content: noop,
    },
    pickResponses: { id: "things", response: { onClick: noop } },
    contextMenuItems: {
        id: "fixture-item",
        target: { kind: "ground" },
        labelKey: `${FIXTURE_PLUGIN_ID}:label`,
        activate: { toolId: "fixture-tool" },
    },
} as const satisfies Record<ProblemKind, object>;

/**
 * What the valid contributions name among their owner's own: the tool a toolbar item starts,
 * the pipeline a pick response answers for. A set checked as a whole includes them.
 */
export const REFERENCED_CONTRIBUTIONS = {
    tools: [VALID_CONTRIBUTIONS.tools],
    pipelines: [VALID_CONTRIBUTIONS.pipelines],
} as const;

/**
 * A contribution that breaks one rule. `owners: "any"` is a rule every owner's
 * contribution meets item by item; `"set"` is a rule only the set validation applies
 * (its namespace, an id used twice), which natives and plugins both install through. The
 * set validation reports `rule`, plus `alsoInSet` where one broken item necessarily
 * breaks a set rule as well.
 */
export interface ContributionFixture {
    readonly rule: ContributionRule;
    readonly kind: ProblemKind;
    readonly owners: "any" | "set";
    /** The contributions, in order; most fixtures are one item. */
    readonly items: readonly object[];
    readonly alsoInSet?: readonly ContributionRule[];
}

/** {@link VALID_CONTRIBUTIONS}'s item of `kind`, with `overrides`. */
function broken<K extends ProblemKind>(kind: K, overrides: Record<string, unknown>): object {
    return { ...VALID_CONTRIBUTIONS[kind], ...overrides };
}

const one = (
    rule: ContributionRule,
    kind: ProblemKind,
    owners: ContributionFixture["owners"],
    overrides: Record<string, unknown>,
    alsoInSet?: readonly ContributionRule[],
): ContributionFixture => ({
    rule,
    kind,
    owners,
    items: [broken(kind, overrides)],
    ...(alsoInSet ? { alsoInSet } : null),
});

/**
 * One fixture or more per rule in `CONTRIBUTION_RULES`, each with the problem it must
 * produce. The validators' tests and the app's run the same set — the app through its
 * real registries and plugin manager — so "the kit passes" and "the host accepts" stay
 * one statement; a coverage test fails for a rule with no fixture here.
 */
export const CONTRIBUTION_FIXTURES: readonly ContributionFixture[] = [
    one("tools.id-missing", "tools", "any", { id: "" }),
    one("tools.id-has-colon", "tools", "any", { id: "other.owner:tool" }),
    one("tools.production-invalid", "tools", "any", { produces: { store: "elements", type: "" } }),
    one("tools.production-invalid", "tools", "any", { produces: { store: "session" } }),
    one("tools.production-invalid", "tools", "any", { produces: undefined }),
    one("tools.production-invalid", "tools", "any", { produces: { store: "things", type: "x" } }),
    one("tools.store-not-owned", "tools", "any", { produces: { store: "other.owner:ruler" } }),
    one("tools.grammar-missing", "tools", "any", { draw: {} }),
    one("tools.grammar-member-missing", "tools", "any", {
        draw: { grammar: { hints: () => [], create: noop } },
    }),
    one("tools.editor-not-component", "tools", "any", { editor: "Editor" }),
    one("tools.edit-model-invalid", "tools", "any", {
        draw: { ...VALID_CONTRIBUTIONS.tools.draw, editModel: { controlPoints: () => [] } },
    }),
    one("tools.hints-invalid", "tools", "any", {
        draw: { ...VALID_CONTRIBUTIONS.tools.draw, hints: true },
    }),
    {
        rule: "tools.duplicate",
        kind: "tools",
        owners: "set",
        items: [VALID_CONTRIBUTIONS.tools, VALID_CONTRIBUTIONS.tools],
    },

    one("toolbarItems.id-missing", "toolbarItems", "any", { id: "" }),
    one("toolbarItems.id-has-colon", "toolbarItems", "any", { id: "other.owner:button" }),
    one("toolbarItems.tool-id-missing", "toolbarItems", "any", { toolId: "" }),
    one("toolbarItems.label-missing", "toolbarItems", "any", { label: undefined }),
    one("toolbarItems.label-key-unresolved", "toolbarItems", "any", {
        labelKey: `${FIXTURE_PLUGIN_ID}:nowhere`,
    }),
    // A plugin's item reaches the host unchecked by the compiler: a key that is no string is
    // refused, not thrown on.
    one("toolbarItems.label-key-unresolved", "toolbarItems", "any", { labelKey: 5 }),
    one("toolbarItems.icon-not-component", "toolbarItems", "any", { icon: "svg" }),
    one("toolbarItems.shortcut-invalid", "toolbarItems", "any", { shortcut: "ctrl+p" }),
    one("toolbarItems.placement-invalid", "toolbarItems", "any", { placement: { order: "1" } }),
    one("toolbarItems.anchor-unknown", "toolbarItems", "any", {
        placement: { at: { anchor: "nowhere", side: "after" } },
    }),
    {
        rule: "toolbarItems.duplicate",
        kind: "toolbarItems",
        owners: "set",
        items: [VALID_CONTRIBUTIONS.toolbarItems, VALID_CONTRIBUTIONS.toolbarItems],
    },

    one("elementTypes.type-missing", "elementTypes", "any", { type: "" }),
    one("elementTypes.type-has-colon", "elementTypes", "any", { type: "other.owner:thing" }),
    // A name today's types hold belongs to its owner, never to the fixture plugin.
    one("elementTypes.legacy-name-owner", "elementTypes", "any", { type: "symbol" }),
    one("elementTypes.from-message-not-function", "elementTypes", "any", { fromMessage: "x" }),
    one("elementTypes.from-feature-not-function", "elementTypes", "any", { fromFeature: null }),
    one("elementTypes.style-not-list", "elementTypes", "any", { style: {} }),
    one("elementTypes.on-commit-not-function", "elementTypes", "any", { onCommit: "save" }),
    {
        rule: "elementTypes.duplicate",
        kind: "elementTypes",
        owners: "set",
        items: [VALID_CONTRIBUTIONS.elementTypes, VALID_CONTRIBUTIONS.elementTypes],
    },
    one("elementMappers.type-missing", "elementMappers", "any", { type: "" }),
    one("elementMappers.map-missing", "elementMappers", "any", { map: undefined }),
    one("elementMappers.selector-invalid", "elementMappers", "any", { selector: {} }),
    one("elementMappers.preview-not-function", "elementMappers", "any", { preview: "thumbnail" }),
    one("elementMappers.text-label-key-missing", "elementMappers", "any", { textSetting: {} }),
    one("elementMappers.text-label-key-unresolved", "elementMappers", "any", {
        textSetting: { labelKey: `${FIXTURE_PLUGIN_ID}:nowhere` },
    }),
    one("elementMappers.text-placement-invalid", "elementMappers", "any", {
        textSetting: { labelKey: `${FIXTURE_PLUGIN_ID}:label`, placement: { order: "first" } },
    }),
    one("elementMappers.text-anchor-unknown", "elementMappers", "any", {
        textSetting: {
            labelKey: `${FIXTURE_PLUGIN_ID}:label`,
            placement: { at: { anchor: "nowhere", side: "after" } },
        },
    }),
    {
        rule: "elementMappers.duplicate",
        kind: "elementMappers",
        owners: "set",
        items: [VALID_CONTRIBUTIONS.elementMappers, VALID_CONTRIBUTIONS.elementMappers],
    },

    one("translations.namespace-missing", "translations", "set", { namespace: "" }),
    one("translations.resources-missing", "translations", "set", { resources: null }),
    // `common` is `@opencop/ui`'s on every host.
    one("translations.namespace-held", "translations", "set", { namespace: "common" }),
    one("translations.namespace-invalid", "translations", "set", { namespace: "acme:fixture" }),
    // i18next stores `###` as `.`: this one would write into `acme.fixture`.
    one("translations.namespace-invalid", "translations", "set", {
        namespace: "acme###fixture",
    }),
    // i18next reads a key holding `!` as natural language, so none reaches this namespace.
    one("translations.namespace-invalid", "translations", "set", { namespace: "acme!" }),
    one("translations.namespace-invalid", "translations", "set", { namespace: "__proto__" }),
    // i18next reads a dotted language as a path: this one would write into `common`.
    one("translations.language-invalid", "translations", "set", {
        resources: { ...FIXTURE_TRANSLATIONS.resources, "en.common": { label: "Fixture" } },
    }),
    one("translations.primary-language-missing", "translations", "set", {
        resources: { fr: { label: "Étiquette" } },
    }),

    one("detailsHeaders.type-missing", "detailsHeaders", "any", { type: "" }),
    one("detailsHeaders.type-icon-not-component", "detailsHeaders", "any", { typeIcon: "svg" }),
    one("detailsHeaders.icon-frame-unknown", "detailsHeaders", "any", { iconFrame: "dashed" }),

    one("filterFields.id-missing", "filterFields", "any", { id: "" }),
    one("filterFields.id-reserved", "filterFields", "any", { id: "kind" }),
    one("filterFields.id-reserved", "filterFields", "any", { id: "attribute:colour" }),
    one("filterFields.label-key-missing", "filterFields", "any", { labelKey: "" }),
    one("filterFields.label-key-unresolved", "filterFields", "any", {
        labelKey: `${FIXTURE_PLUGIN_ID}:nowhere`,
    }),
    one("filterFields.notice-key-unresolved", "filterFields", "any", {
        noticeKey: `${FIXTURE_PLUGIN_ID}:nowhere`,
    }),
    one("filterFields.path-missing", "filterFields", "any", { path: "" }),
    one("filterFields.path-not-filterable", "filterFields", "any", {
        path: "properties.opencop.location",
    }),
    one("filterFields.host-path-needs-claims", "filterFields", "any", {
        path: "properties.opencop.displayName",
    }),
    one("filterFields.placement-invalid", "filterFields", "any", {
        placement: { order: Number.NaN },
    }),
    one("filterFields.anchor-unknown", "filterFields", "any", {
        placement: { at: { anchor: "nowhere", side: "after" } },
    }),
    one("filterFields.operators-empty", "filterFields", "any", { operators: [] }),
    one("filterFields.operator-unknown", "filterFields", "any", { operators: ["MATCHES"] }),
    one("filterFields.value-editor-not-component", "filterFields", "any", {
        ValueEditor: "Editor",
    }),
    one("filterFields.member-not-function", "filterFields", "any", { claims: "yes" }),
    one("filterFields.id-has-colon", "filterFields", "any", { id: `${FIXTURE_PLUGIN_ID}:field` }),
    {
        rule: "filterFields.duplicate",
        kind: "filterFields",
        owners: "set",
        items: [VALID_CONTRIBUTIONS.filterFields, VALID_CONTRIBUTIONS.filterFields],
    },

    one("dataSourceSections.id-missing", "dataSourceSections", "any", { id: "" }),
    one("dataSourceSections.integration-id-missing", "dataSourceSections", "any", {
        integrationId: "",
    }),
    one("dataSourceSections.extension-id-missing", "dataSourceSections", "any", {
        extensionId: undefined,
    }),
    one("dataSourceSections.label-key-missing", "dataSourceSections", "any", { labelKey: "" }),
    one("dataSourceSections.label-key-unresolved", "dataSourceSections", "any", {
        labelKey: `${FIXTURE_PLUGIN_ID}:nowhere`,
    }),
    one("dataSourceSections.icon-not-component", "dataSourceSections", "any", { icon: "svg" }),
    one("dataSourceSections.placement-invalid", "dataSourceSections", "any", {
        placement: { order: "1" },
    }),
    one("dataSourceSections.anchor-unknown", "dataSourceSections", "any", {
        placement: { at: { anchor: "nowhere", side: "after" } },
    }),
    one("dataSourceSections.component-not-component", "dataSourceSections", "any", {
        Component: null,
    }),
    one("dataSourceSections.id-has-colon", "dataSourceSections", "any", {
        id: `${FIXTURE_PLUGIN_ID}:section`,
    }),
    {
        rule: "dataSourceSections.duplicate",
        kind: "dataSourceSections",
        owners: "set",
        items: [VALID_CONTRIBUTIONS.dataSourceSections, VALID_CONTRIBUTIONS.dataSourceSections],
    },

    one("detailsCoordinateRows.type-missing", "detailsCoordinateRows", "any", { type: "" }),
    one("detailsCoordinateRows.id-missing", "detailsCoordinateRows", "any", { id: "" }),
    one("detailsCoordinateRows.id-has-colon", "detailsCoordinateRows", "any", {
        id: "other.owner:row",
    }),
    one("detailsCoordinateRows.placement-invalid", "detailsCoordinateRows", "any", {
        placement: { order: "1" },
    }),
    one("detailsCoordinateRows.anchor-unknown", "detailsCoordinateRows", "any", {
        placement: { at: { anchor: "nowhere", side: "after" } },
    }),
    one("detailsCoordinateRows.row-not-function", "detailsCoordinateRows", "any", { row: "here" }),

    one("detailsEditForms.type-missing", "detailsEditForms", "any", { type: "" }),
    one("detailsEditForms.id-missing", "detailsEditForms", "any", { id: "" }),
    one("detailsEditForms.id-has-colon", "detailsEditForms", "any", { id: "other.owner:form" }),
    one("detailsEditForms.placement-invalid", "detailsEditForms", "any", {
        placement: { order: "1" },
    }),
    one("detailsEditForms.anchor-unknown", "detailsEditForms", "any", {
        placement: { at: { anchor: "nowhere", side: "after" } },
    }),
    one("detailsEditForms.component-not-component", "detailsEditForms", "any", { Component: null }),

    one("detailsInfoSections.type-missing", "detailsInfoSections", "any", { type: "" }),
    one("detailsInfoSections.id-missing", "detailsInfoSections", "any", { id: "" }),
    one("detailsInfoSections.id-has-colon", "detailsInfoSections", "any", {
        id: "other.owner:section",
    }),
    one("detailsInfoSections.placement-invalid", "detailsInfoSections", "any", {
        placement: { order: "1" },
    }),
    one("detailsInfoSections.anchor-unknown", "detailsInfoSections", "any", {
        placement: { at: { anchor: "nowhere", side: "after" } },
    }),
    one("detailsInfoSections.component-not-component", "detailsInfoSections", "any", {
        Component: null,
    }),

    one("pipelines.id-missing", "pipelines", "any", { id: "" }),
    one("pipelines.id-reserved", "pipelines", "any", { id: "elements" }),
    one("pipelines.id-has-colon", "pipelines", "any", { id: `${FIXTURE_PLUGIN_ID}:things` }),
    {
        rule: "pipelines.duplicate",
        kind: "pipelines",
        owners: "set",
        items: [VALID_CONTRIBUTIONS.pipelines, VALID_CONTRIBUTIONS.pipelines],
    },
    one("pipelines.create-not-function", "pipelines", "any", { create: undefined }),

    one("backgroundServices.id-missing", "backgroundServices", "any", { id: "" }),
    one("backgroundServices.id-has-colon", "backgroundServices", "any", {
        id: "other.owner:service",
    }),
    one("backgroundServices.component-not-component", "backgroundServices", "any", {
        Component: "div",
    }),

    one("panels.id-missing", "panels", "any", { id: "" }),
    one("panels.id-has-colon", "panels", "any", { id: "other.owner:panel" }),
    one("panels.label-key-unresolved", "panels", "any", { labelKey: "acme.fixture:missing" }),
    one("panels.icon-not-component", "panels", "any", { Icon: "svg" }),
    one("panels.content-not-component", "panels", "any", { Content: null }),
    one("panels.placement-invalid", "panels", "any", { placement: { order: "1" } }),
    one("panels.anchor-unknown", "panels", "any", {
        placement: { at: { anchor: "nowhere", side: "after" } },
    }),
    one("panels.id-reserved", "panels", "any", { id: "settings" }),
    one("panels.tool-id-not-string", "panels", "any", { toolId: "" }),

    one("contextMenuItems.id-missing", "contextMenuItems", "any", { id: "" }),
    one("contextMenuItems.id-has-colon", "contextMenuItems", "any", { id: "other.owner:item" }),
    one("contextMenuItems.placement-invalid", "contextMenuItems", "any", {
        placement: { order: "1" },
    }),
    one("contextMenuItems.anchor-unknown", "contextMenuItems", "any", {
        placement: { at: { anchor: "nowhere", side: "after" } },
    }),
    one("contextMenuItems.target-kind-unknown", "contextMenuItems", "any", {
        target: { kind: "sky" },
    }),
    one("contextMenuItems.target-type-missing", "contextMenuItems", "any", {
        target: { kind: "object" },
    }),
    one("contextMenuItems.target-store-closed", "contextMenuItems", "any", {
        target: { kind: "object", type: FIXTURE_TYPE, store: "watchboxes" },
    }),
    one("contextMenuItems.content-not-component", "contextMenuItems", "any", {
        labelKey: undefined,
        activate: undefined,
        Content: "div",
    }),
    one("contextMenuItems.label-key-missing", "contextMenuItems", "any", { labelKey: "" }),
    one("contextMenuItems.activate-tool-missing", "contextMenuItems", "any", {
        activate: undefined,
    }),
    one("pickResponses.id-missing", "pickResponses", "any", { id: "" }),
    one("pickResponses.id-has-colon", "pickResponses", "any", { id: "other.owner:things" }),
    one("pickResponses.id-reserved", "pickResponses", "any", { id: "elements" }),
    one("pickResponses.on-click-not-function", "pickResponses", "any", { response: {} }),
    one("pickResponses.on-hover-not-function", "pickResponses", "any", {
        response: { onClick: noop, onHover: "hover" },
    }),
    one("toolbarItems.tool-unregistered", "toolbarItems", "set", { toolId: "unregistered" }),
    one("tools.store-unregistered", "tools", "set", {
        id: "producer",
        produces: { store: "unregistered" },
    }),
    one("pickResponses.store-unregistered", "pickResponses", "set", { id: "unregistered" }),
    one("panels.tool-unregistered", "panels", "set", { toolId: "unregistered" }),
];
