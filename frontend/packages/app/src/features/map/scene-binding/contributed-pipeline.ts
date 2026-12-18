// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import Logger from "js-logger";
import { noop } from "lodash";
import type {
    PipelineContribution,
    PipelineDraft,
    PipelineSink,
    PipelineState,
} from "@opencop/contributions";
import {
    codec,
    TextPrimitive,
    type PartialPrimitive,
    type Primitive,
    type SceneWriter,
} from "@opencop/scene";
import type { ToolDescriptor } from "@opencop/tools";
import {
    getInteractionState,
    subscribeInteraction,
} from "~/features/map/interaction-runtime/session/selectors";
import { sessionDraft, type Session } from "~/features/map/interaction-runtime/session/session";
import type { RenderSink, RenderState } from "./RenderSink";
import { withPinnedLabel } from "./label.util";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";

const logger = Logger.get("contributed-pipeline");

const each = <T>(items: T | Iterable<T>): Iterable<T> =>
    typeof items === "object" && items !== null && Symbol.iterator in items
        ? (items as Iterable<T>)
        : [items as T];

/** The scene limited to the primitives of one store, and the clear the host runs after its `dispose`. */
export interface ScopedScene {
    readonly writer: SceneWriter;
    /**
     * Remove every primitive the writer added that is still in the scene, and close the
     * writer: anything written after is dropped, so a subscription the pipeline failed to
     * end, or an async write, draws nothing once the host has disposed it.
     */
    clear(): void;
}

/**
 * `scene`, limited to the primitives whose ids decode to an object of `storeId`. A
 * primitive of another store is dropped, never written: a pipeline cannot draw over, or
 * remove, what another owner draws. The first one dropped is handed to `onRefused`, so the
 * host reports it against the pipeline's owner (a pipeline whose store refs carry another id
 * than `PipelineEnvironment.id` draws nothing). Every label it writes is pinned. It
 * records what it adds, so the host removes it all after the pipeline's `dispose`, whatever
 * the pipeline itself cleaned up.
 */
export function scopedScene(
    scene: SceneWriter,
    storeId: string,
    onRefused: (error: Error) => void = noop,
): ScopedScene {
    const held = new Set<string>();
    let closed = false;
    let refused = false;
    const open = () => {
        if (closed) logger.warn(`pipeline "${storeId}" wrote to the scene after its dispose`);
        return !closed;
    };
    const owns = (id: string) => {
        if (codec.decode(id)?.object.type === storeId) return true;
        if (!refused) {
            refused = true;
            onRefused(
                new Error(`pipeline "${storeId}" may not write primitive "${id}" of another store`),
            );
        }
        return false;
    };
    const writer: SceneWriter = {
        add(primitives: Primitive | Iterable<Primitive>) {
            if (!open()) return;
            const own = [...each(primitives)].filter((primitive) => owns(primitive.id));
            for (const { id } of own) held.add(id);
            // The host owns the label channel: a contributor's labels are always pinned.
            scene.add(own.map((p) => (TextPrimitive.is(p) ? withPinnedLabel(p) : p)));
        },
        update(partials: PartialPrimitive | Iterable<PartialPrimitive>) {
            if (!open()) return;
            // Decided by what is drawn, not by the partial: a partial need not name its style,
            // and a primitive never changes batch.
            const isLabel = (id: string) => {
                const drawn = scene.get(id);
                return drawn !== undefined && TextPrimitive.is(drawn);
            };
            scene.update(
                [...each(partials)]
                    .filter((partial) => held.has(partial.id))
                    .map((partial) => (isLabel(partial.id) ? withPinnedLabel(partial) : partial)),
            );
        },
        remove(ids: string | Iterable<string>) {
            const own = [...each(ids)].filter((id) => held.delete(id));
            scene.remove(own);
        },
        get: (id) => (held.has(id) ? scene.get(id) : undefined),
    };
    return {
        writer,
        clear() {
            closed = true;
            scene.remove([...held].filter((id) => scene.get(id)));
            held.clear();
        },
    };
}

/** The draft of `session` when its tool produces into `storeId` and, drawing, it is placed. */
function draftFor(
    session: Session,
    storeId: string,
    resolveTool: (id: string) => ToolDescriptor | undefined,
) {
    if (session.kind === "idle" || session.descriptorId === null) return null;
    if (session.kind === "draw" && !session.draft?.placed) return null;
    if (resolveTool(session.descriptorId)?.produces?.store !== storeId) return null;
    return sessionDraft(session);
}

/** The running session's draft, as a pipeline over `storeId` reads it. */
export function sessionDraftFor(
    interaction: InteractionRuntime,
    storeId: string,
    resolveTool: (id: string) => ToolDescriptor | undefined,
): PipelineDraft {
    return {
        get: () => draftFor(getInteractionState(interaction).session, storeId, resolveTool),
        // The draft is mutated in place, so every revision counts as a change.
        subscribe: (listener) =>
            subscribeInteraction(interaction, (state, previous) => {
                if (state.session !== previous.session || state.rev !== previous.rev) listener();
            }),
    };
}

/** The render state narrowed to what a contributed pipeline may read. */
function toPipelineState({ units, icons, text, view, inclusion }: RenderState): PipelineState {
    return { units, icons, text: { size: text.size }, view, historical: inclusion.historical };
}

/** `sink`, narrowed: a contributed pipeline's selectors see only {@link PipelineState}. */
export function pipelineSink(sink: RenderSink): PipelineSink {
    return {
        get: () => toPipelineState(sink.get()),
        subscribe: (selector, listener) =>
            sink.subscribe(
                {
                    select: (state) => selector.select(toPipelineState(state)),
                    equalityFn: selector.equalityFn?.bind(selector),
                    debounce: selector.debounce,
                },
                listener,
            ),
    };
}

/**
 * Create and initialize a contributed (and contained) `pipeline` on `scene`. Returns the
 * stop: the pipeline's `dispose`, then the end of every sink and draft subscription it
 * left, then the erasure of whatever it drew. The host erases because it cannot tell a
 * removed registration from a scene going away, and erasing from a scene that is going
 * away costs little. `onRefused` hears the first primitive the pipeline may not write
 * ({@link scopedScene}).
 */
export function mountContributedPipeline(
    interaction: InteractionRuntime,
    scene: SceneWriter,
    sink: PipelineSink,
    pipeline: PipelineContribution,
    resolveTool: (id: string) => ToolDescriptor | undefined,
    onRefused?: (error: Error) => void,
): () => void {
    const scoped = scopedScene(scene, pipeline.id, onRefused);
    // Every subscription the pipeline takes, so the stop can end what its dispose did not.
    const subscriptions = new Set<() => void>();
    const tracked = (unsubscribe: () => void) => {
        subscriptions.add(unsubscribe);
        return () => {
            subscriptions.delete(unsubscribe);
            unsubscribe();
        };
    };
    const draft = sessionDraftFor(interaction, pipeline.id, resolveTool);
    const created = pipeline.create({
        id: pipeline.id,
        scene: scoped.writer,
        sink: {
            get: () => sink.get(),
            subscribe: (selector, listener) => tracked(sink.subscribe(selector, listener)),
        },
        draft: {
            get: () => draft.get(),
            subscribe: (listener) => tracked(draft.subscribe(listener)),
        },
    });
    created.initialize();
    return () => {
        created.dispose();
        for (const unsubscribe of [...subscriptions]) unsubscribe();
        subscriptions.clear();
        scoped.clear();
    };
}
