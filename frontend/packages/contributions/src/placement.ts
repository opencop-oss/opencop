// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * One side of a landmark: a named place in an ordered list that the host owns — one of its
 * own items (the mapbar's Settings panel) or a named insertion point (the start of the
 * toolbar's draw strip).
 */
export interface LandmarkSide {
    /** A landmark the list publishes in its default layout. */
    readonly anchor: string;
    readonly side: "before" | "after";
}

/**
 * Where a contribution goes: beside a landmark the list publishes, then by the owner's own
 * order.
 *
 * A contribution never names another owner's item or rank: contributions of several owners
 * at one landmark side follow the host's owner precedence (native subjects first, then
 * plugins), then each owner's `order`, then the stored id. Load order changes nothing.
 */
export interface PlacementHint {
    /** A landmark the list publishes. Omitted ⇒ the list's default landmark. */
    readonly at?: LandmarkSide;
    /** Order among this owner's own items at the same landmark side; lower first. */
    readonly order?: number;
}

/**
 * One entry of a list's layout: a host item, by its id; a named insertion point (a landmark
 * with no item); or a separator.
 */
export type LayoutEntry =
    | { readonly item: string }
    | { readonly point: string }
    | { readonly separator: true };

/**
 * The order of one list, as data: the host's own items, named points and separators. A
 * contribution never appears in it; it lands beside a landmark by its hint.
 */
export type Layout = readonly LayoutEntry[];

/** The landmarks a layout publishes: its items and named points, in order. */
export function landmarksOf(layout: Layout): readonly string[] {
    return layout.flatMap((entry) =>
        "item" in entry ? [entry.item] : "point" in entry ? [entry.point] : [],
    );
}

/**
 * An ordered list as the host publishes it: its default layout, whose items are the host's
 * own and whose items and points are the list's landmarks, and where a contribution goes when
 * it names no landmark.
 */
export interface ListLayout {
    readonly layout: Layout;
    readonly defaultHint: LandmarkSide;
}

/** A list's landmarks, the names a placement hint may anchor on. */
export function listLandmarks(list: ListLayout): ReadonlySet<string> {
    return new Set(landmarksOf(list.layout));
}
