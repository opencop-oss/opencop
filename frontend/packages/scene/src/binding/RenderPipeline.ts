// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { PartialPrimitive, Primitive } from "../primitive";
import { codec, type ObjectRef } from "./ref-codec";

/** A change a {@link RenderSource} announces. */
export type RenderSourceEvent = "add" | "update" | "remove";

/**
 * What a {@link RenderPipeline} reads from the objects it draws: all of them, each one's
 * ref, and their changes. Each store a pipeline draws is its owner's own type; the compiler
 * checks it here, where the pipeline extends `RenderPipeline<…>`.
 */
export interface RenderSource<T = unknown> {
    getAll(): Iterable<T>;
    ref(object: T): ObjectRef;
    on(event: RenderSourceEvent, listener: (objects: T[]) => void): void;
    off(event: RenderSourceEvent, listener: (objects: T[]) => void): void;
}

export type ObjectOf<S extends RenderSource> = S extends RenderSource<infer T> ? T : never;

/**
 * The part of a `Scene` a pipeline writes through. A `Scene` is one; a host may
 * hand a pipeline a narrower one, limited to its own primitives.
 */
export interface SceneWriter {
    add(primitive: Primitive): void;
    add(primitives: Iterable<Primitive>): void;
    update(partial: PartialPrimitive): void;
    update(partials: Iterable<PartialPrimitive>): void;
    remove(id: string): void;
    remove(ids: Iterable<string>): void;
    get(id: string): Primitive | undefined;
}

export type RenderPipelineProps<S extends RenderSource> = {
    scene: SceneWriter;
    store: S;
};

/**
 * Keeps a store's objects drawn in the scene: each object is mapped to primitives
 * when it is added, re-mapped when it is updated, and its primitives are removed
 * with it. Every primitive id is qualified with its object's ref (see `codec`), so
 * a pick on a primitive names the store and the object.
 */
export abstract class RenderPipeline<S extends RenderSource = RenderSource> {
    protected readonly scene: SceneWriter;
    protected readonly store: S;
    protected readonly primitives = new Map<string, Primitive[]>();

    constructor({ scene, store }: RenderPipelineProps<S>) {
        this.scene = scene;
        this.store = store;
    }

    public initialize(): void {
        this.store.on("add", this.onAdd);
        this.store.on("update", this.onUpdate);
        this.store.on("remove", this.onRemove);
        for (const object of this.store.getAll()) this.add(object as ObjectOf<S>);
    }

    public dispose(): void {
        this.store.off("add", this.onAdd);
        this.store.off("update", this.onUpdate);
        this.store.off("remove", this.onRemove);
        this.primitives.clear();
    }

    protected abstract map(object: ObjectOf<S>): Primitive[] | undefined;

    protected add(object: ObjectOf<S>): void {
        const primitives = this.map(object);
        if (!primitives) return;

        const ref = this.store.ref(object);
        this.qualify(ref, primitives);

        this.scene.add(primitives);
        this.primitives.set(ref.key, primitives);
    }

    protected update(object: ObjectOf<S>): void {
        const ref = this.store.ref(object);
        const prev = this.primitives.get(ref.key) ?? [];
        const next = this.map(object) ?? [];
        this.qualify(ref, next);

        const ids = new Set(next.map((primitive) => primitive.id));
        for (const { id } of prev) if (!ids.has(id) && this.scene.get(id)) this.scene.remove(id);
        for (const primitive of next) {
            if (this.scene.get(primitive.id)) this.scene.update(primitive);
            else this.scene.add(primitive);
        }

        if (next.length > 0) this.primitives.set(ref.key, next);
        else this.primitives.delete(ref.key);
    }

    protected remove(object: ObjectOf<S>): void {
        const ref = this.store.ref(object);
        const primitives = this.primitives.get(ref.key);
        if (!primitives) return;
        this.scene.remove(primitives.map((p) => p.id));
        this.primitives.delete(ref.key);
    }

    protected qualify(ref: ObjectRef, primitives: Primitive[]): void {
        for (const prim of primitives) {
            const primRef = {
                object: ref,
                nanoid: prim.id,
            };
            const encoded = codec.encode(primRef);
            prim.id = encoded;
        }
    }

    private onAdd = (objects: unknown[]) =>
        objects.forEach((object) => this.add(object as ObjectOf<S>));
    private onUpdate = (objects: unknown[]) =>
        objects.forEach((object) => this.update(object as ObjectOf<S>));
    private onRemove = (objects: unknown[]) =>
        objects.forEach((object) => this.remove(object as ObjectOf<S>));
}
