// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { PickResponse, PickResponseContribution } from "../pick-response.ts";
import {
    containPickResponse,
    type Containment,
    type ContributionOwner,
} from "../containment/index.ts";
import { scopedId, validatePickResponse } from "../validation/index.ts";
import { createSurfaceRegistry, type SurfaceDescriptor, type SurfaceEntry } from "./surface.ts";

/** A registration: its owner, and the response under the stored id it answers for, contained. */
export type PickResponseEntry = SurfaceEntry<"pickResponse", PickResponseContribution>;

export interface PickResponseRegistry {
    /**
     * Register `owner`'s response for its own store `contribution.id`; returns the disposer that
     * withdraws it. Refuses a malformed response, a store only the host draws, and an id
     * another registration holds: two responses for one store is a composition mistake.
     */
    register(owner: ContributionOwner, contribution: PickResponseContribution): () => void;
    /** The response registered for the stored id `id`, if any. */
    get(id: string): PickResponse | undefined;
    /** Every registration, by stored id, as it is now. */
    entries(): readonly (readonly [string, PickResponse])[];
    /** Called on every registration and removal; returns the unsubscribe. */
    subscribe(listener: () => void): () => void;
}

/** The pick-response kind: shared rules, owner-scoped ids, `onClick` and `onHover` contained. */
export function pickResponseSurface({
    containment,
}: {
    readonly containment: Containment;
}): SurfaceDescriptor<PickResponseContribution, PickResponseContribution, "pickResponse"> {
    return {
        kind: "pick-response",
        entryKey: "pickResponse",
        collision: "refuse",
        validate: validatePickResponse,
        scope: (owner, contribution) => ({
            ...contribution,
            id: scopedId(owner.ownerId, contribution.id),
        }),
        identity: (contribution) => contribution.id,
        contain: (owner, contribution) => ({
            ...contribution,
            response: containPickResponse(
                containment,
                owner,
                contribution.id,
                contribution.response,
            ),
        }),
        origin: (contribution) => `pick-response/${contribution.id}`,
    };
}

/**
 * The registry of pick responses, by the stored id a scene primitive's store answers with. The
 * interaction runtime dispatches a click and a hover to it. One instance per host.
 */
export function createPickResponseRegistry({
    containment,
}: {
    readonly containment: Containment;
}): PickResponseRegistry {
    const surface = createSurfaceRegistry(pickResponseSurface({ containment }), { containment });
    return {
        register: surface.register,
        get: (id) => surface.holderOf(id)?.pickResponse.response,
        entries: () =>
            surface
                .getEntries()
                .map(({ pickResponse }) => [pickResponse.id, pickResponse.response] as const),
        subscribe: surface.subscribe,
    };
}
