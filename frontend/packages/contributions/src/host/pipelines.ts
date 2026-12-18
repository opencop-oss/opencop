// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { PipelineContribution } from "../pipeline.ts";
import { containPipeline, type Containment, type ContributionOwner } from "../containment/index.ts";
import { scopedId, validatePipeline } from "../validation/index.ts";
import { createSurfaceRegistry, type SurfaceDescriptor } from "./surface.ts";

/** A registration, with its owner and its pipeline contained. */
export interface PipelineEntry extends ContributionOwner {
    readonly pipeline: PipelineContribution;
}

export interface PipelineRegistry {
    /**
     * Register how the store `pipeline.id` is drawn, owned by `owner`. Refuses a malformed
     * pipeline, and an id another registration holds.
     */
    register(owner: ContributionOwner, pipeline: PipelineContribution): () => void;
    /** Hear a pipeline before it leaves, to end what depends on it. Returns the unsubscribe. */
    onBeforeRemove(listener: (entry: PipelineEntry) => void): () => void;
    /** Every registration, with its owner. A fresh array on each change. */
    readonly getEntries: () => readonly PipelineEntry[];
    readonly subscribe: (listener: () => void) => () => void;
}

/** The pipeline kind: shared rules, one pipeline per owner-scoped store id, contained. */
export function pipelineSurface({
    containment,
}: {
    readonly containment: Containment;
}): SurfaceDescriptor<PipelineContribution, PipelineContribution, "pipeline"> {
    return {
        kind: "pipeline",
        entryKey: "pipeline",
        collision: "refuse",
        validate: validatePipeline,
        scope: (owner, pipeline) => ({ ...pipeline, id: scopedId(owner.ownerId, pipeline.id) }),
        identity: (pipeline) => pipeline.id,
        contain: (owner, pipeline) => containPipeline(containment, owner, pipeline),
        origin: (pipeline) => `pipeline/${pipeline.id}`,
    };
}

/**
 * The registry of contributed pipelines: how the objects of each subject-owned store are
 * drawn in the scene. One pipeline per store id; an id another owner holds is refused.
 * Each pipeline is checked against the shared rules and contained once, at registration.
 * One instance per host.
 */
export function createPipelineRegistry({
    containment,
}: {
    readonly containment: Containment;
}): PipelineRegistry {
    const surface = createSurfaceRegistry(pipelineSurface({ containment }), { containment });
    return {
        register: surface.register,
        onBeforeRemove: surface.onBeforeRemove,
        getEntries: surface.getEntries,
        subscribe: surface.subscribe,
    };
}
