// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { shuffle } from "lodash";
import { describe, expect, it } from "vitest";
import type { Layout, PlacementHint } from "../placement.ts";
import type { ListLayout } from "../placement.ts";
import { resolveLayout, type PlacedContribution, type ResolvedEntry } from "./layout.ts";

const SHAPES = "opencop.shapes";
const WATCHBOX = "opencop.watchbox";
const NATIVES = [SHAPES, "opencop.lasso", "opencop.media-icons", "opencop.measure", WATCHBOX];
const PRECEDENCE = () => NATIVES;

const item = (
    ownerId: string,
    short: string,
    placement?: PlacementHint,
): PlacedContribution<string> => {
    const id = `${ownerId}:${short}`;
    return { id, ownerId, placement, value: id };
};

/** Each entry as a string: a host item's id, a contribution's, or `|` for a separator. */
const names = (entries: readonly ResolvedEntry<string>[]) =>
    entries.map((entry) => ("host" in entry ? entry.host : "item" in entry ? entry.item : "|"));

const MAPBAR: ListLayout = {
    layout: [
        "overlays",
        "captures",
        "events",
        "map-filters",
        "filters",
        "notifications",
        "settings",
    ].map((id) => ({ item: id })),
    defaultHint: { anchor: "settings", side: "before" },
};

const TOOLBAR: ListLayout = {
    layout: [
        { item: "interact" },
        { point: "interaction" },
        { separator: true },
        { point: "draw" },
    ],
    defaultHint: { anchor: "draw", side: "after" },
};

/**
 * The shipped draw strip's items as they might register: shapes' tools in their own order, then
 * three plugins' tools in an order that is not their id order.
 */
const DRAW_STRIP = [
    ...["point", "line", "arrow", "angle", "polygon", "circle", "rectangle"].map((short, order) =>
        item(SHAPES, short, { order }),
    ),
    item("opencop.textbox", "textbox"),
    item("opencop.mil-symbols", "symbol"),
    item("acme.charts", "chart"),
];

describe("resolveLayout", () => {
    it("keeps the host's own items in the layout's order, a contribution beside its landmark", () => {
        expect(names(resolveLayout(MAPBAR, [item(WATCHBOX, "watchbox")], PRECEDENCE))).toEqual([
            "overlays",
            "captures",
            "events",
            "map-filters",
            "filters",
            "notifications",
            "opencop.watchbox:watchbox",
            "settings",
        ]);
    });

    it("gives one order whatever the registration order: owners by precedence, then plugins by id", () => {
        const expected = [
            "interact",
            "|",
            ...DRAW_STRIP.slice(0, 7).map(({ id }) => id),
            "acme.charts:chart",
            "opencop.mil-symbols:symbol",
            "opencop.textbox:textbox",
        ];
        for (let run = 0; run < 50; run++)
            expect(names(resolveLayout(TOOLBAR, shuffle(DRAW_STRIP), PRECEDENCE))).toEqual(
                expected,
            );
    });

    it("lets a plugin order that differs from the id order win", () => {
        const precedence = () => [...NATIVES, "opencop.textbox", "opencop.mil-symbols"];

        expect(names(resolveLayout(TOOLBAR, DRAW_STRIP, precedence)).slice(-3)).toEqual([
            "opencop.textbox:textbox",
            "opencop.mil-symbols:symbol",
            "acme.charts:chart",
        ]);
    });

    it("puts an owner's items at one landmark side in its own order, before and after", () => {
        const items = [
            item(SHAPES, "late", { at: { anchor: "events", side: "after" }, order: 2 }),
            item(SHAPES, "early", { at: { anchor: "events", side: "after" }, order: 1 }),
            item(SHAPES, "before", { at: { anchor: "events", side: "before" } }),
        ];

        expect(names(resolveLayout(MAPBAR, items, PRECEDENCE)).slice(1, 6)).toEqual([
            "captures",
            "opencop.shapes:before",
            "events",
            "opencop.shapes:early",
            "opencop.shapes:late",
        ]);
    });

    it("never lets a contribution take a host item's place, whatever its id", () => {
        const namesake: PlacedContribution<string> = {
            id: "interact",
            ownerId: "host",
            value: "x",
        };

        expect(names(resolveLayout(TOOLBAR, [namesake], PRECEDENCE))).toEqual([
            "interact",
            "|",
            "x",
        ]);
    });

    it("drops separators at either end and beside another separator", () => {
        const layout: Layout = [
            { separator: true },
            { item: "interact" },
            { separator: true },
            { separator: true },
            { point: "draw" },
            { separator: true },
        ];

        expect(names(resolveLayout({ ...TOOLBAR, layout }, [], PRECEDENCE))).toEqual(["interact"]);
        expect(
            names(resolveLayout({ ...TOOLBAR, layout }, [item(SHAPES, "point")], PRECEDENCE)),
        ).toEqual(["interact", "|", "opencop.shapes:point"]);
    });
});
