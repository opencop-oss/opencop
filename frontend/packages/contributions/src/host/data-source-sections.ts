// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    DATA_SOURCE_SECTION_LAYOUT,
    type DataSourceSectionContribution,
} from "../data-source-section.ts";
import { contributionsIn, resolveLayout, type OwnerPrecedence } from "./layout.ts";
import {
    containDataSourceSection,
    type Containment,
    type ContributionOwner,
} from "../containment/index.ts";
import {
    scopedId,
    validateDataSourceSection,
    type ValidationEnvironment,
} from "../validation/index.ts";
import { createSurfaceRegistry, type SurfaceDescriptor } from "./surface.ts";

export interface DataSourceSectionRegistryOptions {
    /** The containment every section's icon and component render under. */
    readonly containment: Containment;
    /** The host facts the section rules need: whether a label key resolves. */
    readonly environment: ValidationEnvironment;
    /** The order of owners at one landmark; omitted, owners by id. */
    readonly ownerPrecedence?: OwnerPrecedence;
}

/** A registration, with its owner and its contributed components contained. */
export interface DataSourceSectionEntry extends ContributionOwner {
    readonly section: DataSourceSectionContribution;
}

export interface DataSourceSectionRegistry {
    /** Contribute a section, owned by `owner`. Refuses a malformed section or a taken id. */
    register(owner: ContributionOwner, section: DataSourceSectionContribution): () => void;
    /** The sections for one integration's data sources, laid out by `DATA_SOURCE_SECTION_LAYOUT`. */
    forIntegration(
        integrationId: string,
        all?: readonly DataSourceSectionEntry[],
    ): readonly DataSourceSectionContribution[];
    /** Every registration, a fresh array on each change — a `useSyncExternalStore` snapshot. */
    readonly getEntries: () => readonly DataSourceSectionEntry[];
    readonly subscribe: (listener: () => void) => () => void;
}

/** The data-source-section kind: shared rules, owner-scoped ids, its components contained. */
export function dataSourceSectionSurface({
    containment,
    environment,
}: Omit<DataSourceSectionRegistryOptions, "ownerPrecedence">): SurfaceDescriptor<
    DataSourceSectionContribution,
    DataSourceSectionContribution,
    "section"
> {
    return {
        kind: "data-source-section",
        entryKey: "section",
        collision: "refuse",
        validate: (section) => validateDataSourceSection(section, environment),
        scope: (owner, section) => ({ ...section, id: scopedId(owner.ownerId, section.id) }),
        identity: (section) => section.id,
        contain: (owner, section) => containDataSourceSection(containment, owner, section),
        origin: (section) => `data-source-section/${section.integrationId}/${section.id}`,
    };
}

/**
 * The registry of contributed data source sections: the drawer sections an integration's
 * data sources show after the host's own. Ids are unique across every owner; several
 * owners may contribute sections for one integration. Each section is checked against the
 * shared rules and its components contained once, at registration. One instance per host.
 */
export function createDataSourceSectionRegistry({
    containment,
    environment,
    ownerPrecedence = () => [],
}: DataSourceSectionRegistryOptions): DataSourceSectionRegistry {
    const surface = createSurfaceRegistry(dataSourceSectionSurface({ containment, environment }), {
        containment,
    });
    return {
        register: surface.register,
        forIntegration: (integrationId, all = surface.getEntries()) =>
            contributionsIn(
                resolveLayout(
                    DATA_SOURCE_SECTION_LAYOUT,
                    all
                        .filter((entry) => entry.section.integrationId === integrationId)
                        .map(({ ownerId, section }) => ({
                            id: section.id,
                            ownerId,
                            placement: section.placement,
                            value: section,
                        })),
                    ownerPrecedence,
                ),
            ),
        getEntries: surface.getEntries,
        subscribe: surface.subscribe,
    };
}
