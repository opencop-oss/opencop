// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useMemo, useSyncExternalStore } from "react";
import type { FilterFields } from "@opencop/ui";
import {
    hostFilterFields,
    type FilterFieldEntry,
    type HostFilterFieldSources,
} from "@opencop/contributions/host";
import { useAppHost } from "./HostContext";

/** Every filter-field registration on the host, with its owner; re-renders on a change. */
function useFilterFieldEntries(): readonly FilterFieldEntry[] {
    const { filterFields } = useAppHost().registries;
    return useSyncExternalStore(filterFields.subscribe, filterFields.getEntries);
}

/**
 * What filter rules can be about: the host's own fields, every registered field laid out by
 * the host's owner precedence, and the operator's custom attributes. Re-renders when a field
 * is added or removed, or an attribute changes.
 */
export function useHostFilterFields({
    attributeNames,
    addAttribute,
    removeAttribute,
}: Omit<HostFilterFieldSources, "registered" | "precedence">): FilterFields {
    const registered = useFilterFieldEntries();
    const { ownerPrecedence } = useAppHost().registries;
    return useMemo(
        () =>
            hostFilterFields({
                registered,
                precedence: ownerPrecedence,
                attributeNames,
                addAttribute,
                removeAttribute,
            }),
        [registered, ownerPrecedence, attributeNames, addAttribute, removeAttribute],
    );
}
