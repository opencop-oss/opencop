// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { FilterField, FilterFields } from "@opencop/ui";
import { FILTER_FIELD_LAYOUT } from "../filter-field.ts";
import type { FilterFieldEntry } from "./filter-fields.ts";
import { resolveLayout, type OwnerPrecedence } from "./layout.ts";
import {
    attributeFieldId,
    attributeNameOf,
    attributeNameOfId,
    attributePath,
    isAttributeName,
    HOST_FILTER_FIELDS,
} from "../validation/index.ts";

/** Every object's kind. */
export const KIND_FIELD: FilterField = {
    ...HOST_FILTER_FIELDS.kind,
    labelKey: "contributions:element.kind",
};

/** Every object's display name. A new filter row starts on it. */
export const DISPLAY_NAME_FIELD: FilterField = {
    ...HOST_FILTER_FIELDS.displayName,
    labelKey: "contributions:element.displayName",
};

/** A custom attribute as a field, labelled by its name. */
export function attributeField(name: string): FilterField {
    return {
        id: attributeFieldId(name),
        labelText: name,
        path: attributePath(name),
        removable: true,
    };
}

/** The host's own fields, by their landmark in `FILTER_FIELD_LAYOUT`. */
const HOST_FIELDS: Readonly<Record<string, FilterField>> = {
    [KIND_FIELD.id]: KIND_FIELD,
    [DISPLAY_NAME_FIELD.id]: DISPLAY_NAME_FIELD,
};

/** What a host's filter fields are composed from: what owners registered, and the operator's attributes. */
export interface HostFilterFieldSources {
    /** What owners registered, with their owners. */
    readonly registered: readonly FilterFieldEntry[];
    /** The order of owners whose fields share a landmark. */
    readonly precedence: OwnerPrecedence;
    /** The operator's custom attribute names, in the order they were added. */
    readonly attributeNames: readonly string[];
    readonly addAttribute: (name: string) => void;
    readonly removeAttribute: (name: string) => void;
}

/**
 * What filter rules can be about, as every host offers it: the host's own fields and the
 * fields owners contributed, laid out by `FILTER_FIELD_LAYOUT`, then the operator's custom
 * attributes in the order they were added, with a new row starting on the display name.
 */
export function hostFilterFields({
    registered,
    precedence,
    attributeNames,
    addAttribute,
    removeAttribute,
}: HostFilterFieldSources): FilterFields {
    const laidOut = resolveLayout(
        FILTER_FIELD_LAYOUT,
        registered.map(({ ownerId, field }) => ({
            id: field.id,
            ownerId,
            placement: field.placement,
            value: field as FilterField,
        })),
        precedence,
    );
    return {
        fields: [
            ...laidOut.flatMap((entry) =>
                "host" in entry ? [HOST_FIELDS[entry.host]!] : "item" in entry ? [entry.item] : [],
            ),
            ...attributeNames.map((name) => attributeField(name)),
        ],
        defaultFieldId: DISPLAY_NAME_FIELD.id,
        // A saved filter can name an attribute this host never saw: custom attributes
        // live with the operator, not on the filter.
        fieldFor: (predicate) => {
            const name = attributeNameOf(predicate.path);
            return name === undefined ? undefined : attributeField(name);
        },
        createField: (name) => {
            addAttribute(name);
            return attributeFieldId(name);
        },
        removeField: (id) => {
            const name = attributeNameOfId(id);
            if (name !== undefined) removeAttribute(name);
        },
        isValidFieldName: isAttributeName,
    };
}
