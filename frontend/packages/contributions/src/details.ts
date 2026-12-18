// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ListLayout, PlacementHint } from "./placement.ts";
import type { ComponentType } from "react";
import type { Element } from "@opencop/elements";

/*
 * Every details-panel contribution names the one element type it is for
 * (`Element.type`, e.g. `"circle"`). Two types that share a component register
 * it twice.
 */

/** What a header type icon receives. */
export interface DetailsTypeIconProps {
    readonly color: string;
    /** Set when the icon stands in for an image that failed to load. */
    readonly ariaLabel?: string;
}

/**
 * How the details panel's header presents one element type. Any owner may present any
 * type, and every registration is kept: the panel uses the one of the owner whose element
 * mapper draws the type, else the first by owner precedence, and each field it leaves out falls
 * back to the host's default (a circle for a point geometry, a rectangle otherwise; an
 * `"active"` frame). An owner presents a type once; its second registration is refused.
 */
export interface DetailsHeaderContribution {
    /**
     * The element type, named by the one reference rule: short for the owner's own type,
     * `<ownerId>:<name>` for another owner's, a legacy name as it is.
     */
    readonly type: string;
    /** The glyph shown when the element has no thumbnail. */
    readonly typeIcon?: ComponentType<DetailsTypeIconProps>;
    /** The icon box's frame: `"active"` (the accent border) or `"none"`. */
    readonly iconFrame?: "active" | "none";
}

/** A position the details panel shows as a row of its Coordinates section, with the row's label. */
export interface DetailsPosition {
    /** `[lng, lat]`. */
    readonly position: readonly [number, number];
    /** Translation key of the row's label. */
    readonly labelKey: string;
}

/**
 * The Coordinates section's rows as a list: the host's own "Position" row, `position`, is
 * its landmark. Contributions go after it unless they say otherwise.
 */
export const COORDINATE_ROW_LAYOUT = {
    layout: [{ item: "position" }],
    defaultHint: { anchor: "position", side: "after" },
} as const satisfies ListLayout;

/**
 * A row of the details panel's Coordinates section, for one element type: an arrow's middle,
 * a circle's centre. Additive: any owner may add rows for any type, and the section lists
 * every row that applies by {@link COORDINATE_ROW_LAYOUT}. The host's own row, a point
 * geometry's position, shows only when no contributed row applies.
 */
export interface DetailsCoordinateRowContribution {
    /**
     * Short, unique among the owner's rows for the type; the host stores it as
     * `<ownerId>:<id>`. Other owners name it by its stored id, so it never changes once shipped.
     */
    readonly id: string;
    /**
     * The element type, named by the one reference rule: short for the owner's own type,
     * `<ownerId>:<name>` for another owner's, a legacy name as it is.
     */
    readonly type: string;
    /** Where the row goes among the type's rows; after `position` when omitted. */
    readonly placement?: PlacementHint;
    /** The element's row, or `null` when it does not apply. Called on every render: keep it cheap. */
    row(element: Element): DetailsPosition | null;
}

/** What an edit form receives. */
export interface DetailsEditFormProps {
    /** The live element being edited; changes to it show on the map at once. */
    readonly element: Element;
    /** Whether the operator may change the geometry; inputs are read-only when not. */
    readonly canEditGeometry: boolean;
    /** Whether the operator may change the properties. */
    readonly canEditProperties: boolean;
}

/**
 * The edit form's geometry inputs as a list: the host's own position input, `geometry`, is
 * its landmark. Contributions go after it unless they say otherwise.
 */
export const EDIT_FORM_LAYOUT = {
    layout: [{ item: "geometry" }],
    defaultHint: { anchor: "geometry", side: "after" },
} as const satisfies ListLayout;

/**
 * Inputs the details panel's edit form shows for one element type, at the
 * geometry position. Many may apply; they are listed by {@link EDIT_FORM_LAYOUT}. When
 * none applies to a point geometry, the host shows its position input.
 *
 * A form writes the live element, as the host's inputs do. Cancel restores the
 * geometry the host knows how to restore; there is no validation or dirty state
 * a form joins.
 */
export interface DetailsEditFormContribution {
    /**
     * Short, unique among the owner's edit forms for the type; the host stores it as
     * `<ownerId>:<id>`. Other owners name it by its stored id, so it never changes once shipped.
     */
    readonly id: string;
    /**
     * The element type, named by the one reference rule: short for the owner's own type,
     * `<ownerId>:<name>` for another owner's, a legacy name as it is.
     */
    readonly type: string;
    /** Where the form goes among the type's forms; after `geometry` when omitted. */
    readonly placement?: PlacementHint;
    readonly Component: ComponentType<DetailsEditFormProps>;
}

/** What an information section receives. */
export interface DetailsInfoSectionProps {
    /**
     * The live element. It changes in place as updates arrive; subscribe to its
     * geometry (`useGeometrySubscription` in `@opencop/ingest`) to show changes
     * between the panel's own refreshes.
     */
    readonly element: Element;
}

/**
 * The Information tab's sections as a list: the tab's own sections, in order, are its
 * landmarks. Contributions go after `attributes` unless they say otherwise.
 */
export const INFO_SECTION_LAYOUT = {
    layout: [
        { item: "live-stream" },
        { item: "identity" },
        { item: "coordinates" },
        { item: "timestamps" },
        { item: "motion" },
        { item: "contacts" },
        { item: "attributes" },
    ],
    defaultHint: { anchor: "attributes", side: "after" },
} as const satisfies ListLayout;

/**
 * A section in the details panel's Information tab, for one element type.
 * Many may apply; the tab lists them among its own by {@link INFO_SECTION_LAYOUT}. The
 * component draws its own heading, and may render nothing.
 *
 * In historical mode the Information tab is the only tab shown.
 */
export interface DetailsInfoSectionContribution {
    /**
     * Short, unique among the owner's information sections for the type; the host stores it
     * as `<ownerId>:<id>`. Other owners name it by its stored id, so it never changes once shipped.
     */
    readonly id: string;
    /**
     * The element type, named by the one reference rule: short for the owner's own type,
     * `<ownerId>:<name>` for another owner's, a legacy name as it is.
     */
    readonly type: string;
    /** Where the section goes among the tab's; after `attributes` when omitted. */
    readonly placement?: PlacementHint;
    readonly Component: ComponentType<DetailsInfoSectionProps>;
}
