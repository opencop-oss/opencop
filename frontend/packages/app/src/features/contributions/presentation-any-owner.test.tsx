// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it } from "vitest";
import { contributionsIn } from "@opencop/contributions/host";
import { Polygon } from "@opencop/elements";
import { renderHook } from "~/test";
import { installPlugins } from "~/test/plugins";

import { pluginOwner } from "./contribution-guard";
import { useDetailsHeader, useDetailsInfoSections } from "./details-registry";
import { useContextMenuItems } from "./context-menu-registry";
import {
    coordinateRowsFor,
    resolveContextMenuItems,
    resolveDetailsEditForms,
    resolveDetailsHeader,
    resolveDetailsInfoSections,
} from "~/test/registries";
import { testHost } from "~/test/host";

/**
 * Presentation is additive across owners: an owner presents a type another owner registers
 * and draws (here shapes' `polygon`), on every presentation surface, and nothing ties a
 * presentation to the type's owner. An element of the type once its owner is gone gets none of it.
 */
const PRESENTER = pluginOwner("acme.annotate");
const polygon = () => Polygon.create({ positions: [0, 0, 1, 0, 1, 1] });
const Nothing = () => null;

const stops: (() => void)[] = [];
afterEach(() => stops.splice(0).forEach((stop) => stop()));

function presentPolygon() {
    stops.push(installPlugins(["opencop.shapes"]));
    const ctx = testHost().contextFor(PRESENTER);
    stops.push(
        ctx.registerDetailsHeader({ type: "polygon", iconFrame: "none" }),
        ctx.registerDetailsCoordinateRow({
            id: "centroid",
            type: "polygon",
            row: () => ({ position: [7, 8], labelKey: "acme.annotate:centroid" }),
        }),
        ctx.registerDetailsEditForm({ id: "notes-form", type: "polygon", Component: Nothing }),
        ctx.registerDetailsInfoSection({ id: "notes", type: "polygon", Component: Nothing }),
        ctx.registerContextMenuItem({
            id: "annotate",
            target: { kind: "object", type: "polygon" },
            Content: Nothing,
        }),
    );
}

describe("presenting a type another owner registers and draws", () => {
    it("is taken on every presentation surface", () => {
        presentPolygon();

        // The presenter's header is kept; shapes draws `polygon`, so its own header is the one
        // the panel uses (its glyph, the host's default frame).
        expect(testHost().registries.details.getSnapshot().headers).toContainEqual(
            expect.objectContaining({ ownerId: PRESENTER.ownerId }),
        );
        expect(resolveDetailsHeader("polygon")).toEqual({
            typeIcon: expect.any(Function),
            iconFrame: undefined,
        });
        expect(coordinateRowsFor(polygon())).toContainEqual({
            id: "acme.annotate:centroid",
            row: { position: [7, 8], labelKey: "acme.annotate:centroid" },
        });
        expect(resolveDetailsEditForms("polygon").map(({ id }) => id)).toContain(
            "acme.annotate:notes-form",
        );
        expect(
            contributionsIn(resolveDetailsInfoSections("polygon")).map(({ id }) => id),
        ).toContain("acme.annotate:notes");
        expect(
            contributionsIn(resolveContextMenuItems({ type: "polygon", historical: false })).map(
                ({ id }) => id,
            ),
        ).toContain("acme.annotate:annotate");
    });

    it("gives an element whose type's owner went away the host's own presentation only", () => {
        presentPolygon();
        // Shapes goes; the presenter's registrations stay.
        stops.shift()?.();
        const element = polygon();

        expect(renderHook(() => useDetailsHeader(element)).result.current).toEqual({});
        expect(coordinateRowsFor(element)).toEqual([{ host: "position" }]);
        expect(
            contributionsIn(renderHook(() => useDetailsInfoSections(element)).result.current),
        ).toEqual([]);
        expect(renderHook(() => useContextMenuItems(element, false)).result.current).toEqual({
            before: [],
            after: [],
        });
    });
});
