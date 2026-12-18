// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { createElement, type ComponentType } from "react";
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONTAINED_MEMBERS, pluginOwner, type Containment } from "../containment/index.ts";
import {
    CONTRIBUTION_FIXTURES,
    FIXTURE_PLUGIN_ID,
    VALID_CONTRIBUTIONS,
    type ProblemKind,
} from "../validation/index.ts";
import type { PipelineContribution } from "../pipeline.ts";
import type { DrawGrammar, ToolDescriptor } from "@opencop/tools";
import * as surfaces from "./surfaces.ts";
import {
    surfaceConformance,
    type ConformanceMember,
    type ConformanceRow,
} from "./surface-conformance.ts";
import { createSurfaceRegistry, type SurfaceDescriptor } from "./surface.ts";

const OWNER = pluginOwner(FIXTURE_PLUGIN_ID);
const ENVIRONMENT = { translationExists: () => true, namespaceHolder: () => undefined };

/** A member that throws on every call. */
const thrower = (member: string) => (): never => {
    throw new Error(`${member} threw`);
};

/** The first fixture breaking a rule every owner meets, for `kind`. */
function malformed(kind: ProblemKind): ConformanceRow["malformed"] {
    const fixture = CONTRIBUTION_FIXTURES.find(
        (candidate) => candidate.kind === kind && candidate.owners === "any",
    );
    if (!fixture) throw new Error(`no fixture for ${kind}`);
    return { item: fixture.items[0], rule: fixture.rule };
}

/** A call to a function member on the stored item. */
const calls = (read: (stored: never) => () => unknown, ...args: unknown[]) =>
    ((stored: never) => (read(stored) as (...a: unknown[]) => unknown)(...args)) as (
        stored: never,
    ) => unknown;

/** A component member that throws when it renders, and its render. */
function rendered(
    kind: ProblemKind,
    member: string,
    extra: Record<string, unknown> = {},
): ConformanceMember {
    return {
        throwing: () => ({ ...VALID_CONTRIBUTIONS[kind], ...extra, [member]: thrower(member) }),
        call: (stored) =>
            render(
                createElement((stored as Record<string, ComponentType>)[member] as ComponentType),
            ).unmount(),
        render: true,
    };
}

/** A function member that throws when called, and its call with `args`. */
function called(kind: ProblemKind, member: string, ...args: unknown[]): ConformanceMember {
    return {
        throwing: () => ({ ...VALID_CONTRIBUTIONS[kind], [member]: thrower(member) }),
        call: calls((stored) => (stored as Record<string, () => unknown>)[member], ...args),
    };
}

const MAPPER_STATE = { units: "metric", icons: {}, text: { size: 1 }, view: {} };
const PIPELINE_ENVIRONMENT = {
    sink: { get: () => MAPPER_STATE, subscribe: () => () => undefined },
    draft: { get: () => null, subscribe: () => () => undefined },
};

const TOOL = VALID_CONTRIBUTIONS.tools;
const PICK_TARGET = {
    screen: { x: 0, y: 0 },
    hit: { responseId: "things", ref: { type: "things", key: "k" } },
    elements: [],
};
const HINT_STATE = { phase: "armed", placed: 0, movable: true } as const;
const EDIT_MODEL = {
    controlPoints: () => [],
    applyHandle: () => undefined,
    hitTest: () => ({ kind: "none" }),
    applyBoundary: () => undefined,
    translate: () => undefined,
};

/** Every descriptor's row, by its export in `surfaces.ts`. */
const ROWS: Record<keyof typeof surfaces, ConformanceRow> = {
    backgroundServiceSurface: {
        descriptor: (containment) => surfaces.backgroundServiceSurface({ containment }),
        owner: OWNER,
        valid: () => VALID_CONTRIBUTIONS.backgroundServices,
        malformed: malformed("backgroundServices"),
        members: { Component: rendered("backgroundServices", "Component") },
    },
    contextMenuSurface: {
        descriptor: (containment) => surfaces.contextMenuSurface({ containment }),
        owner: OWNER,
        valid: () => VALID_CONTRIBUTIONS.contextMenuItems,
        malformed: malformed("contextMenuItems"),
        members: {
            Content: {
                ...rendered("contextMenuItems", "Content"),
                throwing: () => ({
                    id: "fixture-item",
                    target: { kind: "ground" },
                    Content: thrower("Content"),
                }),
            },
        },
    },
    dataSourceSectionSurface: {
        descriptor: (containment) =>
            surfaces.dataSourceSectionSurface({ containment, environment: ENVIRONMENT }),
        owner: OWNER,
        valid: () => VALID_CONTRIBUTIONS.dataSourceSections,
        malformed: malformed("dataSourceSections"),
        members: {
            icon: rendered("dataSourceSections", "icon"),
            Component: rendered("dataSourceSections", "Component"),
        },
    },
    detailsCoordinateRowSurface: {
        descriptor: (containment) => surfaces.detailsCoordinateRowSurface({ containment }),
        owner: OWNER,
        valid: () => VALID_CONTRIBUTIONS.detailsCoordinateRows,
        malformed: malformed("detailsCoordinateRows"),
        members: { row: called("detailsCoordinateRows", "row", {}) },
    },
    detailsEditFormSurface: {
        descriptor: (containment) => surfaces.detailsEditFormSurface({ containment }),
        owner: OWNER,
        valid: () => VALID_CONTRIBUTIONS.detailsEditForms,
        malformed: malformed("detailsEditForms"),
        members: { Component: rendered("detailsEditForms", "Component") },
    },
    detailsHeaderSurface: {
        descriptor: (containment) => surfaces.detailsHeaderSurface({ containment }),
        owner: OWNER,
        valid: () => VALID_CONTRIBUTIONS.detailsHeaders,
        malformed: malformed("detailsHeaders"),
        members: { typeIcon: rendered("detailsHeaders", "typeIcon") },
    },
    detailsInfoSectionSurface: {
        descriptor: (containment) => surfaces.detailsInfoSectionSurface({ containment }),
        owner: OWNER,
        valid: () => VALID_CONTRIBUTIONS.detailsInfoSections,
        malformed: malformed("detailsInfoSections"),
        members: { Component: rendered("detailsInfoSections", "Component") },
    },
    elementMapperSurface: {
        descriptor: (containment) =>
            surfaces.elementMapperSurface({
                containment,
                environment: ENVIRONMENT,
                typeOwner: (type) =>
                    type === "opencop.other:foreign-type" ? "opencop.other" : undefined,
            }),
        owner: OWNER,
        valid: () => VALID_CONTRIBUTIONS.elementMappers,
        malformed: malformed("elementMappers"),
        dangling: {
            item: () => ({
                ...VALID_CONTRIBUTIONS.elementMappers,
                type: "opencop.other:foreign-type",
            }),
            names: '"opencop.other:foreign-type" is an element type of "opencop.other"',
        },
        members: {
            select: {
                throwing: () => ({
                    ...VALID_CONTRIBUTIONS.elementMappers,
                    selector: { select: thrower("select") },
                }),
                call: calls(
                    (stored) => (stored as { selector: { select: () => unknown } }).selector.select,
                    MAPPER_STATE,
                ),
            },
            equalityFn: {
                throwing: () => ({
                    ...VALID_CONTRIBUTIONS.elementMappers,
                    selector: { select: () => 1, equalityFn: thrower("equalityFn") },
                }),
                call: calls(
                    (stored) =>
                        (stored as { selector: { equalityFn: () => unknown } }).selector.equalityFn,
                    1,
                    2,
                ),
            },
            map: called("elementMappers", "map", {}, undefined),
            preview: called("elementMappers", "preview", {}),
        },
    },
    elementTypeSurface: {
        descriptor: (containment) =>
            surfaces.elementTypeSurface({ containment, environment: ENVIRONMENT }),
        owner: OWNER,
        valid: () => VALID_CONTRIBUTIONS.elementTypes,
        malformed: malformed("elementTypes"),
        members: {
            fromMessage: { ...called("elementTypes", "fromMessage", {}, {}), neverTrips: true },
            fromFeature: { ...called("elementTypes", "fromFeature", {}, {}), neverTrips: true },
            onCommit: called("elementTypes", "onCommit", {}),
            onChange: {
                throwing: () => ({
                    ...VALID_CONTRIBUTIONS.elementTypes,
                    style: [
                        {
                            label: "fill",
                            input: {
                                type: "swatch",
                                defaultValue: "",
                                onChange: thrower("onChange"),
                            },
                        },
                    ],
                }),
                call: (stored) =>
                    (
                        stored as {
                            style: { input: { onChange: (e: unknown, v: unknown) => void } }[];
                        }
                    ).style[0].input.onChange({}, "red"),
            },
        },
    },
    filterFieldSurface: {
        descriptor: (containment) =>
            surfaces.filterFieldSurface({ containment, environment: ENVIRONMENT }),
        owner: OWNER,
        valid: () => VALID_CONTRIBUTIONS.filterFields,
        malformed: malformed("filterFields"),
        members: {
            newDraft: called("filterFields", "newDraft"),
            formatValue: called("filterFields", "formatValue"),
            companions: called("filterFields", "companions"),
            claims: called("filterFields", "claims"),
            ValueEditor: rendered("filterFields", "ValueEditor"),
        },
    },
    panelSurface: {
        descriptor: (containment) =>
            surfaces.panelSurface({ containment, environment: ENVIRONMENT }),
        owner: OWNER,
        valid: () => VALID_CONTRIBUTIONS.panels,
        malformed: malformed("panels"),
        reserved: {
            item: () => ({ ...VALID_CONTRIBUTIONS.panels, id: "settings" }),
            rule: "panels.id-reserved",
        },
        members: { Icon: rendered("panels", "Icon"), Content: rendered("panels", "Content") },
    },
    pickResponseSurface: {
        descriptor: (containment) => surfaces.pickResponseSurface({ containment }),
        owner: OWNER,
        valid: () => VALID_CONTRIBUTIONS.pickResponses,
        malformed: malformed("pickResponses"),
        reserved: {
            item: () => ({ ...VALID_CONTRIBUTIONS.pickResponses, id: "elements" }),
            rule: "pickResponses.id-reserved",
        },
        members: {
            onClick: {
                throwing: () => ({
                    ...VALID_CONTRIBUTIONS.pickResponses,
                    response: { onClick: thrower("onClick") },
                }),
                call: calls(
                    (stored) =>
                        (stored as { response: { onClick: () => unknown } }).response.onClick,
                    PICK_TARGET,
                ),
            },
            onHover: {
                throwing: () => ({
                    ...VALID_CONTRIBUTIONS.pickResponses,
                    response: { onClick: thrower("onClick"), onHover: thrower("onHover") },
                }),
                call: calls(
                    (stored) =>
                        (stored as { response: { onHover: () => unknown } }).response.onHover,
                    null,
                ),
            },
        },
    },
    pipelineSurface: {
        descriptor: (containment) => surfaces.pipelineSurface({ containment }),
        owner: OWNER,
        valid: () => VALID_CONTRIBUTIONS.pipelines,
        malformed: malformed("pipelines"),
        members: {
            create: called("pipelines", "create", PIPELINE_ENVIRONMENT),
            initialize: {
                throwing: () => ({
                    ...VALID_CONTRIBUTIONS.pipelines,
                    create: () => ({ initialize: thrower("initialize"), dispose: () => null }),
                }),
                call: (stored) =>
                    (stored as PipelineContribution)
                        .create(PIPELINE_ENVIRONMENT as never)
                        .initialize(),
            },
            dispose: {
                throwing: () => ({
                    ...VALID_CONTRIBUTIONS.pipelines,
                    create: () => ({ initialize: () => null, dispose: thrower("dispose") }),
                }),
                call: (stored) =>
                    (stored as PipelineContribution)
                        .create(PIPELINE_ENVIRONMENT as never)
                        .dispose(),
            },
        },
    },
    toolbarItemSurface: {
        descriptor: () => surfaces.toolbarItemSurface({ environment: ENVIRONMENT }),
        owner: OWNER,
        valid: () => VALID_CONTRIBUTIONS.toolbarItems,
        malformed: malformed("toolbarItems"),
        members: {},
    },
    toolSurface: {
        descriptor: (containment) => surfaces.toolSurface({ containment }),
        owner: OWNER,
        valid: () => VALID_CONTRIBUTIONS.tools,
        malformed: malformed("tools"),
        members: {
            editor: {
                ...rendered("tools", "editor"),
                throwing: () => ({ ...VALID_CONTRIBUTIONS.tools, editor: thrower("editor") }),
            },
            hints: {
                throwing: () => ({ ...TOOL, draw: { ...TOOL.draw, hints: thrower("hints") } }),
                call: (stored) =>
                    (
                        (stored as ToolDescriptor).draw.hints as (
                            state: unknown,
                            defaults: readonly unknown[],
                        ) => unknown
                    )(HINT_STATE, []),
            },
            grammarHints: {
                throwing: () => ({
                    ...TOOL,
                    draw: { grammar: { ...TOOL.draw.grammar, hints: thrower("grammarHints") } },
                }),
                call: (stored) =>
                    ((stored as ToolDescriptor).draw.grammar as DrawGrammar).hints(HINT_STATE),
            },
            ...Object.fromEntries(
                (
                    [
                        "controlPoints",
                        "applyHandle",
                        "hitTest",
                        "applyBoundary",
                        "translate",
                    ] as const
                ).map((member) => [
                    member,
                    {
                        throwing: () => ({
                            ...TOOL,
                            draw: {
                                ...TOOL.draw,
                                editModel: { ...EDIT_MODEL, [member]: thrower(member) },
                            },
                        }),
                        call: (stored: never) =>
                            (
                                (stored as ToolDescriptor).draw.editModel as unknown as Record<
                                    string,
                                    () => unknown
                                >
                            )[member](),
                    } satisfies ConformanceMember,
                ]),
            ),
        },
    },
};

beforeEach(() => {
    // A component that throws is reported by React as well as by the boundary.
    vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe.each(Object.entries(ROWS))("the %s descriptor", (_name, row) => {
    it.each(surfaceConformance(row).map((check) => [check.name, check] as const))(
        "%s",
        (_check, check) => check.run(),
    );
});

describe("the conformance table", () => {
    it("has a row for every descriptor, and every row throws from every member its kind contains", () => {
        expect(Object.keys(ROWS).sort()).toEqual(Object.keys(surfaces).sort());
        for (const row of Object.values(ROWS)) {
            const { kind } = row.descriptor(undefined as unknown as Containment);
            expect(Object.keys(row.members).sort(), kind).toEqual(
                [...(CONTAINED_MEMBERS[kind] ?? ["<no entry in CONTAINED_MEMBERS>"])].sort(),
            );
        }
    });
});

describe("a new kind", () => {
    interface Widget {
        readonly id: string;
        readonly render?: () => unknown;
    }

    /** A kind no host has: a descriptor and its fixtures, and nothing else. */
    const widgetSurface = (
        containment: Containment,
        { contain = true, validate = true } = {},
    ): SurfaceDescriptor<Widget, Widget, "widget"> => ({
        kind: "widget",
        entryKey: "widget",
        collision: "refuse",
        validate: (widget) =>
            validate && !widget.id
                ? [
                      {
                          kind: "panels",
                          rule: "panels.id-missing",
                          severity: "error",
                          message: "widget.id missing",
                      } as never,
                  ]
                : [],
        scope: (owner, widget) => ({ ...widget, id: `${owner.ownerId}:${widget.id}` }),
        identity: (widget) => widget.id,
        contain: (owner, widget) =>
            contain && widget.render
                ? {
                      ...widget,
                      render: containment.guard(
                          { owner, contribution: `widget/${widget.id}`, phase: "render" },
                          widget.render,
                          () => undefined,
                      ),
                  }
                : widget,
        origin: (widget) => `widget/${widget.id}`,
    });

    const widgetRow = (options?: Parameters<typeof widgetSurface>[1]): ConformanceRow => ({
        descriptor: (containment) => widgetSurface(containment, options) as never,
        owner: OWNER,
        valid: () => ({ id: "w" }),
        malformed: { item: { id: "" }, rule: "panels.id-missing" },
        members: {
            render: {
                throwing: () => ({ id: "w", render: thrower("render") }),
                call: (stored) => (stored as Required<Widget>).render(),
            },
        },
    });

    it("passes the suite with only a descriptor and its fixtures", () => {
        for (const check of surfaceConformance(widgetRow())) check.run();
    });

    it("fails the suite when its descriptor leaves a member uncontained", () => {
        const failing = surfaceConformance(widgetRow({ contain: false })).filter((check) => {
            try {
                check.run();
                return false;
            } catch {
                return true;
            }
        });
        expect(failing.map(({ name }) => name)).toContain(
            "contains a throw from render, reported against its origin",
        );
    });

    it("fails the suite when its descriptor drops a rule", () => {
        const check = surfaceConformance(widgetRow({ validate: false })).find(({ name }) =>
            name.startsWith("refuses a malformed item"),
        );
        expect(() => check?.run()).toThrow();
    });

    /** The names of the checks `row` fails. */
    const failed = (row: ConformanceRow) =>
        surfaceConformance(row)
            .filter((check) => {
                try {
                    check.run();
                    return false;
                } catch {
                    return true;
                }
            })
            .map(({ name }) => name);

    /** The widget row with its descriptor changed by `change`. */
    const changed = (
        change: (descriptor: SurfaceDescriptor<Widget, Widget, "widget">) => object,
        fixtures: Partial<ConformanceRow> = {},
    ): ConformanceRow => ({
        ...widgetRow(),
        descriptor: (containment) => {
            const descriptor = widgetSurface(containment);
            return { ...descriptor, ...change(descriptor) } as never;
        },
        ...fixtures,
    });

    it("fails the suite when its held text does not name the holder", () => {
        expect(
            failed(changed(() => ({ held: (widget: Widget) => `"${widget.id}" is taken.` }))),
        ).toEqual(["refuses a held identity, naming its holder"]);
    });

    it("fails the suite when a dangling reference crashes rather than being refused", () => {
        const row = changed(
            () => ({
                references: (_owner: unknown, widget: Widget & { target?: { id: string } }) => [
                    widget.target!.id,
                ],
            }),
            { dangling: { item: () => ({ id: "d" }), names: "d" } },
        );
        expect(failed(row)).toContain("refuses a dangling reference");
    });

    it("fails the suite when a reserved identity crashes rather than being refused", () => {
        const row = changed(
            (descriptor) => ({
                validate: (widget: Widget, owner: never) => {
                    if (widget.id === "reserved") throw new TypeError("crashed");
                    return descriptor.validate(widget, owner);
                },
            }),
            { reserved: { item: () => ({ id: "reserved" }), rule: "panels.id-reserved" } },
        );
        expect(failed(row)).toContain(
            "refuses an identity the kind's rules reserve (panels.id-reserved)",
        );
    });

    /** A widget kind that reserves the id "reserved" and refuses a reference to "missing". */
    const reserving = (fixtures: Partial<ConformanceRow>) =>
        changed(
            (descriptor) => ({
                validate: (widget: Widget, owner: never) =>
                    widget.id === "reserved"
                        ? [
                              {
                                  kind: "panels",
                                  rule: "panels.id-reserved",
                                  severity: "error",
                                  message: "widget.id reserved",
                              },
                          ]
                        : descriptor.validate(widget, owner),
                references: (_owner: unknown, widget: Widget) =>
                    widget.id.endsWith(":missing") ? ['"missing" is not registered.'] : [],
            }),
            fixtures,
        );

    it("passes a reserved identity refused with its rule and a dangling reference its references name", () => {
        expect(
            failed(
                reserving({
                    reserved: { item: () => ({ id: "reserved" }), rule: "panels.id-reserved" },
                    dangling: { item: () => ({ id: "missing" }), names: '"missing"' },
                }),
            ),
        ).toEqual([]);
    });

    it("fails the suite when a reserved identity is refused for another rule", () => {
        const row = reserving({
            reserved: { item: () => ({ id: "" }), rule: "panels.id-reserved" },
        });
        expect(failed(row)).toEqual([
            "refuses an identity the kind's rules reserve (panels.id-reserved)",
        ]);
    });

    it("fails the suite when a dangling reference is refused by a rule, not by its references", () => {
        const row = reserving({ dangling: { item: () => ({ id: "" }), names: '"missing"' } });
        expect(failed(row)).toEqual(["refuses a dangling reference"]);
    });

    it("fails the suite when a dangling reference's refusal does not name it", () => {
        const row = reserving({ dangling: { item: () => ({ id: "missing" }), names: '"other"' } });
        expect(failed(row)).toEqual(["refuses a dangling reference"]);
    });

    it("is refused by the registry for a held identity without any code of its own", () => {
        const registry = createSurfaceRegistry(widgetSurface(undefined as never, {}), {
            containment: { rearmContributions: () => undefined } as never,
        });
        registry.register(OWNER, { id: "w" });
        expect(() => registry.register(OWNER, { id: "w" })).toThrow(/already held/);
    });
});
