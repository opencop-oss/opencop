// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { DraftObject } from "@opencop/elements";
import {
    heldSource,
    RenderPipeline,
    type HeldSource,
    type Primitive,
    type SceneWriter,
} from "@opencop/scene";
import type { PipelineContribution, PipelineSelector, PipelineSink } from "./pipeline.ts";

/** What a draft pipeline draws: the running session's draft, under one key. */
interface HeldDraft {
    readonly key: "draft";
    readonly draft: DraftObject;
}

class DraftRenderPipeline<S> extends RenderPipeline<HeldSource<HeldDraft>> {
    private readonly sink: PipelineSink;
    private readonly selector: PipelineSelector<S> | undefined;
    private readonly draw: (draft: DraftObject, selected: S) => Primitive[];

    constructor(
        scene: SceneWriter,
        store: HeldSource<HeldDraft>,
        sink: PipelineSink,
        selector: PipelineSelector<S> | undefined,
        draw: (draft: DraftObject, selected: S) => Primitive[],
    ) {
        super({ scene, store });
        this.sink = sink;
        this.selector = selector;
        this.draw = draw;
    }

    protected map({ draft }: HeldDraft): Primitive[] {
        return this.draw(draft, this.selector?.select(this.sink.get()) as S);
    }

    /** Redraw what is held, for a change of what the selector picks. */
    redraw(): void {
        for (const held of this.store.getAll()) this.update(held);
    }
}

/**
 * A pipeline that draws only the running session's draft, for a tool whose product is never
 * saved (a measurement, a lasso trace): the tool declares `produces.store` equal to `id`, and
 * `map` draws the draft while a session of that tool holds it — while drawing, and in the
 * finished, unsaved edit that follows. The drawing goes when the session ends.
 *
 * `map` runs again on every draft change, and, like an element mapper's, with what `selector`
 * picks out of the render state, again when that changes; without a selector it gets
 * `undefined` and depends on the draft alone. `id` is written short, like every pipeline id;
 * the host stores it owner-scoped. A throw from `map` costs the pipeline's drawing only: the
 * host contains a pipeline's `initialize` and every draft and sink listener it subscribes.
 */
export function draftPipeline<S = undefined>({
    id,
    selector,
    map,
}: {
    readonly id: string;
    readonly selector?: PipelineSelector<S>;
    map(draft: DraftObject, selected: S): Primitive[];
}): PipelineContribution {
    return {
        id,
        create: ({ id: storedId, scene, sink, draft }) => {
            const source = heldSource<HeldDraft>(storedId);
            const pipeline = new DraftRenderPipeline(scene, source, sink, selector, map);
            const sync = () => {
                const next = draft.get();
                source.set(next ? { key: "draft", draft: next } : null);
            };
            let stop: (() => void)[] = [];
            return {
                initialize() {
                    pipeline.initialize();
                    stop.push(() => pipeline.dispose());
                    sync();
                    stop.push(draft.subscribe(sync));
                    if (selector) stop.push(sink.subscribe(selector, () => pipeline.redraw()));
                },
                dispose() {
                    for (const step of stop.reverse()) step();
                    stop = [];
                },
            };
        },
    };
}
