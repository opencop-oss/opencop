// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { contributionsIn } from "@opencop/contributions/host";
import { nativeOwner, pluginOwner } from "~/features/contributions/contribution-guard";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ownElementTypes } from "~/test/element-types";
import Logger from "js-logger";
import { Line, Point } from "@opencop/elements";
import { act, render, renderHook, screen } from "~/test";
import { useDetailsHeader } from "./details-registry";
import {
    coordinateRowsFor,
    getDetailsSurfaceCounts,
    registerDetailsCoordinateRow,
    registerDetailsEditForm,
    registerDetailsHeader,
    registerDetailsInfoSection,
    registerElementMapper,
    resolveDetailsEditForms,
    resolveDetailsHeader,
    resolveDetailsInfoSections,
} from "~/test/registries";

const disposers: Array<() => void> = [];
const register = (...items: Array<() => void>) => disposers.push(...items);

const Glyph = () => <svg data-testid="glyph" />;
const OtherGlyph = () => <svg data-testid="other-glyph" />;
const element = Point.create({ position: [1, 2] });
const PANEL = "panel";

beforeEach(() => {
    vi.spyOn(Logger.get("plugins"), "error").mockImplementation(() => undefined);
});

afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose();
    vi.restoreAllMocks();
    expect(getDetailsSurfaceCounts()).toEqual({
        headers: 0,
        coordinateRows: 0,
        editForms: 0,
        infoSections: 0,
    });
});

// The elements here are of the app's own types, whose owners hold them once installed.
let disownTypes = (): void => undefined;
beforeEach(() => {
    disownTypes = ownElementTypes();
});
afterEach(() => disownTypes());

describe("details header", () => {
    it("resolves the type's registration, else the host default", () => {
        register(
            registerDetailsHeader(nativeOwner("opencop.a"), { type: "symbol", typeIcon: Glyph }),
            registerDetailsHeader(nativeOwner("opencop.b"), { type: "graphic", iconFrame: "none" }),
        );

        // The glyph comes back contained, so it is a wrapper, not `Glyph` itself.
        expect(resolveDetailsHeader("symbol").typeIcon).toBeDefined();
        expect(resolveDetailsHeader("symbol").iconFrame).toBeUndefined();
        expect(resolveDetailsHeader("graphic").iconFrame).toBe("none");
        expect(resolveDetailsHeader("line")).toEqual({ typeIcon: undefined, iconFrame: undefined });
    });

    it("takes any owner's header for any type, and refuses an owner's second for one type", () => {
        register(
            registerDetailsHeader(nativeOwner("opencop.a"), { type: "graphic", iconFrame: "none" }),
            registerDetailsHeader(pluginOwner("acme.plugin"), {
                type: "graphic",
                typeIcon: OtherGlyph,
            }),
        );

        expect(() =>
            registerDetailsHeader(nativeOwner("opencop.a"), {
                type: "graphic",
                iconFrame: "active",
            }),
        ).toThrow('"opencop.a" already presents "graphic"');
    });

    it("prefers the header of the owner whose mapper draws the type, else the first by owner precedence; removing it shows the next", () => {
        const TYPE = "acme.kit:thing";
        // Registered first, but a plugin ranks after a native subject.
        const drawerHeader = registerDetailsHeader(pluginOwner("acme.kit"), {
            type: TYPE,
            iconFrame: "none",
        });
        register(
            registerDetailsHeader(nativeOwner("opencop.shapes"), {
                type: TYPE,
                iconFrame: "active",
            }),
        );
        expect(resolveDetailsHeader(TYPE).iconFrame).toBe("active");

        register(registerElementMapper(pluginOwner("acme.kit"), { type: TYPE, map: () => [] }));
        expect(resolveDetailsHeader(TYPE).iconFrame).toBe("none");

        drawerHeader();
        expect(resolveDetailsHeader(TYPE).iconFrame).toBe("active");
    });

    it.each([
        [{ type: "" }, "type missing"],
        [{ iconFrame: "none" }, "type missing"],
        [{ type: "line", iconFrame: "dashed" }, 'iconFrame "dashed" unknown'],
        [{ type: "line", typeIcon: "svg" }, "typeIcon is not a component"],
    ])("refuses %o", (contribution, error) => {
        expect(() =>
            registerDetailsHeader(nativeOwner("opencop.a"), contribution as never),
        ).toThrow(error);
    });

    it("contains a glyph that throws: it renders nothing and the panel survives", () => {
        const Broken = () => {
            throw new Error("glyph broke");
        };
        register(
            registerDetailsHeader(nativeOwner("opencop.a"), { type: "line", typeIcon: Broken }),
        );
        const { typeIcon: Icon } = resolveDetailsHeader("line");
        vi.spyOn(console, "error").mockImplementation(() => undefined);

        render(
            <div>
                <span>{PANEL}</span>
                {Icon && <Icon color="red" />}
            </div>,
        );

        expect(screen.getByText(PANEL)).toBeInTheDocument();
    });
});

describe("details coordinate rows", () => {
    const row = (labelKey: string) => () => ({ position: [3, 4] as const, labelKey });

    it("shows the host's own row when no contributed row applies", () => {
        register(
            registerDetailsCoordinateRow(nativeOwner("opencop.a"), {
                id: "never",
                type: "point",
                row: () => null,
            }),
        );

        expect(coordinateRowsFor(element)).toEqual([{ host: "position" }]);
        expect(coordinateRowsFor(Line.create({ positions: [0, 0, 1, 1] }))).toEqual([
            { host: "position" },
        ]);
    });

    it("adds the rows of every owner for the type, natives first, in place of the host's", () => {
        register(
            registerDetailsCoordinateRow(pluginOwner("acme.plugin"), {
                id: "extra",
                type: "point",
                row: row("acme"),
            }),
            registerDetailsCoordinateRow(nativeOwner("opencop.shapes"), {
                id: "center",
                type: "point",
                row: row("shapes"),
            }),
        );

        expect(coordinateRowsFor(element)).toEqual([
            { id: "opencop.shapes:center", row: { position: [3, 4], labelKey: "shapes" } },
            { id: "acme.plugin:extra", row: { position: [3, 4], labelKey: "acme" } },
        ]);
    });

    it("gives an element whose type no owner holds the host's row only", () => {
        register(
            registerDetailsCoordinateRow(nativeOwner("opencop.shapes"), {
                id: "center",
                type: "point",
                row: row("shapes"),
            }),
        );
        // The type's owner went away; a panel can still hold the element.
        disownTypes();

        expect(coordinateRowsFor(element)).toEqual([{ host: "position" }]);
    });

    it("refuses an owner's second row under one id for a type", () => {
        const first = { id: "center", type: "point", row: row("a") };
        register(registerDetailsCoordinateRow(nativeOwner("opencop.a"), first));

        expect(() => registerDetailsCoordinateRow(nativeOwner("opencop.a"), first)).toThrow(
            'id "opencop.a:center" is already registered for "point"',
        );
    });

    it("contains a row that throws as no row", () => {
        register(
            registerDetailsCoordinateRow(nativeOwner("opencop.a"), {
                id: "broken",
                type: "point",
                row: () => {
                    throw new Error("row broke");
                },
            }),
        );

        expect(coordinateRowsFor(element)).toEqual([{ host: "position" }]);
    });
});

describe("details edit forms", () => {
    const form = (id: string, type: string, order: number) => ({
        id,
        type,
        placement: { order },
        Component: Glyph,
    });

    it("lists the type's forms by order, and only that type's", () => {
        register(
            registerDetailsEditForm(nativeOwner("opencop.a"), form("second", "symbol", 20)),
            registerDetailsEditForm(nativeOwner("opencop.b"), form("first", "symbol", 10)),
            registerDetailsEditForm(nativeOwner("opencop.a"), form("lines", "line", 10)),
        );

        // Owner by owner (here by id), then each owner's own order.
        expect(resolveDetailsEditForms("symbol").map((f) => f.id)).toEqual([
            "opencop.a:second",
            "opencop.b:first",
        ]);
        expect(resolveDetailsEditForms("line").map((f) => f.id)).toEqual(["opencop.a:lines"]);
        expect(resolveDetailsEditForms("circle")).toEqual([]);
    });

    it("refuses an id already registered for the type, and allows it for another type", () => {
        register(registerDetailsEditForm(nativeOwner("opencop.a"), form("dup", "line", 1)));

        expect(() =>
            registerDetailsEditForm(nativeOwner("opencop.a"), form("dup", "line", 2)),
        ).toThrow('id "opencop.a:dup" is already registered for "line"');
        register(registerDetailsEditForm(nativeOwner("opencop.a"), form("dup", "polygon", 1)));
    });

    it("refuses a form without a type", () => {
        expect(() =>
            registerDetailsEditForm(nativeOwner("opencop.a"), {
                id: "untyped",
                Component: Glyph,
            } as never),
        ).toThrow("type missing");
    });
});

describe("details information sections", () => {
    it("lays the type's sections out among the tab's own, each beside its landmark", () => {
        register(
            registerDetailsInfoSection(nativeOwner("opencop.a"), {
                id: "late",
                type: "polygon",
                Component: Glyph,
            }),
            registerDetailsInfoSection(nativeOwner("opencop.a"), {
                id: "shapes",
                type: "polygon",
                placement: { at: { anchor: "coordinates", side: "after" } },
                Component: Glyph,
            }),
        );

        expect(
            resolveDetailsInfoSections("polygon").map((entry) =>
                "host" in entry ? entry.host : "item" in entry ? entry.item.id : "|",
            ),
        ).toEqual([
            "live-stream",
            "identity",
            "coordinates",
            "opencop.a:shapes",
            "timestamps",
            "motion",
            "contacts",
            "attributes",
            "opencop.a:late",
        ]);
        expect(contributionsIn(resolveDetailsInfoSections("symbol"))).toEqual([]);
    });
});

describe("contained edit forms and information sections", () => {
    const bad = Point.create({ position: [3, 4] });
    const good = Point.create({ position: [5, 6] });
    const OK = "renders";
    const SIBLING = "sibling";
    const Breaks = ({ element: shown }: { element: unknown }) => {
        if (shown === bad) throw new Error("form broke");
        return <span>{OK}</span>;
    };
    const Sibling = () => <span>{SIBLING}</span>;
    // Each surface renders its own components, so their props stay typed per surface.
    const surfaces = [
        {
            surface: "details-edit-form",
            register: registerDetailsEditForm,
            show: (shown: typeof bad) =>
                resolveDetailsEditForms("point").map(({ id, Component }) => (
                    <Component key={id} element={shown} canEditGeometry canEditProperties />
                )),
        },
        {
            surface: "details-info-section",
            register: registerDetailsInfoSection,
            show: (shown: typeof bad) =>
                contributionsIn(resolveDetailsInfoSections("point")).map(({ id, Component }) => (
                    <Component key={id} element={shown} />
                )),
        },
    ] as const;

    it.each(surfaces)(
        "$surface: a component that throws renders nothing, is logged against its owner, and spares its sibling",
        ({ surface, register: registerOne, show }) => {
            vi.spyOn(console, "error").mockImplementation(() => undefined);
            register(
                registerOne(nativeOwner("opencop.a"), {
                    id: "broken",
                    type: "point",
                    Component: Breaks,
                }),
                registerOne(nativeOwner("opencop.b"), {
                    id: "sibling",
                    type: "point",
                    Component: Sibling,
                }),
            );

            render(<div>{show(bad)}</div>);

            expect(screen.getByText(SIBLING)).toBeInTheDocument();
            expect(screen.queryByText(OK)).not.toBeInTheDocument();
            expect(String(vi.mocked(Logger.get("plugins").error).mock.calls[0]?.[0])).toContain(
                `native:opencop.a:${surface}/point/opencop.a:broken:Component`,
            );
        },
    );

    it.each(surfaces)(
        "$surface: after throwing for one element, it renders for the next",
        ({ register: registerOne, show }) => {
            vi.spyOn(console, "error").mockImplementation(() => undefined);
            register(
                registerOne(nativeOwner("opencop.a"), {
                    id: "broken",
                    type: "point",
                    Component: Breaks,
                }),
            );

            const { rerender } = render(<div>{show(bad)}</div>);
            expect(screen.queryByText(OK)).not.toBeInTheDocument();

            rerender(<div>{show(good)}</div>);
            expect(screen.getByText(OK)).toBeInTheDocument();
        },
    );
});

describe("panel hooks", () => {
    it("re-resolve when a registration for the open element's type arrives", () => {
        const { result } = renderHook(() => useDetailsHeader(element));
        expect(result.current.iconFrame).toBeUndefined();

        act(() => {
            register(
                registerDetailsHeader(nativeOwner("opencop.a"), {
                    type: "point",
                    iconFrame: "none",
                }),
            );
        });

        expect(result.current.iconFrame).toBe("none");
    });
});
