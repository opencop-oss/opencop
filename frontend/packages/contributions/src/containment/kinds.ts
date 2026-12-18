// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { noop } from "lodash";
import type { Element } from "@opencop/elements";
import type { DrawGrammar, EditIntent, EditModel, ToolDescriptor } from "@opencop/tools";
import type { Primitive } from "@opencop/scene";
import type { FilterField } from "@opencop/ui";
import type { ContextMenuItemContribution } from "../context-menu.ts";
import type { BackgroundServiceContribution } from "../background-service.ts";
import type { PanelContribution } from "../panel.ts";
import type { DataSourceSectionContribution } from "../data-source-section.ts";
import type {
    DetailsEditFormContribution,
    DetailsHeaderContribution,
    DetailsInfoSectionContribution,
    DetailsCoordinateRowContribution,
} from "../details.ts";
import type { ElementMapper, MapperState } from "../element-mapper.ts";
import type { PickResponse } from "../pick-response.ts";
import type {
    ContributedPipeline,
    PipelineContribution,
    PipelineDraft,
    PipelineEnvironment,
    PipelineSelector,
    PipelineSink,
    PipelineState,
} from "../pipeline.ts";
import type { Containment } from "./containment.ts";
import { containMembers, type ContainmentPolicy } from "./members.ts";
import type { ContributionOrigin, ContributionOwner } from "./origin.ts";

/*
 * Each contribution type's containment: what every member holding contributed code
 * costs when it throws. The fallbacks are the host's — what the operator sees instead —
 * so they live here, beside the contracts, and are applied the same way by every host. A
 * plugin supplies none of them.
 */

/**
 * Where a failure in one of a tool's members is attributed. One spelling for every place
 * that contains a tool's code — the host's render sites for its components — so a log line and
 * a test read the same origin.
 */
export function toolOrigin(
    owner: ContributionOwner | undefined,
    toolId: string,
    phase: ToolPhase,
): ContributionOrigin {
    return { owner, contribution: toolId, phase };
}

/** The members of a tool that hold contributed code, by the phase a failure is attributed to. */
export type ToolPhase =
    | "editor"
    | "hints"
    | "grammarHints"
    | "controlPoints"
    | "applyHandle"
    | "hitTest"
    | "applyBoundary"
    | "translate";

const NO_INTENT: EditIntent = { kind: "none" };

type Method = (...args: never[]) => unknown;

/** `method` guarded under `origin`, typed as it is: a throw returns `fallback()`. */
function guarded<F extends Method>(
    containment: Containment,
    origin: ContributionOrigin,
    method: F,
    fallback: () => ReturnType<F>,
): F {
    return containment.guard<Parameters<F>, ReturnType<F>>(
        origin,
        method as unknown as (...args: Parameters<F>) => ReturnType<F>,
        fallback,
    ) as unknown as F;
}

/** An edit model with every method wrapped once: a throw grabs, moves and changes nothing. */
function containEditModel(
    containment: Containment,
    origin: (phase: ToolPhase) => ContributionOrigin,
    model: EditModel,
): EditModel {
    const { hitTest, applyBoundary, translate } = model;
    // Delegates to the model, so a model built as a class keeps its other members.
    return Object.assign(Object.create(model) as EditModel, {
        controlPoints: guarded(
            containment,
            origin("controlPoints"),
            model.controlPoints.bind(model),
            () => [],
        ),
        applyHandle: guarded(
            containment,
            origin("applyHandle"),
            model.applyHandle.bind(model),
            noop,
        ),
        ...(hitTest && {
            hitTest: guarded(containment, origin("hitTest"), hitTest.bind(model), () => NO_INTENT),
        }),
        ...(applyBoundary && {
            applyBoundary: guarded(
                containment,
                origin("applyBoundary"),
                applyBoundary.bind(model),
                noop,
            ),
        }),
        ...(typeof translate === "function" && {
            translate: guarded(containment, origin("translate"), translate.bind(model), noop),
        }),
    });
}

/** A grammar whose `hints` are contained: a throw shows no grammar hints. */
function containGrammarHints(
    containment: Containment,
    origin: (phase: ToolPhase) => ContributionOrigin,
    grammar: DrawGrammar,
): DrawGrammar {
    if (!grammar.hints) return grammar;
    // Delegates to the grammar, so a grammar built as a class keeps its methods.
    return Object.assign(Object.create(grammar) as DrawGrammar, {
        hints: guarded(containment, origin("grammarHints"), grammar.hints.bind(grammar), () => []),
    });
}

/**
 * A tool with every member the host calls wrapped once, at registration: its editor in the
 * owner's boundary; its kit's `hints` (a throw shows the grammar's defaults) and its
 * grammar's (a throw shows none); every edit-model method, each with a fallback that leaves
 * the product as it is. A params-derived grammar keeps its factory bare (its `ToolError` is
 * a refusal the host reads) and has the grammar it returns contained.
 */
export function containTool(
    containment: Containment,
    owner: ContributionOwner,
    tool: ToolDescriptor,
): ToolDescriptor {
    const origin = (phase: ToolPhase) => toolOrigin(owner, tool.id, phase);
    const { draw, editor } = tool;
    const { grammar, hints, editModel } = draw;
    return {
        ...tool,
        ...(editor && { editor: containment.containComponent(origin("editor"), editor) }),
        draw: {
            ...draw,
            grammar:
                typeof grammar === "function"
                    ? (params) => containGrammarHints(containment, origin, grammar(params))
                    : containGrammarHints(containment, origin, grammar),
            ...(typeof hints === "function" && {
                hints: containment.guard(
                    origin("hints"),
                    hints,
                    (_error, _state, defaults) => defaults,
                ),
            }),
            ...(editModel && { editModel: containEditModel(containment, origin, editModel) }),
        },
    };
}

/** Where a failure in a toolbar item's icon is attributed: the item, by its stored id. */
export function toolbarItemOrigin(
    owner: ContributionOwner | undefined,
    itemId: string,
): ContributionOrigin {
    return { owner, contribution: `toolbar-item/${itemId}`, phase: "icon" };
}

const FILTER_FIELD: ContainmentPolicy<FilterField> = {
    newDraft: { fallback: () => undefined },
    formatValue: { fallback: () => undefined },
    companions: { fallback: () => undefined },
    claims: { fallback: () => null },
    ValueEditor: { render: true },
};

/** A filter field with every contributed member wrapped once; a throw costs only that member's output. */
export function containFilterField<F extends FilterField>(
    containment: Containment,
    owner: ContributionOwner,
    field: F,
): F {
    const contribution = `filter-field/${field.id}`;
    containment.rearmContributions(contribution);
    // The policy wraps only `FilterField` members; every other member is copied as it is.
    return containMembers(
        containment,
        field,
        (phase) => ({ owner, contribution, phase }),
        FILTER_FIELD,
    ) as F;
}

const DETAILS_HEADER: ContainmentPolicy<DetailsHeaderContribution> = { typeIcon: { render: true } };

export function containDetailsHeader(
    containment: Containment,
    owner: ContributionOwner,
    header: DetailsHeaderContribution,
): DetailsHeaderContribution {
    const contribution = `details-header/${header.type}`;
    containment.rearmContributions(contribution);
    return containMembers(
        containment,
        header,
        (phase) => ({ owner, contribution, phase }),
        DETAILS_HEADER,
    );
}

const DETAILS_COORDINATE_ROW: ContainmentPolicy<DetailsCoordinateRowContribution> = {
    row: { fallback: () => null },
};

/** A coordinate row with its `row` contained: a throw costs that row only. */
export function containDetailsCoordinateRow(
    containment: Containment,
    owner: ContributionOwner,
    row: DetailsCoordinateRowContribution,
): DetailsCoordinateRowContribution {
    const contribution = `details-coordinate-row/${row.type}/${row.id}`;
    containment.rearmContributions(contribution);
    return containMembers(
        containment,
        row,
        (phase) => ({ owner, contribution, phase }),
        DETAILS_COORDINATE_ROW,
    );
}

const DETAILS_EDIT_FORM: ContainmentPolicy<DetailsEditFormContribution> = {
    Component: { render: true },
};
const DETAILS_INFO_SECTION: ContainmentPolicy<DetailsInfoSectionContribution> = {
    Component: { render: true },
};

/** An edit form or information section, attributed to `<surface>/<type>/<id>`. */
function containListed<C extends DetailsEditFormContribution | DetailsInfoSectionContribution>(
    containment: Containment,
    owner: ContributionOwner,
    surface: string,
    contribution: C,
    policy: ContainmentPolicy<C>,
): C {
    const name = `${surface}/${contribution.type}/${contribution.id}`;
    containment.rearmContributions(name);
    return containMembers(
        containment,
        contribution,
        (phase) => ({ owner, contribution: name, phase }),
        policy,
    );
}

export function containDetailsEditForm(
    containment: Containment,
    owner: ContributionOwner,
    form: DetailsEditFormContribution,
): DetailsEditFormContribution {
    return containListed(containment, owner, "details-edit-form", form, DETAILS_EDIT_FORM);
}

export function containDetailsInfoSection(
    containment: Containment,
    owner: ContributionOwner,
    section: DetailsInfoSectionContribution,
): DetailsInfoSectionContribution {
    return containListed(containment, owner, "details-info-section", section, DETAILS_INFO_SECTION);
}

const DATA_SOURCE_SECTION: ContainmentPolicy<DataSourceSectionContribution> = {
    icon: { render: true },
    Component: { render: true },
};

/**
 * A data source section with its icon and component contained, attributed to
 * `data-source-section/<integrationId>/<id>`: a throw renders nothing in its place.
 */
export function containDataSourceSection(
    containment: Containment,
    owner: ContributionOwner,
    section: DataSourceSectionContribution,
): DataSourceSectionContribution {
    const contribution = `data-source-section/${section.integrationId}/${section.id}`;
    containment.rearmContributions(contribution);
    return containMembers(
        containment,
        section,
        (phase) => ({ owner, contribution, phase }),
        DATA_SOURCE_SECTION,
    );
}

const CONTEXT_MENU_ITEM: ContainmentPolicy<ContextMenuItemContribution> = {
    Content: { render: true },
};

/** A menu item with its rendered body contained; an action item holds no code and passes through. */
export function containContextMenuItem(
    containment: Containment,
    owner: ContributionOwner,
    item: ContextMenuItemContribution,
): ContextMenuItemContribution {
    if (!("Content" in item)) return item;
    const contribution = `context-menu/${item.id}`;
    containment.rearmContributions(contribution);
    return containMembers(
        containment,
        item,
        (phase) => ({ owner, contribution, phase }),
        CONTEXT_MENU_ITEM,
    );
}

const PICK_RESPONSE: ContainmentPolicy<PickResponse> = {
    onClick: { fallback: noop },
    onHover: { fallback: noop },
};

/**
 * A pick response whose `onClick` or `onHover` throw is logged against its owner; the click
 * goes on as unanswered, the hover as unheard.
 */
export function containPickResponse(
    containment: Containment,
    owner: ContributionOwner,
    id: string,
    response: PickResponse,
): PickResponse {
    const contribution = `pick-response/${id}`;
    return containMembers(
        containment,
        response,
        (phase) => ({ owner, contribution, phase }),
        PICK_RESPONSE,
    );
}

/**
 * `primitives` when the host can draw them: a fresh array of objects it may write its
 * decoration onto. Anything else — not an array, a frozen array, or an item that is no
 * extensible object — throws, so the guard reports it and draws nothing for the element.
 */
function drawable(primitives: unknown): Primitive[] {
    if (!Array.isArray(primitives) || Object.isFrozen(primitives))
        throw new Error("map returned no array the host can draw (an array it may write to)");
    for (const primitive of primitives)
        if (typeof primitive !== "object" || primitive === null || !Object.isExtensible(primitive))
            throw new Error(
                "map returned a primitive the host cannot decorate (frozen, or no object)",
            );
    return primitives as Primitive[];
}

/**
 * A selector's invariant, asserted in DEV only: the same state picks an equal value (by
 * `equalityFn`, else identity), or a subscriber re-renders or re-maps on every read. A
 * breach is reported once, against the selector's origin, and the first pick is returned.
 * Production calls `select` once and checks nothing.
 */
function stableSelect<A extends object, S>(
    containment: Containment,
    origin: ContributionOrigin,
    select: (state: A) => S,
    equalityFn?: (next: S, prev: S) => boolean,
): (state: A) => S {
    if (!import.meta.env.DEV) return select;
    let reported = false;
    return (state) => {
        const picked = select(state);
        if (reported) return picked;
        const again = select(state);
        if (!(equalityFn ? equalityFn(again, picked) : Object.is(again, picked))) {
            reported = true;
            containment.reportContributionFailure(
                { ...origin, phase: "invariant:select" },
                new Error(
                    "select picked an unequal value from the same state: return the same object, or declare an equalityFn",
                ),
            );
        }
        return picked;
    };
}

/** The part of the host's state a mapper may read, whatever else `state` carries. */
function toMapperState({ units, icons, text, view }: MapperState): MapperState {
    return { units, icons, text: { size: text.size }, view };
}

/**
 * A mapper with every call wrapped once: a throw draws, previews or selects nothing. Hand
 * written rather than a {@link ContainmentPolicy}: `select` and `equalityFn` sit inside
 * `selector`, and a selector is handed only {@link MapperState}, never the rest of the host's.
 */
export function containElementMapper(
    containment: Containment,
    owner: ContributionOwner,
    mapper: ElementMapper<Element, unknown>,
): ElementMapper<Element, unknown> {
    const contribution = `element-mapper/${mapper.type}`;
    containment.rearmContributions(contribution);
    const origin = (phase: string): ContributionOrigin => ({ owner, contribution, phase });
    const { selector, preview, textSetting } = mapper;
    const select = selector && selector.select.bind(selector);
    const equalityFn = selector?.equalityFn?.bind(selector);
    return {
        type: mapper.type,
        textSetting,
        textIsContent: mapper.textIsContent,
        selector: select && {
            debounce: selector.debounce,
            select: containment.guard<[MapperState], unknown>(
                origin("select"),
                stableSelect(
                    containment,
                    origin("select"),
                    (state: MapperState) => select(toMapperState(state)),
                    equalityFn,
                ),
                () => undefined,
            ),
            equalityFn:
                equalityFn && containment.guard(origin("equalityFn"), equalityFn, () => false),
        },
        map: containment.guard<[Element, unknown], Primitive[]>(
            origin("map"),
            (element, selected) => drawable(mapper.map(element, selected)),
            () => [],
        ),
        preview:
            preview &&
            containment.guard<[Element], CanvasImageSource | null>(
                origin("preview"),
                preview.bind(mapper),
                () => null,
            ),
    };
}

const INERT_PIPELINE: ContributedPipeline = { initialize: noop, dispose: noop };

/**
 * A pipeline whose `create`, `initialize` and `dispose`, every selector and listener it
 * subscribes on the sink, and its reads of the draft are each wrapped once: a throw is
 * logged against its owner. A throwing `create` gets a pipeline that does nothing, a
 * throwing selector picks `undefined`, and a throwing draft read reads no draft. The sink
 * hands its selectors only {@link PipelineState}, whatever the host's state carries.
 */
export function containPipeline(
    containment: Containment,
    owner: ContributionOwner,
    pipeline: PipelineContribution,
): PipelineContribution {
    const contribution = `pipeline/${pipeline.id}`;
    containment.rearmContributions(contribution);
    const origin = (phase: string): ContributionOrigin => ({ owner, contribution, phase });
    // Narrowed here as well as by the host, as a mapper's state is: whatever a host hands
    // over, a pipeline reads only these fields.
    const narrow = ({ units, icons, text, view, historical }: PipelineState): PipelineState => ({
        units,
        icons,
        text: { size: text.size },
        view,
        historical,
    });
    const containDraft = (draft: PipelineDraft): PipelineDraft => ({
        get: containment.guard(
            origin("draft"),
            () => draft.get(),
            () => null,
        ),
        subscribe: (listener) =>
            draft.subscribe(containment.guard(origin("draftListener"), listener, noop)),
    });
    const containSink = (sink: PipelineSink): PipelineSink => ({
        get: () => narrow(sink.get()),
        subscribe: <S>(selector: PipelineSelector<S>, listener: (next: S, prev: S) => void) =>
            sink.subscribe<S>(
                {
                    select: containment.guard<[PipelineState], S>(
                        origin("select"),
                        stableSelect(
                            containment,
                            origin("select"),
                            (state: PipelineState) => selector.select(narrow(state)),
                            selector.equalityFn?.bind(selector),
                        ),
                        // What a throwing selector picks, whatever its type promises.
                        () => undefined as S,
                    ),
                    equalityFn:
                        selector.equalityFn &&
                        containment.guard<[S, S], boolean>(
                            origin("equalityFn"),
                            (next, prev) => selector.equalityFn!(next, prev),
                            () => false,
                        ),
                    debounce: selector.debounce,
                },
                containment.guard<[S, S], void>(origin("listener"), listener, noop),
            ),
    });
    const create = containment.guard<[PipelineEnvironment], ContributedPipeline>(
        origin("create"),
        pipeline.create.bind(pipeline),
        () => INERT_PIPELINE,
    );
    return {
        id: pipeline.id,
        create: (environment) => {
            const created = create({
                ...environment,
                sink: containSink(environment.sink),
                draft: containDraft(environment.draft),
            });
            // Members are read inside the guards: `create` may return something malformed.
            return {
                initialize: containment.guard(
                    origin("initialize"),
                    () => created.initialize(),
                    noop,
                ),
                dispose: containment.guard(origin("dispose"), () => created.dispose(), noop),
            };
        },
    };
}

const BACKGROUND_SERVICE: ContainmentPolicy<BackgroundServiceContribution> = {
    Component: { render: true },
};

/** A background service whose `Component` renders inside the owner's boundary. */
export function containBackgroundService(
    containment: Containment,
    owner: ContributionOwner,
    service: BackgroundServiceContribution,
): BackgroundServiceContribution {
    const contribution = `background-service/${service.id}`;
    containment.rearmContributions(contribution);
    return containMembers(
        containment,
        service,
        (phase) => ({ owner, contribution, phase }),
        BACKGROUND_SERVICE,
    );
}

const PANEL: ContainmentPolicy<PanelContribution> = {
    Icon: { render: true },
    Content: { render: true },
};

/** A panel whose `Icon` and `Content` each render inside the owner's boundary. */
export function containPanel(
    containment: Containment,
    owner: ContributionOwner,
    panel: PanelContribution,
): PanelContribution {
    const contribution = `panel/${panel.id}`;
    containment.rearmContributions(contribution);
    return containMembers(containment, panel, (phase) => ({ owner, contribution, phase }), PANEL);
}

/**
 * The members each kind contains, by the kind's name as its registry refuses under: every
 * member its {@link ContainmentPolicy} names, and for the hand-written ones (element mappers,
 * pipelines, element types) every member they wrap. The conformance suite throws from each one.
 */
export const CONTAINED_MEMBERS: Readonly<Record<string, readonly string[]>> = {
    "filter-field": Object.keys(FILTER_FIELD),
    "details-header": Object.keys(DETAILS_HEADER),
    "details-coordinate-row": Object.keys(DETAILS_COORDINATE_ROW),
    "details-edit-form": Object.keys(DETAILS_EDIT_FORM),
    "details-info-section": Object.keys(DETAILS_INFO_SECTION),
    "data-source-section": Object.keys(DATA_SOURCE_SECTION),
    "context-menu": Object.keys(CONTEXT_MENU_ITEM),
    "pick-response": Object.keys(PICK_RESPONSE),
    "element-mapper": ["select", "equalityFn", "map", "preview"],
    "element-type": ["fromMessage", "fromFeature", "onCommit", "onChange"],
    pipeline: ["create", "initialize", "dispose"],
    "background-service": Object.keys(BACKGROUND_SERVICE),
    panel: Object.keys(PANEL),
    "toolbar-item": [],
    tool: [
        "editor",
        "hints",
        "grammarHints",
        "controlPoints",
        "applyHandle",
        "hitTest",
        "applyBoundary",
        "translate",
    ],
};
