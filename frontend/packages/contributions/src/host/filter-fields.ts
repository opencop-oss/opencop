// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ContributedFilterField } from "../filter-field.ts";
import {
    containFilterField,
    type Containment,
    type ContributionOwner,
} from "../containment/index.ts";
import { scopedId, validateFilterField, type ValidationEnvironment } from "../validation/index.ts";
import { createSurfaceRegistry, type SurfaceDescriptor } from "./surface.ts";

export interface FilterFieldRegistryOptions {
    /** The containment every field's contributed code runs under. */
    readonly containment: Containment;
    /** The host facts the field rules need: whether a label key resolves. */
    readonly environment: ValidationEnvironment;
}

/** A registration, with its owner and its contributed code contained. */
export interface FilterFieldEntry extends ContributionOwner {
    readonly field: ContributedFilterField;
}

export interface FilterFieldRegistry {
    /** Contribute a field, owned by `owner`. Refuses a malformed field or a taken id. */
    register(owner: ContributionOwner, field: ContributedFilterField): () => void;
    /** Every registration, a fresh array on each change — a `useSyncExternalStore` snapshot. */
    readonly getEntries: () => readonly FilterFieldEntry[];
    readonly subscribe: (listener: () => void) => () => void;
}

/** The filter-field kind: shared rules, owner-scoped ids, every code member contained. */
export function filterFieldSurface({
    containment,
    environment,
}: FilterFieldRegistryOptions): SurfaceDescriptor<
    ContributedFilterField,
    ContributedFilterField,
    "field"
> {
    return {
        kind: "filter-field",
        entryKey: "field",
        collision: "refuse",
        validate: (field) => validateFilterField(field, environment),
        scope: (owner, field) => ({ ...field, id: scopedId(owner.ownerId, field.id) }),
        identity: (field) => field.id,
        contain: (owner, field) => containFilterField(containment, owner, field),
        origin: (field) => `filter-field/${field.id}`,
    };
}

/**
 * The registry of contributed filter fields: what filter rules can be about, beyond
 * the host's own fields. Each field is checked against the shared rules and its
 * contributed code contained once, at registration, so a filter builder holds only safe
 * callables. One instance per host.
 */
export function createFilterFieldRegistry({
    containment,
    environment,
}: FilterFieldRegistryOptions): FilterFieldRegistry {
    const surface = createSurfaceRegistry(filterFieldSurface({ containment, environment }), {
        containment,
    });
    return {
        register: surface.register,
        getEntries: surface.getEntries,
        subscribe: surface.subscribe,
    };
}
