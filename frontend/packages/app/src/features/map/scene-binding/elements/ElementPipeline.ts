// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import Logger from "js-logger";
import type { Element } from "@opencop/elements";
import { inBatches } from "@opencop/utils";
import type { ElementMapper } from "@opencop/contributions";
import { RenderPipeline, type Primitive, type RenderPipelineProps } from "@opencop/scene";
import type { ElementStore } from "@opencop/ingest";
import type { RenderSink } from "../RenderSink";
import { decorator, emphasisSelector, settingsSelector } from "./element-pipeline.util";
import { mapRawGeometry } from "./raw-geometry.util";

const logger = Logger.get("element-pipeline");

/** How many elements of one type a re-map draws before the browser gets a turn. */
export const REMAP_BATCH_SIZE = 1000;

export class ElementPipeline extends RenderPipeline<ElementStore> {
    /** The render state a mapper's selector and the decoration read. */
    protected readonly sink: RenderSink;
    /** The mapper drawing each type: a `Map`, so a type named like an object key resolves nothing. */
    private readonly mappers = new Map<string, ElementMapper>();
    private readonly selectorSubs = new Map<string, () => void>();
    private queued = new Set<string>(); // Queued types for invalidations.
    /**
     * The latest re-map of each type, by token: an older batched one stops when a newer starts,
     * and every one stops on dispose, which clears the map.
     */
    private readonly remaps = new Map<string, object>();
    private initialized = false;
    private cleanup?: () => void;

    constructor({ sink, ...props }: RenderPipelineProps<ElementStore> & { sink: RenderSink }) {
        super(props);
        this.sink = sink;
    }

    public override initialize(): void {
        this.initialized = true;
        for (const mapper of this.mappers.values()) this.subscribeSelector(mapper);
        // TODO: decoration is hardcoded here until filtering, text, and emphasis find a better home.
        const s0 = this.sink.subscribe(settingsSelector, () =>
            this.redecorate(this.store.getAll()),
        );
        const s1 = this.sink.subscribe(emphasisSelector, (next, prev) => {
            const keys = new Set([...next, ...prev]);
            this.redecorate([...keys].flatMap((key) => (key && this.store.get(key)) || []));
        });

        super.initialize();
        this.cleanup = () => (s0(), s1());
    }

    public override dispose(): void {
        super.dispose();
        this.initialized = false;
        this.remaps.clear();
        this.cleanup?.();
        for (const unsub of this.selectorSubs.values()) unsub();
        this.selectorSubs.clear();
    }

    /**
     * Draws elements of the mapper's type with it. Elements already in the store
     * are drawn right away.
     * @returns The removal, which erases what the mapper drew.
     */
    public registerMapper<E extends Element, S>(mapper: ElementMapper<E, S>): () => void {
        const { type } = mapper;
        this.mappers.set(type, mapper as ElementMapper);
        if (this.initialized) {
            this.subscribeSelector(mapper as ElementMapper);
            this.invalidate(type);
        }

        return () => {
            if (this.mappers.get(type) !== (mapper as ElementMapper)) return;
            this.mappers.delete(type);
            this.selectorSubs.get(type)?.();
            this.selectorSubs.delete(type);
            if (this.initialized) this.invalidate(type);
        };
    }

    /**
     * Draws an element with its type's mapper, or, when no mapper draws its type, as its plain
     * geometry ({@link mapRawGeometry}), so it stays on the map.
     */
    protected map(object: Element): Primitive[] | undefined {
        const mapper = this.mappers.get(object.type);
        const state = this.sink.get();
        const mapped = mapper
            ? mapper.map(object, mapper.selector?.select(state))
            : mapRawGeometry(object);
        if (!mapped) return;

        const decorate = decorator(object, state, this.isDraft(object), this.isContent(object));
        for (const primitive of mapped) Object.assign(primitive, decorate(primitive));

        return mapped;
    }

    private subscribeSelector(mapper: ElementMapper): void {
        if (!mapper.selector) return;
        const type = mapper.type;
        this.selectorSubs.set(
            type,
            this.sink.subscribe(mapper.selector, () => this.invalidate(type)),
        );
    }

    private isDraft(element: Element): boolean {
        return this.store.getDraft()?.key === element.key;
    }

    /** Whether the type's text is the object rather than a label about it. */
    private isContent(element: Element): boolean {
        return this.mappers.get(element.type)?.textIsContent === true;
    }

    /** Rewrites the decoration of the given elements' primitives. */
    private redecorate(elements: Iterable<Element>): void {
        const state = this.sink.get();
        for (const element of elements) {
            const primitives = this.primitives.get(element.key);
            if (!primitives) continue;
            const decorate = decorator(
                element,
                state,
                this.isDraft(element),
                this.isContent(element),
            );
            for (const primitive of primitives)
                this.scene.update({ id: primitive.id, ...decorate(primitive) });
        }
    }

    private invalidate(type: string) {
        if (this.queued.size === 0) queueMicrotask(() => this.flush());
        this.queued.add(type);
    }

    /**
     * Re-maps every queued type, {@link REMAP_BATCH_SIZE} elements at a time with a macrotask
     * between batches, so a type with tens of thousands of symbols (their plugin turning on or
     * off) keeps the map responsive. A batch draws an element only while it is still the store's
     * current one for its key, and never the element under edit: the draft is drawn under that
     * key, once, with the first batch.
     */
    private flush() {
        if (!this.initialized) return this.queued.clear();

        const types = [...this.queued];
        this.queued.clear();
        for (const type of types) {
            const run = {};
            this.remaps.set(type, run);
            const elements = [...this.store.getByType(type)];
            void inBatches(elements, {
                size: REMAP_BATCH_SIZE,
                isCurrent: () => this.initialized && this.remaps.get(type) === run,
                each: (batch) => {
                    for (const element of batch)
                        if (this.store.get(element.key) === element && !this.isDraft(element))
                            this.update(element);
                },
            }).catch((error) => logger.error(`re-mapping "${type}" stopped:`, error));
            // TODO: the draft is re-mapped by hand until drafts get their own re-mapping path.
            const draft = this.store.getDraft();
            if (draft?.type === type) this.update(draft);
        }
    }
}
