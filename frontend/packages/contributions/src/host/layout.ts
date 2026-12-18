// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { groupBy, sortBy } from "lodash";
import {
    listLandmarks,
    type LandmarkSide,
    type ListLayout,
    type PlacementHint,
} from "../placement.ts";

/** A contribution to an ordered list: its stored id, its owner, its hint, and what it carries. */
export interface PlacedContribution<T> {
    readonly id: string;
    readonly ownerId: string;
    readonly placement?: PlacementHint;
    readonly value: T;
}

/** One resolved entry: a host item (by id), a contribution, or a separator. */
export type ResolvedEntry<T> =
    | { readonly host: string }
    | { readonly item: T }
    | { readonly separator: true };

/**
 * The order of owners, wherever two owners' contributions meet: at one landmark side of an
 * ordered list, on one shortcut, on one element type's header or edit tool. Native subjects in
 * the composition root's order, then plugins. An owner it does not list sorts after every
 * listed one, by id; so an empty list orders every owner by id.
 */
export type OwnerPrecedence = () => readonly string[];

/**
 * The sort keys that order owners by `precedence`: their rank, then their id. Never their
 * registration order.
 */
export function ownerOrder(
    precedence: OwnerPrecedence,
): [
    (entry: { readonly ownerId: string }) => number,
    (entry: { readonly ownerId: string }) => string,
] {
    const order = precedence();
    return [
        ({ ownerId }) => {
            const at = order.indexOf(ownerId);
            return at < 0 ? order.length : at;
        },
        ({ ownerId }) => ownerId,
    ];
}

const sideKey = ({ anchor, side }: LandmarkSide) => `${side}\u0000${anchor}`;

/**
 * Resolves one ordered list from its contributions and its layout.
 *
 * - The layout's items are the host's own, in the layout's order.
 * - A contribution goes beside its hinted landmark — or the list's default, when it names
 *   none — ordered by `precedence`, then its hint's `order`, then its id. Registration order
 *   changes nothing.
 * - A separator at either end or beside another separator is dropped.
 */
export function resolveLayout<T>(
    list: ListLayout,
    contributions: readonly PlacedContribution<T>[],
    precedence: OwnerPrecedence,
): ResolvedEntry<T>[] {
    const landmarks = listLandmarks(list);
    const ordered = sortBy(contributions, [
        ...ownerOrder(precedence),
        ({ placement }) => placement?.order ?? Number.POSITIVE_INFINITY,
        ({ id }) => id,
    ]);
    const groups = groupBy(ordered, ({ placement }) => {
        const hinted = placement?.at;
        return sideKey(hinted && landmarks.has(hinted.anchor) ? hinted : list.defaultHint);
    });

    const out: ResolvedEntry<T>[] = [];
    const emit = (group: readonly PlacedContribution<T>[] | undefined) => {
        for (const { value } of group ?? []) out.push({ item: value });
    };
    for (const entry of list.layout) {
        if ("separator" in entry) {
            out.push(entry);
            continue;
        }
        const name = "item" in entry ? entry.item : entry.point;
        emit(groups[sideKey({ anchor: name, side: "before" })]);
        if ("item" in entry) out.push({ host: entry.item });
        emit(groups[sideKey({ anchor: name, side: "after" })]);
    }
    return collapseSeparators(out);
}

/** Drops a separator at either end or beside another separator. */
function collapseSeparators<T>(entries: readonly ResolvedEntry<T>[]): ResolvedEntry<T>[] {
    const out: ResolvedEntry<T>[] = [];
    for (const entry of entries) {
        const isSeparator = "separator" in entry;
        if (isSeparator && (out.length === 0 || "separator" in out[out.length - 1]!)) continue;
        out.push(entry);
    }
    while (out.length > 0 && "separator" in out[out.length - 1]!) out.pop();
    return out;
}

/** The contributions of a resolved list, in order, without host items or separators. */
export function contributionsIn<T>(entries: readonly ResolvedEntry<T>[]): T[] {
    return entries.flatMap((entry) => ("item" in entry ? [entry.item] : []));
}
