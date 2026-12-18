// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ComponentType } from "react";
import type {
    DetailsCoordinateRowContribution,
    DetailsEditFormContribution,
    DetailsHeaderContribution,
    DetailsInfoSectionContribution,
    DetailsTypeIconProps,
} from "../details.ts";
import { COORDINATE_ROW_LAYOUT, EDIT_FORM_LAYOUT, INFO_SECTION_LAYOUT } from "../details.ts";
import type { ListLayout, PlacementHint } from "../placement.ts";
import { sortBy } from "lodash";
import {
    contributionsIn,
    ownerOrder,
    resolveLayout,
    type OwnerPrecedence,
    type ResolvedEntry,
} from "./layout.ts";
import {
    containDetailsEditForm,
    containDetailsHeader,
    containDetailsInfoSection,
    containDetailsCoordinateRow,
    type Containment,
    type ContributionOwner,
} from "../containment/index.ts";
import {
    validateDetailsEditForm,
    validateDetailsHeader,
    validateDetailsInfoSection,
    validateDetailsCoordinateRow,
    scopedId,
    type Problem,
} from "../validation/index.ts";
import { storedElementType } from "./element-types.ts";
import { createSurfaceRegistry, type SurfaceDescriptor } from "./surface.ts";

/** A registration, with its owner and its contributed code contained. */
export interface DetailsEntry<C> extends ContributionOwner {
    readonly contribution: C;
}

/** What the panel resolves from. A new object whenever any details surface changes. */
export interface DetailsSnapshot {
    readonly headers: readonly DetailsEntry<DetailsHeaderContribution>[];
    readonly coordinateRows: readonly DetailsEntry<DetailsCoordinateRowContribution>[];
    readonly editForms: readonly DetailsEntry<DetailsEditFormContribution>[];
    readonly infoSections: readonly DetailsEntry<DetailsInfoSectionContribution>[];
}

/** The header presentation for a type; a field is `undefined` where the host's default applies. */
export interface ResolvedDetailsHeader {
    readonly typeIcon?: ComponentType<DetailsTypeIconProps>;
    readonly iconFrame?: "active" | "none";
}

export interface DetailsRegistry {
    registerHeader(owner: ContributionOwner, contribution: DetailsHeaderContribution): () => void;
    registerCoordinateRow(
        owner: ContributionOwner,
        contribution: DetailsCoordinateRowContribution,
    ): () => void;
    registerEditForm(
        owner: ContributionOwner,
        contribution: DetailsEditFormContribution,
    ): () => void;
    registerInfoSection(
        owner: ContributionOwner,
        contribution: DetailsInfoSectionContribution,
    ): () => void;
    /**
     * The header presentation for a type: the registration of the owner whose element mapper
     * draws the type, else the first by owner precedence; a field it leaves out is
     * `undefined`, where the host's default applies.
     */
    resolveHeader(type: string, snapshot?: DetailsSnapshot): ResolvedDetailsHeader;
    /**
     * The Coordinates section for a type: the host's own row (`position`) and the contributed
     * ones, in order. The host's row shows only when no contributed row applies to the element.
     */
    resolveCoordinateRows(
        type: string,
        snapshot?: DetailsSnapshot,
    ): readonly ResolvedEntry<DetailsCoordinateRowContribution>[];
    /**
     * The type's edit forms, in their layout's order. The host's own position input,
     * `geometry`, shows only when none applies, so the forms are listed alone.
     */
    resolveEditForms(
        type: string,
        snapshot?: DetailsSnapshot,
    ): readonly DetailsEditFormContribution[];
    /** The Information tab for a type: its own sections (by id) and the contributed ones, in order. */
    resolveInfoSections(
        type: string,
        snapshot?: DetailsSnapshot,
    ): readonly ResolvedEntry<DetailsInfoSectionContribution>[];
    readonly getSnapshot: () => DetailsSnapshot;
    readonly subscribe: (listener: () => void) => () => void;
}

/**
 * The details header kind: any owner may present any type, once per owner and type; its
 * type a reference by the one rule, its glyph contained.
 */
export function detailsHeaderSurface({
    containment,
}: {
    readonly containment: Containment;
}): SurfaceDescriptor<DetailsHeaderContribution, DetailsHeaderContribution, "contribution"> {
    return {
        kind: "details-header",
        entryKey: "contribution",
        collision: "refuse",
        validate: validateDetailsHeader,
        scope: (owner, header) => ({
            ...header,
            type: storedElementType(owner.ownerId, header.type),
        }),
        identity: (header, owner) => `${owner.ownerId}/${header.type}`,
        held: (header, holder) => `"${holder.ownerId}" already presents "${header.type}".`,
        contain: (owner, header) => containDetailsHeader(containment, owner, header),
        origin: (header) => `details-header/${header.type}`,
    };
}

/** A many-valued surface's contribution: an item placed in its list for its type. */
interface OrderedContribution {
    readonly id: string;
    readonly type: string;
    readonly placement?: PlacementHint;
}

/**
 * A many-valued details kind: contributions by type (a reference by the one rule) and
 * owner-scoped `id`, one per id and type, contained by `contain`.
 */
function orderedSurface<C extends OrderedContribution>(
    kind: string,
    validate: (contribution: C) => readonly Problem[],
    contain: (owner: ContributionOwner, contribution: C) => C,
): SurfaceDescriptor<C, C, "contribution"> {
    return {
        kind,
        entryKey: "contribution",
        collision: "refuse",
        validate,
        scope: (owner, contribution) => ({
            ...contribution,
            id: scopedId(owner.ownerId, contribution.id),
            type: storedElementType(owner.ownerId, contribution.type),
        }),
        identity: (contribution) => `${contribution.type}/${contribution.id}`,
        held: (contribution, holder) =>
            `id "${contribution.id}" is already registered for "${contribution.type}" by "${holder.ownerId}".`,
        contain,
        origin: (contribution) => `${kind}/${contribution.type}/${contribution.id}`,
    };
}

/** The details coordinate-row kind: rows by type and owner-scoped id, its `row` contained. */
export const detailsCoordinateRowSurface = ({
    containment,
}: {
    readonly containment: Containment;
}) =>
    orderedSurface<DetailsCoordinateRowContribution>(
        "details-coordinate-row",
        validateDetailsCoordinateRow,
        (owner, row) => containDetailsCoordinateRow(containment, owner, row),
    );

/** The details edit-form kind: forms by type and owner-scoped id, its component contained. */
export const detailsEditFormSurface = ({ containment }: { readonly containment: Containment }) =>
    orderedSurface<DetailsEditFormContribution>(
        "details-edit-form",
        validateDetailsEditForm,
        (owner, form) => containDetailsEditForm(containment, owner, form),
    );

/** The details information-section kind: sections by type and owner-scoped id, contained. */
export const detailsInfoSectionSurface = ({ containment }: { readonly containment: Containment }) =>
    orderedSurface<DetailsInfoSectionContribution>(
        "details-info-section",
        validateDetailsInfoSection,
        (owner, section) => containDetailsInfoSection(containment, owner, section),
    );

/** A many-valued surface: its registry, and its resolution by `list` for one type. */
function ordered<C extends OrderedContribution>(
    descriptor: SurfaceDescriptor<C, C, "contribution">,
    list: ListLayout,
    containment: Containment,
    ownerPrecedence: OwnerPrecedence,
) {
    const registry = createSurfaceRegistry(descriptor, { containment });
    const resolve = (type: string, all: readonly DetailsEntry<C>[]): ResolvedEntry<C>[] =>
        resolveLayout(
            list,
            all
                .filter((entry) => entry.contribution.type === type)
                .map(({ ownerId, contribution }) => ({
                    id: contribution.id,
                    ownerId,
                    placement: contribution.placement,
                    value: contribution,
                })),
            ownerPrecedence,
        );
    return { registry, resolve };
}

/**
 * The registries of the details panel's surfaces: the header, the Coordinates section's
 * rows, the edit form's inputs and the Information tab's sections. Every contribution
 * names one element type, and the panel resolves by the selected element's `type`.
 * Presentation is additive: any owner may present any type, whoever registered it and
 * whoever draws it. Contributed code is contained once, at registration, by each surface's
 * own containment. One instance per host.
 */
export function createDetailsRegistry({
    containment,
    ownerPrecedence,
    drawerOf,
}: {
    readonly containment: Containment;
    /** The order of owners at one landmark, and among a type's headers; omitted, owners by id. */
    readonly ownerPrecedence?: OwnerPrecedence;
    /** The owner whose element mapper draws a type, which the header prefers. */
    readonly drawerOf?: (type: string) => string | undefined;
}): DetailsRegistry {
    const precedence = ownerPrecedence ?? (() => []);
    const headers = {
        registry: createSurfaceRegistry(detailsHeaderSurface({ containment }), { containment }),
    };
    const coordinateRows = ordered(
        detailsCoordinateRowSurface({ containment }),
        COORDINATE_ROW_LAYOUT,
        containment,
        precedence,
    );
    const editForms = ordered(
        detailsEditFormSurface({ containment }),
        EDIT_FORM_LAYOUT,
        containment,
        precedence,
    );
    const infoSections = ordered(
        detailsInfoSectionSurface({ containment }),
        INFO_SECTION_LAYOUT,
        containment,
        precedence,
    );

    const take = (): DetailsSnapshot => ({
        headers: headers.registry.getEntries(),
        coordinateRows: coordinateRows.registry.getEntries(),
        editForms: editForms.registry.getEntries(),
        infoSections: infoSections.registry.getEntries(),
    });
    let snapshot = take();
    const listeners = new Set<() => void>();
    for (const surface of [headers, coordinateRows, editForms, infoSections])
        surface.registry.subscribe(() => {
            snapshot = take();
            for (const listener of listeners) listener();
        });

    return {
        registerHeader: headers.registry.register,
        registerCoordinateRow: coordinateRows.registry.register,
        registerEditForm: editForms.registry.register,
        registerInfoSection: infoSections.registry.register,
        resolveHeader(type, all = snapshot) {
            const drawer = drawerOf?.(type);
            const [chosen] = sortBy(
                all.headers.filter((entry) => entry.contribution.type === type),
                [(entry) => (entry.ownerId === drawer ? 0 : 1), ...ownerOrder(precedence)],
            );
            const { typeIcon, iconFrame } = chosen?.contribution ?? {};
            return { typeIcon, iconFrame };
        },
        resolveCoordinateRows: (type, all = snapshot) =>
            coordinateRows.resolve(type, all.coordinateRows),
        resolveEditForms: (type, all = snapshot) =>
            contributionsIn(editForms.resolve(type, all.editForms)),
        resolveInfoSections: (type, all = snapshot) => infoSections.resolve(type, all.infoSections),
        getSnapshot: () => snapshot,
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
}
