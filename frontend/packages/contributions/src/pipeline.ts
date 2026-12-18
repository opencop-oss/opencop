// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { DraftObject } from "@opencop/elements";
import type { SceneWriter } from "@opencop/scene";
import type { MapperState } from "./element-mapper.ts";

/**
 * The render state a contributed pipeline may depend on: what a mapper may read, and
 * whether the map shows historical playback rather than live data. Nothing else of the
 * host's state reaches a pipeline.
 */
export interface PipelineState extends MapperState {
    /**
     * @provisional Whether History is shown, so a pipeline with nothing to replay can draw
     * nothing. A pipeline that does not read it draws in History too. Expected to give way
     * to host decoration of contributed primitives.
     */
    readonly historical: boolean;
}

/** Picks what a pipeline depends on out of {@link PipelineState}. */
export interface PipelineSelector<S> {
    select(state: PipelineState): S;
    /** Whether two selections are the same; reference equality when omitted. */
    equalityFn?(next: S, prev: S): boolean;
    /** Milliseconds to wait for the selection to settle before calling the listener. */
    debounce?: number;
}

/** The host's render state, narrowed to {@link PipelineState}. */
export interface PipelineSink {
    get(): PipelineState;
    /** Hear when what `selector` picks changes; returns the unsubscribe. */
    subscribe<S>(selector: PipelineSelector<S>, listener: (next: S, prev: S) => void): () => void;
}

/**
 * The draft of the running session whose tool produces into a pipeline's store:
 * the shape being drawn, so the pipeline can draw it as it will look once saved.
 */
export interface PipelineDraft {
    /**
     * The draft once its first point is placed, while the running session's tool
     * declares `produces.store` equal to the pipeline's id; null otherwise. The draft's
     * geometry changes in place, so read it again on every notification.
     */
    get(): DraftObject | null;
    /** Called whenever the draft may have changed, including its end; returns the unsubscribe. */
    subscribe(listener: () => void): () => void;
}

/** What the host hands a pipeline's factory. */
export interface PipelineEnvironment {
    /**
     * The pipeline's id as the host stores it, owner-scoped (`<ownerId>:<id>`): the `type`
     * every object ref of its store carries, and the id a pick on one of them is routed by.
     */
    readonly id: string;
    /**
     * The one scene, limited to this pipeline's own primitives: a primitive whose id does
     * not decode (with `codec` from `@opencop/scene`) to an object of the pipeline's
     * store is dropped, and the first one is reported against the owner. A `RenderPipeline`
     * qualifies its ids that way already. A text
     * primitive written through it is drawn at every zoom and despite the operator's text
     * settings: the host sets its `filter`, overwriting any the pipeline gives. Whether to
     * draw a label at all is the pipeline's choice.
     */
    readonly scene: SceneWriter;
    readonly sink: PipelineSink;
    readonly draft: PipelineDraft;
}

/** A pipeline the host drives: a `RenderPipeline` is one. */
export interface ContributedPipeline {
    /** Start drawing: subscribe to the store and draw what it holds. */
    initialize(): void;
    /** Stop: detach from every source. Erasing what it drew is the host's. */
    dispose(): void;
}

/**
 * Draws the objects of one store in the scene: typically a store the subject owns and
 * a `RenderPipeline` over it. Element types are not drawn this way; they have
 * `ElementMapper`.
 *
 * The host creates and initializes the pipeline when the map's scene exists and the
 * registration is present, and disposes it when either goes. When the registration
 * goes while the scene stays, the host also erases what the pipeline drew, and nothing
 * it writes after is drawn. Live or historical is the pipeline's own concern, read from
 * {@link PipelineSink}.
 */
export interface PipelineContribution {
    /**
     * The store's short id (`watchboxes`); the host stores it owner-scoped
     * (`<ownerId>:watchboxes`) and hands that full id to `create` as
     * {@link PipelineEnvironment.id}, the `type` every object ref of the store must carry. A
     * pick on one of them reaches the pick response registered under the same short id,
     * which only a native subject can register today. One pipeline per id; `elements` and
     * `session` are the host's, and an id may not contain `:`. A stored id never changes
     * once shipped.
     */
    readonly id: string;
    /**
     * Build the pipeline over `environment`. The host contains this, `initialize` and
     * `dispose`, and the sink callbacks a pipeline subscribes: a throw is logged against
     * the owner and costs the pipeline's drawing, never the map.
     */
    create(environment: PipelineEnvironment): ContributedPipeline;
}
