// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from "vitest";
import { Line, type Element } from "@opencop/elements";
import { _useIngestContext, type ElementStore } from "@opencop/ingest";
import { codec, path, type Primitive, type Scene } from "@opencop/scene";
import type { ElementMapper } from "@opencop/contributions";
import { act, render } from "~/test";
import { nativeOwner } from "~/features/contributions/contribution-guard";

import type { PipelineContribution } from "@opencop/contributions";

import { useHistoricalStore } from "~/features/historical/data-plane/historical.store";
import {
    ContributedPipelines,
    SceneBindingProvider,
    useInitializeElementPipeline,
} from "./SceneBindingContext";
import { registerElementMapper } from "~/test/registries";
import { testHost } from "~/test/host";

const { drawn, scene } = vi.hoisted(() => {
    const drawn = new Map<string, Primitive>();
    /** A scene that only records what it holds. */
    const scene = {
        get: (id: string) => drawn.get(id),
        add: (primitives: Primitive | Iterable<Primitive>) => {
            for (const primitive of Symbol.iterator in primitives ? primitives : [primitives])
                drawn.set(primitive.id, primitive);
        },
        update: (primitive: Primitive) => void drawn.set(primitive.id, primitive),
        remove: (ids: string | Iterable<string>) => {
            for (const id of typeof ids === "string" ? [ids] : ids) drawn.delete(id);
        },
    } as unknown as Scene;
    return { drawn, scene };
});

vi.mock("@opencop/scene", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@opencop/scene")>()),
    useScene: () => ({ scene }),
}));

/** A mapper drawing one path for each element of `type`. */
function stubMapper(type: string) {
    const map = vi.fn<(element: Element) => Primitive[]>(() => [
        path({
            id: "path",
            geometry: { positions: [0, 0, 0, 1, 1, 0] },
            style: { strokeColor: [0, 0, 0, 255], strokeWidth: 1 },
        }),
    ]);
    return { type, map } satisfies ElementMapper;
}

const line = (objectId: string) =>
    Line.create({ positions: [0, 0, 1, 1], meta: { objectId, source: "feed" } });

const cleanups: (() => void)[] = [];
const register = (mapper: ElementMapper) => {
    const remove = registerElementMapper(nativeOwner("opencop.test"), mapper);
    cleanups.push(remove);
    return remove;
};

/** The keys of the elements with something drawn. */
const keys = () => new Set([...drawn.keys()].map((id) => codec.decode(id)!.object.key));
/** The keys of the elements a mapper drew, leaving out plain geometry drawn without one. */
const mappedKeys = () =>
    new Set(
        [...drawn.keys()]
            .map((id) => codec.decode(id)!)
            .filter(({ nanoid }) => !nanoid.startsWith("raw-"))
            .map(({ object }) => object.key),
    );

const flush = () => act(() => new Promise<void>((resolve) => queueMicrotask(resolve)));

function Pipeline({ onStore }: { onStore: (store: ElementStore) => void }) {
    onStore(_useIngestContext().store);
    useInitializeElementPipeline();
    return null;
}

/** Mounts the element pipeline over the harness's store, holding `elements`. */
function mount(...elements: Element[]) {
    let store!: ElementStore;
    const result = render(
        <SceneBindingProvider>
            <Pipeline
                onStore={(s) => {
                    if (store) return;
                    store = s;
                    store.add(elements);
                }}
            />
        </SceneBindingProvider>,
    );
    return { ...result, store };
}

afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    drawn.clear();
});

describe("useInitializeElementPipeline", () => {
    it("draws with the mappers registered before it mounts", () => {
        const a = line("a");
        register(stubMapper("line"));

        mount(a);

        expect(keys()).toEqual(new Set([a.key]));
    });

    it("draws with a mapper registered after it mounts", async () => {
        const a = line("a");
        mount(a);
        expect(mappedKeys()).toEqual(new Set());

        register(stubMapper("line"));
        await flush();

        expect(mappedKeys()).toEqual(new Set([a.key]));
    });

    it("erases what a mapper drew when the registry drops it", async () => {
        const a = line("a");
        const remove = register(stubMapper("line"));
        mount(a);

        remove();
        await flush();

        expect(mappedKeys()).toEqual(new Set());
    });

    it("draws with a mapper re-registered for a type after the first was dropped", async () => {
        const a = line("a");
        const first = stubMapper("line");
        register(first)();
        mount(a);

        const second = stubMapper("line");
        register(second);
        await flush();

        expect(first.map).not.toHaveBeenCalled();
        expect(second.map).toHaveBeenCalledWith(a, undefined);
    });

    it("stops following the registry once unmounted", async () => {
        const { unmount } = mount(line("a"));
        unmount();

        const late = stubMapper("line");
        register(late);
        await flush();

        expect(late.map).not.toHaveBeenCalled();
    });
});

/**
 * A pipeline over the store `things` that draws one primitive on `initialize`, under the
 * full id the host hands it, leaves it
 * for the host on `dispose`, and records every `historical` it hears from the sink.
 */
function stubPipeline() {
    const dispose = vi.fn();
    const heardHistorical: boolean[] = [];
    const create = vi.fn<PipelineContribution["create"]>(({ id, scene: writer, sink }) => ({
        initialize: () => {
            sink.subscribe({ select: (state) => state.historical }, (historical) =>
                heardHistorical.push(historical),
            );
            writer.add(
                path({
                    id: codec.encode({ object: { type: id, key: "a" }, nanoid: "line" }),
                    geometry: { positions: [0, 0, 1, 1] },
                    style: { strokeColor: [0, 0, 0, 255], strokeWidth: 1 },
                }),
            );
        },
        dispose,
    }));
    return { pipeline: { id: "things", create }, create, dispose, heardHistorical };
}

function registerPipeline(pipeline: PipelineContribution) {
    const remove = testHost().registries.pipelines.register(nativeOwner("opencop.test"), pipeline);
    cleanups.push(remove);
    return remove;
}

function BoundPipelines() {
    return (
        <SceneBindingProvider>
            <ContributedPipelines />
        </SceneBindingProvider>
    );
}

describe("ContributedPipelines", () => {
    afterEach(() => act(() => useHistoricalStore.setState({ mode: "live" })));

    it("creates a pipeline registered before it or after it", async () => {
        const before = stubPipeline();
        registerPipeline(before.pipeline);
        render(<BoundPipelines />);
        expect(before.create).toHaveBeenCalledTimes(1);
        expect(keys()).toEqual(new Set(["a"]));

        const after = stubPipeline();
        registerPipeline({ ...after.pipeline, id: "others" });
        await flush();

        expect(after.create).toHaveBeenCalledTimes(1);
    });

    it("disposes a removed pipeline and erases what it drew", async () => {
        const { pipeline, dispose } = stubPipeline();
        const remove = registerPipeline(pipeline);
        render(<BoundPipelines />);

        remove();
        await flush();

        expect(dispose).toHaveBeenCalledTimes(1);
        expect(drawn.size).toBe(0);
    });

    it("keeps a pipeline running in historical mode, which it hears through the sink", () => {
        const { pipeline, create, dispose, heardHistorical } = stubPipeline();
        registerPipeline(pipeline);
        render(<BoundPipelines />);

        act(() => useHistoricalStore.setState({ mode: "historical" }));

        expect(heardHistorical).toEqual([true]);
        expect(create).toHaveBeenCalledTimes(1);
        expect(dispose).not.toHaveBeenCalled();
    });

    it("reports a primitive of another store against the pipeline's owner, and draws none of it", () => {
        const { pipeline } = stubPipeline();
        // Draws under an id other than the one the host hands it.
        registerPipeline({
            ...pipeline,
            create: (environment) => pipeline.create({ ...environment, id: "elsewhere" }),
        });
        const reported = vi.spyOn(testHost().registries.containment, "reportContributionFailure");

        render(<BoundPipelines />);

        expect(drawn.size).toBe(0);
        expect(reported).toHaveBeenCalledTimes(1);
        expect(reported).toHaveBeenCalledWith(
            expect.objectContaining({
                owner: expect.objectContaining({ ownerId: "opencop.test" }),
                contribution: expect.stringMatching(/^pipeline\/.*things$/),
                phase: "scene",
            }),
            expect.any(Error),
        );
    });

    it("disposes on unmount", () => {
        const { pipeline, dispose } = stubPipeline();
        registerPipeline(pipeline);
        const { unmount } = render(<BoundPipelines />);

        unmount();

        expect(dispose).toHaveBeenCalledTimes(1);
        expect(drawn.size).toBe(0);
    });
});
