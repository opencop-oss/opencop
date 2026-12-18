// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { isNonEmptyString } from "@opencop/utils";
import { ELEMENT_STORE_ID, productionError, type ToolDescriptor } from "@opencop/tools";
import type { Element } from "@opencop/elements";
import type { ElementMapper } from "../element-mapper.ts";
import { operators, type FilterField } from "@opencop/ui";
import {
    attributeNameOf,
    attributeNameOfId,
    HOST_FILTER_FIELD_IDS,
    HOST_FILTER_FIELD_PATHS,
    isFilterablePath,
} from "./filter-paths.ts";
import type {
    DetailsEditFormContribution,
    DetailsHeaderContribution,
    DetailsInfoSectionContribution,
    DetailsCoordinateRowContribution,
} from "../details.ts";
import type { ContextMenuItemContribution } from "../context-menu.ts";
import type { PipelineContribution } from "../pipeline.ts";
import type { BackgroundServiceContribution } from "../background-service.ts";
import type { PanelContribution } from "../panel.ts";
import type { PickResponseContribution } from "../pick-response.ts";
import type { DataSourceSectionContribution } from "../data-source-section.ts";
import type { TranslationContribution } from "../translation.ts";
import { PRIMARY_LANGUAGE, type ValidationEnvironment } from "./environment.ts";
import { problemCollector, type Problem } from "./problem.ts";
import { OWNER_SEPARATOR, ownerOfScopedId, RESERVED_STORE_IDS } from "./scoped-ids.ts";
import { listLandmarks, type ListLayout, type PlacementHint } from "../placement.ts";
import { COORDINATE_ROW_LAYOUT, EDIT_FORM_LAYOUT, INFO_SECTION_LAYOUT } from "../details.ts";
import { CONTEXT_MENU_LAYOUT } from "../context-menu.ts";
import { MAPBAR_PANEL_LAYOUT } from "../panel.ts";
import { DATA_SOURCE_SECTION_LAYOUT } from "../data-source-section.ts";
import { TEXT_TOGGLE_LAYOUT } from "../element-mapper.ts";
import { TOOLBAR_LAYOUT, type ToolbarItemContribution } from "../toolbar-item.ts";
import { FILTER_FIELD_LAYOUT } from "../filter-field.ts";
import type { ContributionRule } from "./problem.ts";
import type { ElementTypeRegistration } from "../element-type.ts";
import { LEGACY_TYPE_NAMES } from "@opencop/elements";

/*
 * The rules one contribution must meet whoever contributes it — a native plugin or a
 * runtime plugin — because they depend on nothing but the contribution and facts the
 * host states once (the filterable paths, the host's own field ids, the store ids). What
 * depends on what else is installed (an id another owner holds) is not here: only the
 * registry holding the others can see it.
 *
 * Each returns every problem it finds. It stops within the item only where going on
 * would name the item wrongly or repeat itself: no identity, or a check whose input an
 * earlier check refused.
 */

/** Whether `value` can be rendered as a component: a function, or a `memo` / `forwardRef` object. */
export function isComponent(value: unknown): boolean {
    return typeof value === "function" || (typeof value === "object" && value !== null);
}

/**
 * Whether `id` is a full id rather than a short one. An author writes its items' ids short;
 * the host adds the owner, `<ownerId>:<id>`, so a `:` in a short id would name another owner.
 */
const hasOwnerSeparator = (id: string) => id.includes(OWNER_SEPARATOR);

const shortIdMessage = (name: string) =>
    `${name} id contains "${OWNER_SEPARATOR}"; write the short id, the host adds the owner`;

/** The rules a placement hint breaks: a malformed hint, and an anchor the list does not publish. */
interface PlacementRules {
    readonly invalid: ContributionRule;
    readonly anchorUnknown: ContributionRule;
}

/**
 * Checks a contribution's placement hint against its list: a well-formed hint whose anchor,
 * if any, is one of the list's landmarks. A contribution never anchors on another owner's
 * item.
 */
function checkPlacement(
    report: (rule: ContributionRule, message: string, id?: string) => void,
    rules: PlacementRules,
    name: string,
    id: string,
    placement: unknown,
    list: ListLayout,
): void {
    if (placement === undefined) return;
    const hint = placement as PlacementHint | null;
    const at = hint?.at as { anchor?: unknown; side?: unknown } | undefined;
    if (
        typeof hint !== "object" ||
        hint === null ||
        (hint.order !== undefined &&
            (typeof hint.order !== "number" || !Number.isFinite(hint.order))) ||
        (at !== undefined &&
            (typeof at !== "object" ||
                at === null ||
                (at.side !== "before" && at.side !== "after")))
    ) {
        report(rules.invalid, `${name} placement is not { at?: { anchor, side }, order? }`, id);
        return;
    }
    if (at !== undefined && !listLandmarks(list).has(at.anchor as string))
        report(
            rules.anchorUnknown,
            `${name} placement anchor "${String(at.anchor)}" is not a landmark of its list`,
            id,
        );
}

/**
 * Whether `id` names one of the list's landmarks. Only the mapbar's panels need it: a panel
 * is opened by a reference that reads a host panel's id as it is.
 */
const isLandmark = (list: ListLayout, id: string) => listLandmarks(list).has(id);

/**
 * A tool's shape and product, read as untrusted. `ownerId` is the registering owner: a tool may
 * produce into the element store or into a pipeline of its own owner's, never another owner's,
 * since a pipeline draws, and answers for, only its own owner's drafts.
 */
export function validateTool(tool: ToolDescriptor, ownerId: string): Problem[] {
    const { problems, report } = problemCollector("tools");
    if (!isNonEmptyString(tool?.id)) {
        report("tools.id-missing", "tool.id missing");
        return problems;
    }
    const { id } = tool;
    if (hasOwnerSeparator(id)) report("tools.id-has-colon", shortIdMessage(`tool "${id}"`), id);
    const production = productionError(tool.produces);
    if (production) report("tools.production-invalid", `tool "${id}" ${production}`, id);
    else if (
        hasOwnerSeparator(tool.produces.store) &&
        ownerOfScopedId(tool.produces.store) !== ownerId
    )
        report(
            "tools.store-not-owned",
            `tool "${id}" produces into "${tool.produces.store}", another owner's pipeline; produce into your own`,
            id,
        );
    // A static grammar is checked now; a params-derived one is contained when it resolves at
    // activation.
    const grammar = tool.draw?.grammar;
    if (grammar == null) report("tools.grammar-missing", `tool "${id}" draw.grammar missing`, id);
    else if (typeof grammar !== "function") {
        for (const member of ["bind", "hints", "create"] as const) {
            if (typeof grammar[member] !== "function")
                report(
                    "tools.grammar-member-missing",
                    `tool "${id}" draw.grammar.${member} missing`,
                    id,
                );
        }
    }
    if (tool.editor !== undefined && !isComponent(tool.editor))
        report("tools.editor-not-component", `tool "${id}" editor is not a component`, id);
    const hints: unknown = tool.draw?.hints;
    if (hints !== undefined && hints !== false && typeof hints !== "function")
        report(
            "tools.hints-invalid",
            `tool "${id}" draw.hints is neither false nor a function`,
            id,
        );
    const editModel: unknown = tool.draw?.editModel;
    if (editModel !== undefined) {
        const model = (editModel ?? {}) as Record<string, unknown>;
        const invalid = [
            ...(["controlPoints", "applyHandle"] as const).filter(
                (member) => typeof model[member] !== "function",
            ),
            ...(["hitTest", "applyBoundary"] as const).filter(
                (member) => model[member] !== undefined && typeof model[member] !== "function",
            ),
            ...(model.translate !== undefined &&
            model.translate !== false &&
            typeof model.translate !== "function"
                ? ["translate"]
                : []),
        ];
        if (typeof editModel !== "object" || editModel === null || invalid.length > 0)
            report(
                "tools.edit-model-invalid",
                `tool "${id}" draw.editModel ${invalid.length > 0 ? `has no function ${invalid.join(", ")}` : "is not an object"}`,
                id,
            );
    }
    return problems;
}

/**
 * A mapper's shape, read as untrusted — a plugin's mapper reaches the host unchecked by the
 * compiler. Whether its type is already drawn is the registry's to refuse.
 */
export function validateElementMapper<S>(
    mapper: ElementMapper<Element, S>,
    environment: ValidationEnvironment,
): Problem[] {
    const { problems, report } = problemCollector("elementMappers");
    const { type, map, selector, preview, textSetting } = (mapper ?? {}) as {
        readonly type?: unknown;
        readonly map?: unknown;
        readonly preview?: unknown;
        readonly selector?: { readonly select?: unknown } | null;
        readonly textSetting?: { readonly labelKey?: unknown; readonly placement?: unknown } | null;
    };
    if (!isNonEmptyString(type)) {
        report("elementMappers.type-missing", "elementMapper.type missing");
        return problems;
    }
    const name = `elementMapper "${type}"`;
    if (typeof map !== "function")
        report("elementMappers.map-missing", `${name} map missing`, type);
    if (selector != null && typeof selector.select !== "function")
        report("elementMappers.selector-invalid", `${name} selector.select missing`, type);
    if (preview !== undefined && typeof preview !== "function")
        report("elementMappers.preview-not-function", `${name} preview is not a function`, type);
    if (textSetting !== undefined) {
        if (!isNonEmptyString(textSetting?.labelKey))
            report(
                "elementMappers.text-label-key-missing",
                `${name} textSetting.labelKey missing`,
                type,
            );
        else if (!environment.translationExists(textSetting.labelKey))
            report(
                "elementMappers.text-label-key-unresolved",
                `${name} textSetting.labelKey "${textSetting.labelKey}" does not resolve`,
                type,
            );
        checkPlacement(
            report,
            {
                invalid: "elementMappers.text-placement-invalid",
                anchorUnknown: "elementMappers.text-anchor-unknown",
            },
            `${name} textSetting`,
            type,
            textSetting?.placement,
            TEXT_TOGGLE_LAYOUT,
        );
    }
    return problems;
}

/**
 * A namespace has one owner: registering one that `holder` holds is refused, whether the
 * holder is the host, a shared package or a plugin.
 */
export function validateTranslationNamespace(
    namespace: string,
    holder: string | undefined,
): Problem[] {
    const { problems, report } = problemCollector("translations");
    if (holder !== undefined)
        report(
            "translations.namespace-held",
            `translations "${namespace}" is held by ${holder}`,
            namespace,
        );
    return problems;
}

/** A namespace: a letter, then letters, digits, `.`, `_` and `-` (`shapes`, `acme.fixture`). */
const NAMESPACE = /^[A-Za-z][A-Za-z0-9._-]*$/;
/** A language tag (`en`, `tw`, `zh-Hant-TW`). */
const LANGUAGE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]+)*$/;

/**
 * A bundle's ids are ones i18next stores where they say and a key can reach. Outside the
 * namespace alphabet, i18next misreads an id: `:` separates a key's namespace from its path,
 * so no key reaches a namespace holding it; a key holding ` `, `,`, `?`, `!` or `;` is read as
 * natural language and never split; `###` is stored as `.`, so `"acme###fixture"` writes into
 * `acme.fixture`; `__proto__` replaces the language's store. A language holding `.` is read
 * as a path, so `"en.common"` would write into the `common` namespace, whoever holds it.
 * Every bundle carries {@link PRIMARY_LANGUAGE}, which is where a key must resolve.
 */
export function validateTranslationIds({
    namespace,
    resources,
}: TranslationContribution): Problem[] {
    const { problems, report } = problemCollector("translations");
    if (!NAMESPACE.test(namespace))
        report(
            "translations.namespace-invalid",
            `translations "${namespace}" is not a namespace: a letter, then letters, digits, ".", "_" or "-"`,
            namespace,
        );
    for (const language of Object.keys(resources).filter((language) => !LANGUAGE.test(language)))
        report(
            "translations.language-invalid",
            `translations "${namespace}" language "${language}" is not a language tag`,
            namespace,
        );
    if (!(PRIMARY_LANGUAGE in resources))
        report(
            "translations.primary-language-missing",
            `translations "${namespace}" has no ${PRIMARY_LANGUAGE} bundle`,
            namespace,
        );
    return problems;
}

export function validateDetailsHeader(contribution: DetailsHeaderContribution): Problem[] {
    const { problems, report } = problemCollector("detailsHeaders");
    if (!isNonEmptyString(contribution?.type)) {
        report("detailsHeaders.type-missing", "detailsHeader.type missing");
        return problems;
    }
    const { type, typeIcon, iconFrame } = contribution;
    if (typeIcon !== undefined && !isComponent(typeIcon))
        report(
            "detailsHeaders.type-icon-not-component",
            `detailsHeader "${type}" typeIcon is not a component`,
            type,
        );
    if (iconFrame !== undefined && iconFrame !== "active" && iconFrame !== "none")
        report(
            "detailsHeaders.icon-frame-unknown",
            `detailsHeader "${type}" iconFrame "${String(iconFrame)}" unknown`,
            type,
        );
    return problems;
}

/**
 * The rules the details panel's lists share: a listed contribution for one type, with its
 * component (an edit form, an information section) or its row function (a coordinate row).
 */
function validateOrdered(
    kind: "detailsEditForms" | "detailsInfoSections" | "detailsCoordinateRows",
    noun: string,
    contribution:
        | DetailsEditFormContribution
        | DetailsInfoSectionContribution
        | DetailsCoordinateRowContribution,
): Problem[] {
    const { problems, report } = problemCollector(kind);
    if (!isNonEmptyString(contribution?.type)) {
        report(`${kind}.type-missing`, `${noun}.type missing`);
        return problems;
    }
    if (!isNonEmptyString(contribution.id)) {
        report(`${kind}.id-missing`, `${noun} for "${contribution.type}": id missing`);
        return problems;
    }
    const { id, type } = contribution;
    const name = `${noun} "${id}" for "${type}"`;
    const list =
        kind === "detailsEditForms"
            ? EDIT_FORM_LAYOUT
            : kind === "detailsInfoSections"
              ? INFO_SECTION_LAYOUT
              : COORDINATE_ROW_LAYOUT;
    if (hasOwnerSeparator(id)) report(`${kind}.id-has-colon`, shortIdMessage(name), id);
    checkPlacement(
        report,
        { invalid: `${kind}.placement-invalid`, anchorUnknown: `${kind}.anchor-unknown` },
        name,
        id,
        contribution.placement,
        list,
    );
    if (kind === "detailsCoordinateRows") {
        if (typeof (contribution as DetailsCoordinateRowContribution).row !== "function")
            report(`${kind}.row-not-function`, `${name} row is not a function`, id);
    } else if (!isComponent((contribution as DetailsEditFormContribution).Component))
        report(`${kind}.component-not-component`, `${name} Component is not a component`, id);
    return problems;
}

export function validateDetailsCoordinateRow(
    contribution: DetailsCoordinateRowContribution,
): Problem[] {
    return validateOrdered("detailsCoordinateRows", "detailsCoordinateRow", contribution);
}

export function validateDetailsEditForm(contribution: DetailsEditFormContribution): Problem[] {
    return validateOrdered("detailsEditForms", "detailsEditForm", contribution);
}

export function validateDetailsInfoSection(
    contribution: DetailsInfoSectionContribution,
): Problem[] {
    return validateOrdered("detailsInfoSections", "detailsInfoSection", contribution);
}

export function validateContextMenuItem(item: ContextMenuItemContribution): Problem[] {
    const { problems, report } = problemCollector("contextMenuItems");
    if (!isNonEmptyString(item?.id)) {
        report("contextMenuItems.id-missing", "contextMenuItem.id missing");
        return problems;
    }
    const { id } = item;
    const name = `contextMenuItem "${id}"`;
    if (hasOwnerSeparator(id)) report("contextMenuItems.id-has-colon", shortIdMessage(name), id);
    checkPlacement(
        report,
        {
            invalid: "contextMenuItems.placement-invalid",
            anchorUnknown: "contextMenuItems.anchor-unknown",
        },
        name,
        id,
        item.placement,
        CONTEXT_MENU_LAYOUT,
    );
    const target = item.target as { kind?: unknown; store?: unknown; type?: unknown } | undefined;
    if (target?.kind !== "ground" && target?.kind !== "object")
        report("contextMenuItems.target-kind-unknown", `${name} target.kind unknown`, id);
    else if (target.kind === "object") {
        if (!isNonEmptyString(target.type))
            report("contextMenuItems.target-type-missing", `${name} target.type missing`, id);
        // Only element-store objects open the menu; an item for another store would never show.
        else if (target.store !== undefined && target.store !== ELEMENT_STORE_ID)
            report(
                "contextMenuItems.target-store-closed",
                `${name} target.store "${String(target.store)}" does not open the menu`,
                id,
            );
    }
    if ("Content" in item) {
        if (!isComponent(item.Content))
            report(
                "contextMenuItems.content-not-component",
                `${name} Content is not a component`,
                id,
            );
        return problems;
    }
    if (!isNonEmptyString(item.labelKey))
        report("contextMenuItems.label-key-missing", `${name} labelKey missing`, id);
    if (!isNonEmptyString(item.activate?.toolId))
        report("contextMenuItems.activate-tool-missing", `${name} activate.toolId missing`, id);
    return problems;
}

const FILTER_FIELD_MEMBERS = ["newDraft", "formatValue", "companions", "claims"] as const;

export function validateFilterField(
    field: FilterField,
    environment: ValidationEnvironment,
): Problem[] {
    const { problems, report } = problemCollector("filterFields");
    const id: unknown = field?.id;
    if (!isNonEmptyString(id)) {
        report("filterFields.id-missing", "filterField.id missing");
        return problems;
    }
    const name = `filterField "${id}"`;
    if (HOST_FILTER_FIELD_IDS.has(id) || attributeNameOfId(id) !== undefined)
        report("filterFields.id-reserved", `${name} id is reserved by the host`, id);
    else if (hasOwnerSeparator(id)) report("filterFields.id-has-colon", shortIdMessage(name), id);
    if (!isNonEmptyString(field.labelKey))
        report("filterFields.label-key-missing", `${name} labelKey missing`, id);
    else if (!environment.translationExists(field.labelKey))
        report(
            "filterFields.label-key-unresolved",
            `${name} labelKey "${field.labelKey}" does not resolve`,
            id,
        );
    if (field.noticeKey !== undefined && !environment.translationExists(field.noticeKey))
        report(
            "filterFields.notice-key-unresolved",
            `${name} noticeKey "${field.noticeKey}" does not resolve`,
            id,
        );
    if (!isNonEmptyString(field.path))
        report("filterFields.path-missing", `${name} path missing`, id);
    else if (!isFilterablePath(field.path))
        report(
            "filterFields.path-not-filterable",
            `${name} path "${field.path}" is not a filterable property`,
            id,
        );
    // A field without `claims` is matched by path, so on a path the host's own fields
    // hold it would take their saved conditions.
    else if (
        field.claims === undefined &&
        (HOST_FILTER_FIELD_PATHS.has(field.path) || attributeNameOf(field.path))
    )
        report(
            "filterFields.host-path-needs-claims",
            `${name} path "${field.path}" is the host's; a field on it must declare claims`,
            id,
        );
    checkPlacement(
        report,
        { invalid: "filterFields.placement-invalid", anchorUnknown: "filterFields.anchor-unknown" },
        name,
        id,
        (field as { placement?: unknown }).placement,
        FILTER_FIELD_LAYOUT,
    );
    if (field.operators !== undefined) {
        if (!Array.isArray(field.operators) || field.operators.length === 0)
            report(
                "filterFields.operators-empty",
                `${name} operators must list at least one operator`,
                id,
            );
        else {
            // `in` would also accept inherited keys such as "toString".
            for (const operator of field.operators) {
                if (!Object.hasOwn(operators, operator))
                    report(
                        "filterFields.operator-unknown",
                        `${name} operator "${String(operator)}" unknown`,
                        id,
                    );
            }
        }
    }
    if (field.ValueEditor !== undefined && !isComponent(field.ValueEditor))
        report(
            "filterFields.value-editor-not-component",
            `${name} ValueEditor is not a component`,
            id,
        );
    for (const member of FILTER_FIELD_MEMBERS) {
        if (field[member] !== undefined && typeof field[member] !== "function")
            report("filterFields.member-not-function", `${name} ${member} is not a function`, id);
    }
    return problems;
}

export function validatePipeline(pipeline: PipelineContribution): Problem[] {
    const { problems, report } = problemCollector("pipelines");
    if (!isNonEmptyString(pipeline?.id)) {
        report("pipelines.id-missing", "pipeline.id missing");
        return problems;
    }
    const { id, create } = pipeline;
    if (RESERVED_STORE_IDS.has(id))
        report("pipelines.id-reserved", `pipeline "${id}" names a store the host draws`, id);
    else if (hasOwnerSeparator(id))
        report("pipelines.id-has-colon", shortIdMessage(`pipeline "${id}"`), id);
    if (typeof create !== "function")
        report("pipelines.create-not-function", `pipeline "${id}" create is not a function`, id);
    return problems;
}

export function validateBackgroundService(service: BackgroundServiceContribution): Problem[] {
    const { problems, report } = problemCollector("backgroundServices");
    if (!isNonEmptyString(service?.id)) {
        report("backgroundServices.id-missing", "backgroundService.id missing");
        return problems;
    }
    if (hasOwnerSeparator(service.id))
        report(
            "backgroundServices.id-has-colon",
            shortIdMessage(`backgroundService "${service.id}"`),
            service.id,
        );
    if (!isComponent(service.Component))
        report(
            "backgroundServices.component-not-component",
            `backgroundService "${service.id}" Component is not a component`,
            service.id,
        );
    return problems;
}

export function validatePanel(
    panel: PanelContribution,
    environment: ValidationEnvironment,
): Problem[] {
    const { problems, report } = problemCollector("panels");
    if (!isNonEmptyString(panel?.id)) {
        report("panels.id-missing", "panel.id missing");
        return problems;
    }
    const { id, labelKey, Icon, Content } = panel;
    if (isLandmark(MAPBAR_PANEL_LAYOUT, id))
        report("panels.id-reserved", `panel "${id}" id is one of the mapbar's own`, id);
    else if (hasOwnerSeparator(id))
        report("panels.id-has-colon", shortIdMessage(`panel "${id}"`), id);
    if (!(isNonEmptyString(labelKey) && environment.translationExists(labelKey)))
        report("panels.label-key-unresolved", `panel "${id}" labelKey does not resolve`, id);
    if (!isComponent(Icon))
        report("panels.icon-not-component", `panel "${id}" Icon is not a component`, id);
    if (!isComponent(Content))
        report("panels.content-not-component", `panel "${id}" Content is not a component`, id);
    checkPlacement(
        report,
        { invalid: "panels.placement-invalid", anchorUnknown: "panels.anchor-unknown" },
        `panel "${id}"`,
        id,
        panel.placement,
        MAPBAR_PANEL_LAYOUT,
    );
    if (panel.toolId !== undefined && !isNonEmptyString(panel.toolId))
        report("panels.tool-id-not-string", `panel "${id}" toolId is not a non-empty string`, id);
    return problems;
}

/**
 * A pick response's shape, read as untrusted: its id names one of the owner's own stores
 * (short, never a host store), `onClick` is a function, and `onHover` one when present.
 * That the id is a pipeline the owner registers is checked when the owner's install ends.
 */
export function validatePickResponse(contribution: PickResponseContribution): Problem[] {
    const { problems, report } = problemCollector("pickResponses");
    const id: unknown = contribution?.id;
    if (!isNonEmptyString(id)) {
        report("pickResponses.id-missing", "pickResponse.id missing");
        return problems;
    }
    const name = `pickResponse "${id}"`;
    if (RESERVED_STORE_IDS.has(id))
        report("pickResponses.id-reserved", `${name} answers for a store only the host draws`, id);
    else if (hasOwnerSeparator(id)) report("pickResponses.id-has-colon", shortIdMessage(name), id);
    const response = (contribution.response ?? {}) as { onClick?: unknown; onHover?: unknown };
    if (typeof response.onClick !== "function")
        report("pickResponses.on-click-not-function", `${name} onClick is not a function`, id);
    if (response.onHover !== undefined && typeof response.onHover !== "function")
        report("pickResponses.on-hover-not-function", `${name} onHover is not a function`, id);
    return problems;
}

export function validateDataSourceSection(
    section: DataSourceSectionContribution,
    environment: ValidationEnvironment,
): Problem[] {
    const { problems, report } = problemCollector("dataSourceSections");
    const id: unknown = section?.id;
    if (!isNonEmptyString(id)) {
        report("dataSourceSections.id-missing", "dataSourceSection.id missing");
        return problems;
    }
    const name = `dataSourceSection "${id}"`;
    if (hasOwnerSeparator(id)) report("dataSourceSections.id-has-colon", shortIdMessage(name), id);
    if (!isNonEmptyString(section.integrationId))
        report("dataSourceSections.integration-id-missing", `${name} integrationId missing`, id);
    if (!isNonEmptyString(section.extensionId))
        report("dataSourceSections.extension-id-missing", `${name} extensionId missing`, id);
    if (!isNonEmptyString(section.labelKey))
        report("dataSourceSections.label-key-missing", `${name} labelKey missing`, id);
    else if (!environment.translationExists(section.labelKey))
        report(
            "dataSourceSections.label-key-unresolved",
            `${name} labelKey "${section.labelKey}" does not resolve`,
            id,
        );
    if (!isComponent(section.icon))
        report("dataSourceSections.icon-not-component", `${name} icon is not a component`, id);
    checkPlacement(
        report,
        {
            invalid: "dataSourceSections.placement-invalid",
            anchorUnknown: "dataSourceSections.anchor-unknown",
        },
        name,
        id,
        section.placement,
        DATA_SOURCE_SECTION_LAYOUT,
    );
    if (!isComponent(section.Component))
        report(
            "dataSourceSections.component-not-component",
            `${name} Component is not a component`,
            id,
        );
    return problems;
}

/**
 * An element type registration's rules, for `ownerId`: a short type name (or a legacy name
 * the host assigns it), the two decoders, and a style list when given.
 */
export function validateElementType(
    registration: ElementTypeRegistration,
    ownerId: string,
    environment: ValidationEnvironment,
): Problem[] {
    const { problems, report } = problemCollector("elementTypes");
    const type: unknown = registration?.type;
    if (!isNonEmptyString(type)) {
        report("elementTypes.type-missing", "elementType.type missing");
        return problems;
    }
    const name = `elementType "${type}"`;
    if (LEGACY_TYPE_NAMES.has(type)) {
        const legacyOwner = environment.legacyTypeOwner?.(type);
        if (legacyOwner !== ownerId)
            report(
                "elementTypes.legacy-name-owner",
                legacyOwner === undefined
                    ? `${name} is a legacy type name no owner here may register`
                    : `${name} is a legacy type name that only "${legacyOwner}" may register`,
                type,
            );
    } else if (hasOwnerSeparator(type))
        report("elementTypes.type-has-colon", shortIdMessage(name), type);
    if (typeof registration.fromMessage !== "function")
        report(
            "elementTypes.from-message-not-function",
            `${name} fromMessage is not a function`,
            type,
        );
    if (typeof registration.fromFeature !== "function")
        report(
            "elementTypes.from-feature-not-function",
            `${name} fromFeature is not a function`,
            type,
        );
    if (registration.style !== undefined && !Array.isArray(registration.style))
        report("elementTypes.style-not-list", `${name} style is not a list`, type);
    if (registration.onCommit !== undefined && typeof registration.onCommit !== "function")
        report("elementTypes.on-commit-not-function", `${name} onCommit is not a function`, type);
    return problems;
}

export function validateToolbarItem(
    item: ToolbarItemContribution,
    environment: ValidationEnvironment,
): Problem[] {
    const { problems, report } = problemCollector("toolbarItems");
    if (!isNonEmptyString(item?.id)) {
        report("toolbarItems.id-missing", "toolbarItem.id missing");
        return problems;
    }
    const { id } = item;
    const name = `toolbarItem "${id}"`;
    if (hasOwnerSeparator(id)) report("toolbarItems.id-has-colon", shortIdMessage(name), id);
    if (!isNonEmptyString(item.toolId))
        report("toolbarItems.tool-id-missing", `${name} toolId missing`, id);
    if (typeof item.label !== "string")
        report("toolbarItems.label-missing", `${name} label missing`, id);
    if (
        item.labelKey !== undefined &&
        !(isNonEmptyString(item.labelKey) && environment.translationExists(item.labelKey))
    )
        report(
            "toolbarItems.label-key-unresolved",
            `${name} labelKey ${JSON.stringify(item.labelKey)} does not resolve`,
            id,
        );
    if (!isComponent(item.icon))
        report("toolbarItems.icon-not-component", `${name} icon is not a component`, id);
    if (item.shortcut !== undefined && !/^[a-z]$/i.test(String(item.shortcut)))
        report("toolbarItems.shortcut-invalid", `${name} shortcut is not one letter`, id);
    checkPlacement(
        report,
        { invalid: "toolbarItems.placement-invalid", anchorUnknown: "toolbarItems.anchor-unknown" },
        name,
        id,
        item.placement,
        TOOLBAR_LAYOUT,
    );
    return problems;
}
