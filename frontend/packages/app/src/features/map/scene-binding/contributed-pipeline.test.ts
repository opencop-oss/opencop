// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { Polygon, type DraftObject } from "@opencop/elements";
import { kits, ELEMENT_STORE_ID, type ToolDescriptor } from "@opencop/tools";
import { bumpRevForTest, resetInteractionForTest, setSessionForTest } from "~/test/interaction";
import type { Session } from "~/features/map/interaction-runtime/session/session";
import { codec, label, path, type Primitive, type SceneWriter } from "@opencop/scene";
import { LABEL } from "./label.util";
import { noop } from "lodash";
import {
    containPipeline,
    createContainment,
    nativeOwner,
} from "@opencop/contributions/containment";
import type {
    ContributedPipeline,
    PipelineContribution,
    PipelineEnvironment,
    PipelineSink,
    PipelineState,
} from "@opencop/contributions";
import { QueryClient } from "@tanstack/react-query";
import { act } from "~/test";
import { useHistoricalStore } from "~/features/historical/data-plane/historical.store";
import { RenderSink, type RenderState, type Selector } from "./RenderSink";
import {
    mountContributedPipeline,
    pipelineSink,
    scopedScene,
    sessionDraftFor,
} from "./contributed-pipeline";
import { testRuntime } from "~/test/host";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";

/** The runtime this test runs on: its own, fresh per test. */
let rt: InteractionRuntime;
beforeEach(() => {
    rt = testRuntime();
});

const THINGS = "things";
const noSink: PipelineSink = { get: () => ({}) as PipelineState, subscribe: () => noop };

const tool = (id: string, store: string): ToolDescriptor => ({
    id,
    draw: kits.point,
    produces: store === ELEMENT_STORE_ID ? { store, type: "polygon" } : { store },
});
const tools: Record<string, ToolDescriptor> = {
    thingTool: tool("thingTool", THINGS),
    polygonTool: tool("polygonTool", ELEMENT_STORE_ID),
};

function drawing(descriptorId: string, draft: DraftObject, placed = true): Session {
    return {
        kind: "draw",
        descriptorId,
        epoch: 1,
        params: {},
        custody: false,
        locked: 1,
        draft: { object: draft, placed },
    } as Session;
}

const stops: (() => void)[] = [];
afterEach(() => {
    stops.splice(0).forEach((stop) => stop());
    resetInteractionForTest();
});

/** The draft a pipeline over the things store reads, and every notification it sends. */
function follow() {
    const draft = sessionDraftFor(rt, THINGS, (id) => tools[id]);
    const seen: (DraftObject | null)[] = [];
    stops.push(draft.subscribe(() => seen.push(draft.get())));
    return { draft, seen };
}

describe("sessionDraftFor", () => {
    it("reads the placed draft of a session producing into the store, on every change", () => {
        const { seen } = follow();
        const polygon = Polygon.create({ positions: [0, 0, 1, 0, 1, 1] });

        setSessionForTest(drawing("thingTool", polygon));
        bumpRevForTest();

        expect(seen).toEqual([polygon, polygon]);
    });

    it("reads the finished product of an edit session, which the session holds without custody", () => {
        const { draft } = follow();
        const polygon = Polygon.create({ positions: [0, 0, 1, 0, 1, 1] });

        setSessionForTest({
            kind: "edit",
            descriptorId: "thingTool",
            epoch: 1,
            product: polygon,
            ref: { objectId: polygon.key } as never,
            custody: false,
            params: {},
            isNew: true,
            sub: { hotspot: null, dragging: null },
        } as Session);

        expect(draft.get()).toBe(polygon);
    });

    it("reads no draft before the first click, for another store's session, or once it ends", () => {
        const { draft, seen } = follow();
        const polygon = Polygon.create({ positions: [0, 0, 1, 0, 1, 1] });

        setSessionForTest(drawing("thingTool", polygon, false));
        setSessionForTest(drawing("polygonTool", polygon));
        resetInteractionForTest();

        expect(seen).toEqual([null, null, null]);
        expect(draft.get()).toBeNull();
    });

    it("stops notifying once unsubscribed", () => {
        const draft = sessionDraftFor(rt, THINGS, (id) => tools[id]);
        const listener = vi.fn();
        draft.subscribe(listener)();

        setSessionForTest(drawing("thingTool", Polygon.create({ positions: [0, 0, 1, 1] })));

        expect(listener).not.toHaveBeenCalled();
    });
});

/** A primitive of `store`'s object `key`, its id qualified as a pipeline qualifies it. */
function primitiveOf(store: string, key: string): Primitive {
    return path({
        id: codec.encode({ object: { type: store, key }, nanoid: "line" }),
        geometry: { positions: [0, 0, 1, 1] },
        style: { strokeColor: [0, 0, 0, 255], strokeWidth: 1 },
    });
}

/** A scene that only records what it holds. */
function recordingScene() {
    const drawn = new Map<string, Primitive>();
    const ids = (items: string | Iterable<string>) => (typeof items === "string" ? [items] : items);
    const scene = {
        add: (primitives: Primitive | Iterable<Primitive>) => {
            for (const p of Symbol.iterator in primitives ? primitives : [primitives])
                drawn.set(p.id, p);
        },
        update: vi.fn(),
        remove: (items: string | Iterable<string>) => {
            for (const id of ids(items)) drawn.delete(id);
        },
        get: (id: string) => drawn.get(id),
    } as unknown as SceneWriter;
    return { scene, drawn };
}

describe("scopedScene", () => {
    it("keeps a label pinned when an update names only its filter", () => {
        const { scene } = recordingScene();
        const { writer } = scopedScene(scene, THINGS);
        const id = codec.encode({ object: { type: THINGS, key: "a" }, nanoid: "name" });
        writer.add(label({ id, geometry: { positions: [0, 0, 0] }, style: { text: "A" } }));

        writer.update({ id, filter: [-1, LABEL.hidden] });

        expect(vi.mocked(scene.update)).toHaveBeenLastCalledWith([
            { id, filter: [1, LABEL.pinned] },
        ]);
    });

    it("pins every label it writes, on add and on update, and leaves the rest alone", () => {
        const { scene, drawn } = recordingScene();
        const { writer } = scopedScene(scene, THINGS);
        const id = codec.encode({ object: { type: THINGS, key: "a" }, nanoid: "name" });
        const name = label({ id, geometry: { positions: [0, 0, 0] }, style: { text: "A" } });
        const outline = primitiveOf(THINGS, "a");

        writer.add([outline, name]);
        expect(drawn.get(id)?.filter).toEqual([1, LABEL.pinned]);
        expect(drawn.get(outline.id)?.filter).toBeUndefined();
        expect(name.filter).toBeUndefined();

        writer.update({ ...name, filter: [1, LABEL.hidden] });
        expect(vi.mocked(scene.update)).toHaveBeenLastCalledWith([
            expect.objectContaining({ filter: [1, LABEL.pinned] }),
        ]);
    });

    it("writes the store's own primitives and drops another store's", () => {
        const { scene, drawn } = recordingScene();
        const { writer } = scopedScene(scene, THINGS);
        const own = primitiveOf(THINGS, "a");
        const other = primitiveOf("elements", "a");
        scene.add(other);

        writer.add([own, primitiveOf("elements", "b")]);
        writer.remove(other.id);

        expect([...drawn.keys()]).toEqual([other.id, own.id]);
        expect(writer.get(other.id)).toBeUndefined();
        expect(writer.get(own.id)).toBe(own);
    });

    it("hands the first primitive of another store it drops to the refusal, once", () => {
        const { scene } = recordingScene();
        const onRefused = vi.fn();
        const { writer } = scopedScene(scene, THINGS, onRefused);

        writer.add([primitiveOf("watchboxes", "a"), primitiveOf("watchboxes", "b")]);
        writer.add(primitiveOf(THINGS, "c"));

        expect(onRefused).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ message: expect.stringContaining('"things"') }),
        );
    });

    it("clears whatever the pipeline left in the scene", () => {
        const { scene, drawn } = recordingScene();
        const scoped = scopedScene(scene, THINGS);
        const kept = primitiveOf(THINGS, "a");
        const removed = primitiveOf(THINGS, "b");
        scoped.writer.add([kept, removed]);
        scoped.writer.remove(removed.id);

        scoped.clear();

        expect(drawn.size).toBe(0);
    });
});

describe("mountContributedPipeline", () => {
    /** A source the pipeline subscribes to, emitting keys to draw after the test chooses. */
    function source() {
        const listeners = new Set<(key: string) => void>();
        return {
            on: (listener: (key: string) => void) => (
                listeners.add(listener),
                () => listeners.delete(listener)
            ),
            emit: (key: string) => listeners.forEach((listener) => listener(key)),
        };
    }
    const contained = (create: PipelineContribution["create"]) =>
        containPipeline(
            createContainment({ log: { error: noop, warn: noop } }),
            nativeOwner("opencop.test"),
            { id: THINGS, create },
        );
    /** A pipeline drawing every key `src` emits, with `initialize` and `dispose` as given. */
    const drawing =
        (src: ReturnType<typeof source>, members: Partial<ContributedPipeline> = {}) =>
        ({ scene: writer }: PipelineEnvironment): ContributedPipeline => ({
            initialize: () => void src.on((key) => writer.add(primitiveOf(THINGS, key))),
            dispose: noop,
            ...members,
        });

    it("creates, then initializes, then on stop disposes and erases what the pipeline drew", () => {
        const { scene, drawn } = recordingScene();
        const src = source();
        const dispose = vi.fn();
        const stop = mountContributedPipeline(
            rt,
            scene,
            noSink,
            contained((environment) => ({ ...drawing(src)(environment), dispose })),
            () => undefined,
        );
        src.emit("a");
        expect(drawn.size).toBe(1);

        stop();

        expect(dispose).toHaveBeenCalledTimes(1);
        expect(drawn.size).toBe(0);
    });

    it("draws nothing written after an initialize that subscribed and then threw", () => {
        const { scene, drawn } = recordingScene();
        const src = source();
        const stop = mountContributedPipeline(
            rt,
            scene,
            noSink,
            contained((environment) => {
                const pipeline = drawing(src)(environment);
                return {
                    ...pipeline,
                    initialize: () => {
                        pipeline.initialize();
                        throw new Error("boom");
                    },
                };
            }),
            () => undefined,
        );

        stop();
        src.emit("late");

        expect(drawn.size).toBe(0);
    });

    it("draws nothing written after a dispose that threw before it unsubscribed", () => {
        const { scene, drawn } = recordingScene();
        const src = source();
        const stop = mountContributedPipeline(
            rt,
            scene,
            noSink,
            contained(
                drawing(src, {
                    dispose: () => {
                        throw new Error("boom");
                    },
                }),
            ),
            () => undefined,
        );

        stop();
        src.emit("late");

        expect(drawn.size).toBe(0);
    });
});

describe("pipelineSink", () => {
    /** A render sink holding `state`, calling a subscriber's listener once with its selection. */
    function renderSink(state: object) {
        return {
            get: () => state,
            subscribe: (selector: Selector, listener: (next: unknown, prev: unknown) => void) => {
                listener(selector.select(state as RenderState), undefined);
                return noop;
            },
        } as unknown as RenderSink;
    }

    it("hands a pipeline only what it may read, and whether the map shows History", () => {
        const sink = pipelineSink(
            renderSink({
                units: { measurement: "metric" },
                icons: { size: 1 },
                text: { size: 2, zoomThreshold: 9 },
                view: { zoom: 3 },
                emphasis: { selected: "x" },
                inclusion: { historical: true, filters: [] },
            }),
        );
        const heard = vi.fn();

        sink.subscribe({ select: (state) => state }, heard);

        const expected = {
            units: { measurement: "metric" },
            icons: { size: 1 },
            text: { size: 2 },
            view: { zoom: 3 },
            historical: true,
        };
        expect(sink.get()).toEqual(expected);
        expect(heard).toHaveBeenCalledWith(expected, undefined);
    });
});

describe("mountContributedPipeline, when the pipeline fails to clean up", () => {
    const contained = (create: PipelineContribution["create"]) =>
        containPipeline(
            createContainment({ log: { error: noop, warn: noop } }),
            nativeOwner("opencop.test"),
            { id: THINGS, create },
        );
    const boom = () => {
        throw new Error("boom");
    };
    afterEach(() => act(() => useHistoricalStore.setState({ mode: "live" })));

    it("ends the sink subscriptions of a pipeline whose dispose threw before ending them", () => {
        const { scene } = recordingScene();
        const heard = vi.fn();
        const stop = mountContributedPipeline(
            rt,
            scene,
            pipelineSink(new RenderSink(new QueryClient(), rt)),
            contained(({ sink }) => ({
                initialize: () =>
                    void sink.subscribe({ select: (state) => state.historical }, heard),
                dispose: boom,
            })),
            () => undefined,
        );
        act(() => useHistoricalStore.setState({ mode: "historical" }));
        expect(heard).toHaveBeenCalledTimes(1);

        stop();
        act(() => useHistoricalStore.setState({ mode: "live" }));

        expect(heard).toHaveBeenCalledTimes(1);
    });

    it("ends the draft subscription of a pipeline whose dispose threw before ending it", () => {
        const { scene } = recordingScene();
        const heard = vi.fn();
        const stop = mountContributedPipeline(
            rt,
            scene,
            noSink,
            contained(({ draft }) => ({
                initialize: () => void draft.subscribe(heard),
                dispose: boom,
            })),
            (id) => tools[id],
        );

        stop();
        setSessionForTest(drawing("thingTool", Polygon.create({ positions: [0, 0, 1, 1] })));

        expect(heard).not.toHaveBeenCalled();
    });

    it("keeps a throwing draft listener out of the session that changed", () => {
        const { scene } = recordingScene();
        stops.push(
            mountContributedPipeline(
                rt,
                scene,
                noSink,
                contained(({ draft }) => ({
                    initialize: () => void draft.subscribe(boom),
                    dispose: noop,
                })),
                (id) => tools[id],
            ),
        );

        expect(() =>
            setSessionForTest(drawing("thingTool", Polygon.create({ positions: [0, 0, 1, 1] }))),
        ).not.toThrow();
    });
});
