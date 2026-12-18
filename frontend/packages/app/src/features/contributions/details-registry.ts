// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useMemo, useSyncExternalStore } from "react";
import type { Element } from "@opencop/elements";
import {
    COORDINATE_ROW_LAYOUT,
    INFO_SECTION_LAYOUT,
    type DetailsEditFormContribution,
    type DetailsInfoSectionContribution,
    type DetailsPosition,
} from "@opencop/contributions";
import {
    contributionsIn,
    type DetailsSnapshot,
    type ResolvedDetailsHeader,
    type ResolvedEntry,
} from "@opencop/contributions/host";
import type { DetailsRegistry, Host } from "@opencop/contributions/host";
import { useAppHost } from "./HostContext";
import { ownsElement } from "./element-type-registry";

/*
 * An element whose type no owner holds (`ownsElement`) gets the host's own presentation only:
 * no owner's header, rows, forms or sections, which may assume the type's class.
 */

export type { ResolvedDetailsHeader };

export const resolveDetailsHeader = (host: Host, type: string, snapshot?: DetailsSnapshot) =>
    host.registries.details.resolveHeader(type, snapshot);

/**
 * A Coordinates row to show: the host's own row (`{ host: "position" }`, a point geometry's
 * position), or a contributed row's value under its stored id.
 */
export type CoordinateRow =
    | { readonly host: "position" }
    | { readonly id: string; readonly row: DetailsPosition };

/** The host's own Coordinates rows, from `COORDINATE_ROW_LAYOUT`. */
const HOST_COORDINATE_ROWS: readonly CoordinateRow[] = COORDINATE_ROW_LAYOUT.layout.map(
    ({ item }) => ({ host: item }),
);

/**
 * The Coordinates rows for `element`, in order: every contributed row that applies, or, when
 * none does, the host's own row. Computed on every call, because the element's geometry
 * changes in place.
 */
export function coordinateRowsFor(
    host: Host,
    element: Element,
    snapshot?: DetailsSnapshot,
): readonly CoordinateRow[] {
    if (!ownsElement(host, element)) return HOST_COORDINATE_ROWS;
    const rows = contributionsIn(
        host.registries.details.resolveCoordinateRows(element.type, snapshot),
    ).flatMap((contribution) => {
        const row = contribution.row(element);
        return row ? [{ id: contribution.id, row }] : [];
    });
    return rows.length > 0 ? rows : HOST_COORDINATE_ROWS;
}

/** The type's edit forms, by `order`. */
export const resolveDetailsEditForms = (host: Host, type: string, snapshot?: DetailsSnapshot) =>
    host.registries.details.resolveEditForms(type, snapshot);
/** The type's information sections, by `order`. */
export const resolveDetailsInfoSections = (host: Host, type: string, snapshot?: DetailsSnapshot) =>
    host.registries.details.resolveInfoSections(type, snapshot);

function useDetails(): {
    readonly host: Host;
    readonly details: DetailsRegistry;
    readonly all: DetailsSnapshot;
} {
    const host = useAppHost();
    const { details } = host.registries;
    const all = useSyncExternalStore(details.subscribe, details.getSnapshot);
    return { host, details, all };
}

const HOST_HEADER: ResolvedDetailsHeader = {};

/** The header presentation for `element`'s type; the host's default for one its owner does not hold. */
export function useDetailsHeader(element: Element): ResolvedDetailsHeader {
    const { host, details, all } = useDetails();
    const { type } = element;
    const owned = ownsElement(host, element);
    return useMemo(
        () => (owned ? details.resolveHeader(type, all) : HOST_HEADER),
        [details, all, type, owned],
    );
}

/**
 * The Coordinates rows for `element` ({@link coordinateRowsFor}); without an element, the
 * host's own row. Computed on every render, because the element's geometry changes in place.
 */
export function useDetailsCoordinateRows(element: Element | undefined): readonly CoordinateRow[] {
    const { host, all } = useDetails();
    return element ? coordinateRowsFor(host, element, all) : HOST_COORDINATE_ROWS;
}

const NO_EDIT_FORMS: readonly DetailsEditFormContribution[] = [];

/** The edit forms for `element`'s type, by order; none for one its owner does not hold. */
export function useDetailsEditForms(element: Element): readonly DetailsEditFormContribution[] {
    const { host, details, all } = useDetails();
    const { type } = element;
    const owned = ownsElement(host, element);
    return useMemo(
        () => (owned ? details.resolveEditForms(type, all) : NO_EDIT_FORMS),
        [details, all, type, owned],
    );
}

/**
 * The Information tab for `element`'s type: the tab's own sections, by id, and the
 * contributed ones, laid out by `INFO_SECTION_LAYOUT`. Without an element, the tab's own
 * sections alone.
 */
export function useDetailsInfoSections(
    element: Element | undefined,
): readonly ResolvedEntry<DetailsInfoSectionContribution>[] {
    const { host, details, all } = useDetails();
    // An element its owner does not hold gets the tab's own sections alone, as no element does.
    const type = element && ownsElement(host, element) ? element.type : undefined;
    return useMemo(
        () =>
            type === undefined
                ? INFO_SECTION_LAYOUT.layout.map(({ item }) => ({ host: item }))
                : details.resolveInfoSections(type, all),
        [details, all, type],
    );
}

/** Every registration across the surfaces, by identity, for tests that check what a disposal removed. */
export function getDetailsSurfaceEntries(host: Host): readonly object[] {
    const { details } = host.registries;
    return [
        ...details.getSnapshot().headers,
        ...details.getSnapshot().coordinateRows,
        ...details.getSnapshot().editForms,
        ...details.getSnapshot().infoSections,
    ];
}

/** Every registration, for tests that assert disposal empties the surfaces. */
export function getDetailsSurfaceCounts(
    host: Host,
): Record<"headers" | "coordinateRows" | "editForms" | "infoSections", number> {
    const { details } = host.registries;
    return {
        headers: details.getSnapshot().headers.length,
        coordinateRows: details.getSnapshot().coordinateRows.length,
        editForms: details.getSnapshot().editForms.length,
        infoSections: details.getSnapshot().infoSections.length,
    };
}
