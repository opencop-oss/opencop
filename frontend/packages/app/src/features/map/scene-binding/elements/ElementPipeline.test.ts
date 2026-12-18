// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { ELEMENT_STORE_ID, Graphic, Line, Polygon, type Element } from "@opencop/elements";
import { ElementStore } from "@opencop/ingest";
import {
    codec,
    label,
    path,
    type PartialPrimitive,
    type Primitive,
    type Scene,
} from "@opencop/scene";
import { AllExpression } from "~/features/map-filter/compiled-filter.model";
import { useMapFilterStore } from "~/features/map-filter/map-filter.store";
import { useMapStore } from "../../core/map.store";
import { defaultMapSettings, useMapSettingsStore } from "../../map-settings.store";
import { RenderSink, type Selector } from "../RenderSink";
import { HiddenObjectGroups, type ObjectGroupSource } from "~/features/filters/HiddenObjectGroups";
import { useFilterPanelStore } from "~/features/filters/filter-panel.store";
import type { ObjectGroup } from "@opencop/ingest";
import type { ElementMapper } from "@opencop/contributions";
import { ElementPipeline, REMAP_BATCH_SIZE } from "./ElementPipeline";
import { LABEL } from "../label.util";
import { testRuntime } from "~/test/host";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";

/** The runtime this test runs on: its own, fresh per test. */
let rt: InteractionRuntime;
beforeEach(() => {
    rt = testRuntime();
});

/** A scene that records what it holds and each update it is sent. */
function fakeScene() {
    const drawn = new Map<string, Primitive>();
    const updates: PartialPrimitive[] = [];
    const scene = {
        get: (id: string) => drawn.get(id),
        add: (primitives: Primitive | Iterable<Primitive>) => {
            for (const primitive of Symbol.iterator in primitives ? primitives : [primitives])
                drawn.set(primitive.id, { ...primitive });
        },
        remove: (ids: string | Iterable<string>) => {
            for (const id of typeof ids === "string" ? [ids] : ids) drawn.delete(id);
        },
        update: (partial: PartialPrimitive) => {
            updates.push(partial);
            const held = drawn.get(partial.id);
            if (held) drawn.set(partial.id, { ...held, ...partial } as Primitive);
        },
    } as unknown as Scene;
    return { scene, drawn, updates };
}

/** A mapper drawing a path and a label for each element of `type`. */
function stubMapper<S = undefined>(type: string, selector?: Selector<S>) {
    const map = vi.fn<(element: Element, state: S) => Primitive[]>((element) => [
        path({
            id: "path",
            geometry: { positions: [0, 0, 0, 1, 1, 0] },
            style: { strokeColor: [0, 0, 0, 255], strokeWidth: 1 },
        }),
        label({
            id: "label",
            geometry: { positions: [0, 0, 0] },
            style: { text: element.getDisplayName() },
        }),
    ]);
    return { type, selector, map } satisfies ElementMapper<Element, S>;
}

const sizeSelector: Selector<number> = { select: (state) => state.icons.size };

const line = (objectId: string, displayName = objectId) =>
    Line.create({ positions: [0, 0, 1, 1], meta: { objectId, source: "feed", displayName } });
const polygon = (objectId: string) =>
    Polygon.create({ positions: [0, 0, 1, 0, 1, 1], meta: { objectId, source: "feed" } });

const idOf = (element: Element, nanoid: string) =>
    codec.encode({ object: { type: ELEMENT_STORE_ID, key: element.key }, nanoid });

const flush = () => new Promise<void>((resolve) => queueMicrotask(resolve));

const stores: ElementStore[] = [];
const pipelines: ElementPipeline[] = [];

function setup(...elements: Element[]) {
    return setupWith({}, ...elements);
}

function setupWith(
    {
        client = new QueryClient(),
        objectGroups,
    }: { client?: QueryClient; objectGroups?: ObjectGroupSource },
    ...elements: Element[]
) {
    const store = new ElementStore();
    store.add(elements);
    const { scene, drawn, updates } = fakeScene();
    const pipeline = new ElementPipeline({
        store,
        scene,
        sink: new RenderSink(client, rt, objectGroups && new HiddenObjectGroups(objectGroups)),
    });
    stores.push(store);
    pipelines.push(pipeline);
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
    return { store, pipeline, drawn, updates, keys, mappedKeys };
}

afterEach(() => {
    pipelines.splice(0).forEach((pipeline) => pipeline.dispose());
    stores.splice(0).forEach((store) => store.dispose());
    useMapStore.setState({ selected: null, hovered: null });
    useMapSettingsStore.setState({ ...defaultMapSettings });
    useMapFilterStore.setState({ filters: [], activeNames: [], active: [] });
    useFilterPanelStore.setState(useFilterPanelStore.getInitialState(), true);
});

const graphic = (objectId: string, controls: number[]) =>
    Graphic.create({ sidc: "G*M*OEB---****X", controls, meta: { objectId, source: "feed" } });

describe("ElementPipeline mapper lookup", () => {
    it("resolves no mapper for a type named like an object key, and draws it plainly", () => {
        const odd = line("odd");
        Object.defineProperty(odd, "type", { value: "constructor" });
        const { pipeline, drawn } = setup(odd);

        expect(() => pipeline.initialize()).not.toThrow();

        expect([...drawn.keys()]).toEqual([idOf(odd, "raw-path")]);
    });
});

describe("ElementPipeline plain geometry for an unmapped type", () => {
    it("draws an element whose type no mapper draws as its plain geometry", () => {
        const g = graphic("g", [0, 0, 1, 0, 0.5, -0.5]);
        const { pipeline, drawn } = setup(g);

        pipeline.initialize();

        expect([...drawn.keys()]).toEqual([idOf(g, "raw-path")]);
        expect(drawn.get(idOf(g, "raw-path"))?.geometry).toMatchObject({
            positions: [0, 0, 0, 1, 0, 0, 0.5, -0.5, 0],
        });
        expect(drawn.get(idOf(g, "raw-path"))?.filter).toEqual([1]);
    });

    it("draws a single position as a dot and a polygon as its ring", () => {
        const g = graphic("g", [0, 0]);
        const p = polygon("p");
        const { pipeline, drawn } = setup(g, p);

        pipeline.initialize();

        expect(drawn.get(idOf(g, "raw-point"))?.geometry).toMatchObject({ positions: [0, 0, 0] });
        expect(drawn.has(idOf(p, "raw-path"))).toBe(true);
    });

    it("swaps the plain geometry for a mapper and back when it registers and is removed", async () => {
        const g = graphic("g", [0, 0, 1, 1]);
        const { pipeline, drawn } = setup(g);
        pipeline.initialize();

        const remove = pipeline.registerMapper(stubMapper("graphic"));
        await flush();
        expect([...drawn.keys()]).toEqual([idOf(g, "path"), idOf(g, "label")]);

        remove();
        await flush();
        expect([...drawn.keys()]).toEqual([idOf(g, "raw-path")]);
    });
});

describe("ElementPipeline re-maps in batches", () => {
    it("re-maps a type larger than a batch a batch at a time, with a macrotask between", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout"] });
        try {
            const many = Array.from({ length: REMAP_BATCH_SIZE + 5 }, (_, i) => line(`l${i}`));
            const { pipeline, mappedKeys } = setup(...many);
            pipeline.initialize();

            pipeline.registerMapper(stubMapper("line"));
            await flush();
            expect(mappedKeys().size).toBe(REMAP_BATCH_SIZE);

            await vi.advanceTimersByTimeAsync(1);
            expect(mappedKeys().size).toBe(REMAP_BATCH_SIZE + 5);
        } finally {
            vi.useRealTimers();
        }
    });
});

describe("ElementPipeline batched re-map", () => {
    const many = () => Array.from({ length: REMAP_BATCH_SIZE + 5 }, (_, i) => line(`l${i}`));

    it("keeps the draft drawn over its saved copy in a batch after the first", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout"] });
        try {
            const elements = many();
            const saved = elements[REMAP_BATCH_SIZE + 2];
            const { store, pipeline, drawn } = setup(...elements);
            pipeline.initialize();
            const draft = line(saved.objectId, "edited");
            store.setDraft(draft);

            pipeline.registerMapper(stubMapper("line"));
            await flush();
            await vi.advanceTimersByTimeAsync(1);

            expect(drawn.get(idOf(draft, "label"))?.style).toMatchObject({ text: "edited" });
            expect(drawn.get(idOf(draft, "label"))?.filter).toEqual([1, LABEL.pinned]);
        } finally {
            vi.useRealTimers();
        }
    });

    it("stops a re-map in flight when disposed, even when initialized again", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout"] });
        try {
            const elements = many();
            const last = elements.at(-1)!;
            const { pipeline } = setup(...elements);
            const lines = stubMapper("line");
            pipeline.initialize();
            pipeline.registerMapper(lines);
            await flush();

            pipeline.dispose();
            pipeline.initialize();
            lines.map.mockClear();
            await vi.advanceTimersByTimeAsync(1);

            expect(lines.map).not.toHaveBeenCalledWith(last, undefined);
        } finally {
            vi.useRealTimers();
        }
    });
});

describe("ElementPipeline", () => {
    it("draws the store's elements with the mappers registered before it initializes", () => {
        const a = line("a");
        const p = polygon("p");
        const { pipeline, drawn } = setup(a, p);

        pipeline.registerMapper(stubMapper("line"));
        pipeline.initialize();

        expect([...drawn.keys()]).toEqual([idOf(a, "path"), idOf(a, "label"), idOf(p, "raw-path")]);
        expect(drawn.get(idOf(a, "label"))?.filter).toEqual([1, LABEL.shown]);
        expect(drawn.get(idOf(a, "path"))?.filter).toEqual([1]);
    });

    it("draws a late mapper's type from the elements already in the store", async () => {
        const a = line("a");
        const p = polygon("p");
        const { pipeline, mappedKeys } = setup(a, p);
        pipeline.initialize();
        expect(mappedKeys()).toEqual(new Set());

        pipeline.registerMapper(stubMapper("polygon"));
        await flush();

        expect(mappedKeys()).toEqual(new Set([p.key]));
    });

    it("erases what a mapper drew when it is removed", async () => {
        const a = line("a");
        const p = polygon("p");
        const { pipeline, mappedKeys } = setup(a, p);
        pipeline.registerMapper(stubMapper("polygon"));
        const remove = pipeline.registerMapper(stubMapper("line"));
        pipeline.initialize();

        remove();
        await flush();

        expect(mappedKeys()).toEqual(new Set([p.key]));
    });

    it("re-maps only the type whose mapper's selection changed, with the new selection", async () => {
        const a = line("a");
        const { pipeline } = setup(a, polygon("p"));
        const lines = stubMapper("line", sizeSelector);
        const polygons = stubMapper("polygon");
        pipeline.registerMapper(lines);
        pipeline.registerMapper(polygons);
        pipeline.initialize();
        lines.map.mockClear();
        polygons.map.mockClear();

        useMapSettingsStore.getState().setTextSize(20);
        await flush();
        expect(lines.map).not.toHaveBeenCalled();

        useMapSettingsStore.getState().setSymbolSize(45);
        await flush();
        expect(lines.map).toHaveBeenCalledExactlyOnceWith(a, 45);
        expect(polygons.map).not.toHaveBeenCalled();
    });

    it("follows the store's adds, updates and removals", () => {
        const { store, pipeline, drawn, keys } = setup();
        pipeline.registerMapper(stubMapper("line"));
        pipeline.initialize();
        const a = line("a", "first");

        store.add(a);
        expect(keys()).toEqual(new Set([a.key]));

        store.add(line("a", "second"));
        expect(drawn.get(idOf(a, "label"))?.style).toMatchObject({ text: "second" });

        store.delete(a.key);
        expect(drawn.size).toBe(0);
    });

    it("draws a draft always included with its label pinned, and erases it when cleared", () => {
        const { store, pipeline, drawn } = setup();
        pipeline.registerMapper(stubMapper("line"));
        pipeline.initialize();
        useMapFilterStore.setState({
            active: [new AllExpression("none", [{ execute: () => false }])],
        });
        const draft = line("draft");

        store.setDraft(draft);
        expect(drawn.get(idOf(draft, "path"))?.filter).toEqual([1]);
        expect(drawn.get(idOf(draft, "label"))?.filter).toEqual([1, LABEL.pinned]);

        store.clearDraft();
        expect(drawn.size).toBe(0);
    });

    it("redraws a committed draft as an ordinary element", () => {
        const { store, pipeline, drawn } = setup();
        pipeline.registerMapper(stubMapper("line"));
        pipeline.initialize();
        const draft = line("draft");
        store.setDraft(draft);

        store.commitDraft();

        expect(store.get(draft.key)).toBe(draft);
        expect(drawn.get(idOf(draft, "label"))?.filter).toEqual([1, LABEL.shown]);
    });

    it("redraws a draft as its geometry changes", () => {
        const { store, pipeline, drawn } = setup();
        const lines = stubMapper("line");
        pipeline.registerMapper(lines);
        pipeline.initialize();
        const draft = line("draft");
        store.setDraft(draft);
        lines.map.mockClear();

        draft.geometry.setPos([2, 2], 1);

        expect(lines.map).toHaveBeenCalledWith(draft, undefined);
        expect(drawn.get(idOf(draft, "label"))?.filter).toEqual([1, LABEL.pinned]);
    });

    it("draws the draft too when a late mapper draws its type", async () => {
        const { store, pipeline, keys } = setup();
        pipeline.initialize();
        const draft = line("draft");
        store.setDraft(draft);

        pipeline.registerMapper(stubMapper("line"));
        await flush();

        expect(keys()).toEqual(new Set([draft.key]));
    });

    it("redecorates the elements emphasized before or after a selection or hover change, and no others", () => {
        const a = line("a");
        const b = line("b");
        const { pipeline, drawn, updates } = setup(a, b, line("c"));
        pipeline.registerMapper(stubMapper("line"));
        pipeline.initialize();
        const updatedKeys = () => new Set(updates.map((u) => codec.decode(u.id)!.object.key));

        useMapStore.getState().select(a.key);
        expect(updatedKeys()).toEqual(new Set([a.key]));
        expect(drawn.get(idOf(a, "path"))?.outline).toBe(true);
        expect(drawn.get(idOf(a, "label"))?.filter).toEqual([1, LABEL.pinned]);

        updates.length = 0;
        useMapStore.getState().hover(b.key);
        expect(updatedKeys()).toEqual(new Set([a.key, b.key]));
        expect(drawn.get(idOf(b, "label"))?.filter).toEqual([1, LABEL.pinned]);
        expect(drawn.get(idOf(b, "path"))?.outline).toBe(false);

        useMapStore.getState().resetSelection();
        expect(drawn.get(idOf(a, "path"))?.outline).toBe(false);
        expect(drawn.get(idOf(a, "label"))?.filter).toEqual([1, LABEL.shown]);
    });

    it("redecorates every element when the text settings or map filters change", () => {
        const a = line("a");
        const b = line("b");
        const { pipeline, drawn } = setup(a, b);
        pipeline.registerMapper(stubMapper("line"));
        pipeline.initialize();

        useMapSettingsStore.getState().setTextEnabled(false, "line");
        expect(drawn.get(idOf(a, "label"))?.filter).toEqual([1, LABEL.hidden]);
        expect(drawn.get(idOf(b, "label"))?.filter).toEqual([1, LABEL.hidden]);

        useMapFilterStore.setState({
            active: [new AllExpression("not a", [{ execute: ({ element }) => element !== a }])],
        });
        expect(drawn.get(idOf(a, "path"))?.filter).toEqual([-1]);
        expect(drawn.get(idOf(b, "path"))?.filter).toEqual([1]);
    });

    it("leaves what it drew and stops listening when disposed", async () => {
        const a = line("a");
        const { store, pipeline, drawn, updates } = setup(a);
        pipeline.registerMapper(stubMapper("line", sizeSelector));
        pipeline.initialize();
        const before = new Map(drawn);

        pipeline.dispose();
        expect(drawn).toEqual(before);

        store.add(line("b"));
        useMapStore.getState().select(a.key);
        useMapSettingsStore.getState().setTextEnabled(false, "line");
        useMapSettingsStore.getState().setSymbolSize(45);
        await flush();
        expect(drawn).toEqual(before);
        expect(updates).toEqual([]);
    });

    it("draws nothing after dispose for a re-map queued before it", async () => {
        const { pipeline, drawn, updates } = setup(line("a"));
        pipeline.registerMapper(stubMapper("line", sizeSelector));
        pipeline.initialize();
        const before = new Map(drawn);

        useMapSettingsStore.getState().setSymbolSize(45);
        pipeline.dispose();
        await flush();

        expect(drawn).toEqual(before);
        expect(updates).toEqual([]);
    });
});

describe("ElementPipeline hides the members of a hidden Object Group", () => {
    const group = (key: string, ...members: string[]): ObjectGroup => ({
        id: `id-${key}`,
        key,
        name: key,
        locked: false,
        retired: false,
        members: new Set(members),
    });

    /** A pipeline over source `feed`, with the groups changeable. */
    function setupGroups(groups: ObjectGroup[], ...elements: Element[]) {
        const client = new QueryClient();
        let held = groups;
        const listeners = new Set<() => void>();
        const objectGroups: ObjectGroupSource = {
            get: () => ({ groups: held }),
            getStatus: () => "live",
            subscribe: (listener) => {
                listeners.add(listener);
                return () => listeners.delete(listener);
            },
        };
        const set = (next: ObjectGroup[]) => {
            held = next;
            for (const listener of listeners) listener();
        };
        const result = setupWith({ client, objectGroups }, ...elements);
        result.pipeline.registerMapper(stubMapper("line"));
        result.pipeline.initialize();
        return { ...result, set };
    }

    it("filters out a hidden group's members and no others, and brings them back when shown", () => {
        const a = line("a");
        const b = line("b");
        const { drawn } = setupGroups([group("alpha", "a")], a, b);
        expect(drawn.get(idOf(a, "path"))?.filter).toEqual([1]);

        useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-alpha");
        expect(drawn.get(idOf(a, "path"))?.filter).toEqual([-1]);
        expect(drawn.get(idOf(a, "label"))?.filter).toEqual([-1, LABEL.shown]);
        expect(drawn.get(idOf(b, "path"))?.filter).toEqual([1]);

        useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-alpha");
        expect(drawn.get(idOf(a, "path"))?.filter).toEqual([1]);
    });

    it("hides an object that joins a hidden group and shows one that leaves it", () => {
        const a = line("a");
        const b = line("b");
        const { drawn, set } = setupGroups([group("alpha", "a")], a, b);
        useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-alpha");

        set([group("alpha", "a", "b")]);
        expect(drawn.get(idOf(b, "path"))?.filter).toEqual([-1]);

        set([group("alpha", "b")]);
        expect(drawn.get(idOf(a, "path"))?.filter).toEqual([1]);
        expect(drawn.get(idOf(b, "path"))?.filter).toEqual([-1]);
    });

    it("draws an object that arrives for a hidden group already filtered out", () => {
        const { store, drawn } = setupGroups([group("alpha", "late")]);
        useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-alpha");
        const late = line("late");

        store.add([late]);

        expect(drawn.get(idOf(late, "path"))?.filter).toEqual([-1]);
    });

    it("leaves the element store as it was", () => {
        const a = line("a");
        const { store } = setupGroups([group("alpha", "a")], a);

        useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-alpha");

        expect(store.get(a.key)).toBe(a);
    });
});
