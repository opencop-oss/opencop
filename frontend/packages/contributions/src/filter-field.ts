// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { FilterField } from "@opencop/ui";
import type { ListLayout, PlacementHint } from "./placement.ts";

/**
 * The fields filter rules can be about, as a list: the host's own fields, `kind` and
 * `displayName`, then the point `attributes`, after which the operator's custom attributes
 * follow. Contributions go before `attributes` unless they say otherwise.
 */
export const FILTER_FIELD_LAYOUT = {
    layout: [{ item: "kind" }, { item: "displayName" }, { point: "attributes" }],
    defaultHint: { anchor: "attributes", side: "before" },
} as const satisfies ListLayout;

/**
 * A field an owner contributes: its label is always a translation key, naming its namespace.
 * Its `id` is short; the host stores it as `<ownerId>:<id>`, the id a row of the field
 * names. A stored id is persisted (saved filters and layouts name it), so it never changes
 * once shipped.
 */
export type ContributedFilterField = Extract<FilterField, { readonly labelKey: string }> & {
    /** Where the field sits in the picker; before `attributes` when omitted. */
    readonly placement?: PlacementHint;
};
