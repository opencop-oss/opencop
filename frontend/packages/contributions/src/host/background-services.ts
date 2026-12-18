// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { BackgroundServiceContribution } from "../background-service.ts";
import {
    containBackgroundService,
    type Containment,
    type ContributionOwner,
} from "../containment/index.ts";
import { scopedId, validateBackgroundService } from "../validation/index.ts";
import { createSurfaceRegistry, type SurfaceDescriptor } from "./surface.ts";

/** A registration, with its owner and its `Component` contained. */
export interface BackgroundServiceEntry extends ContributionOwner {
    readonly service: BackgroundServiceContribution;
}

export interface BackgroundServiceRegistry {
    /** Register a service, owned by `owner`. Refuses a malformed service or a taken id. */
    register(owner: ContributionOwner, service: BackgroundServiceContribution): () => void;
    /** Every registration, with its owner. A fresh array on each change. */
    readonly getEntries: () => readonly BackgroundServiceEntry[];
    readonly subscribe: (listener: () => void) => () => void;
}

/** The background-service kind: shared rules, owner-scoped ids, its component contained. */
export function backgroundServiceSurface({
    containment,
}: {
    readonly containment: Containment;
}): SurfaceDescriptor<BackgroundServiceContribution, BackgroundServiceContribution, "service"> {
    return {
        kind: "background-service",
        entryKey: "service",
        collision: "refuse",
        validate: validateBackgroundService,
        scope: (owner, service) => ({ ...service, id: scopedId(owner.ownerId, service.id) }),
        identity: (service) => service.id,
        contain: (owner, service) => containBackgroundService(containment, owner, service),
        origin: (service) => `background-service/${service.id}`,
    };
}

/**
 * The registry of background services: components the host keeps mounted while the
 * map is shown and they are registered. Each `Component` is contained once, at
 * registration. One instance per host.
 */
export function createBackgroundServiceRegistry({
    containment,
}: {
    readonly containment: Containment;
}): BackgroundServiceRegistry {
    const surface = createSurfaceRegistry(backgroundServiceSurface({ containment }), {
        containment,
    });
    return {
        register: surface.register,
        getEntries: surface.getEntries,
        subscribe: surface.subscribe,
    };
}
