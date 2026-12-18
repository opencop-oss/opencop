// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { isEqual } from "lodash";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PolygonGeometry, type DraftObject } from "@opencop/elements";
import { codec, path, type Primitive, type SceneWriter } from "@opencop/scene";
import { draftPipeline } from "./draft-pipeline.ts";
import type { PipelineDraft, PipelineSelector, PipelineSink, PipelineState } from "./pipeline.ts";

const STORED_ID = "acme.ruler:ruler";

/** A draft the test sets and ends, notifying as the host's does. */
function fakeDraft() {
    let current: DraftObject | null = null;
    const listeners = new Set<() => void>();
    const draft: PipelineDraft = {
        get: () => current,
        subscribe: (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
    const set = (next: DraftObject | null) => {
        current = next;
        listeners.forEach((listener) => listener());
    };
    return { draft, set, listeners };
}

/** A sink holding only the units, which the test changes. */
function fakeSink() {
    let state = { units: { measurement: "METRIC" } } as unknown as PipelineState;
    const subscribers = new Set<{
        selector: PipelineSelector<unknown>;
        listener: (next: unknown, prev: unknown) => void;
    }>();
    const sink: PipelineSink = {
        get: () => state,
        subscribe: (selector, listener) => {
            const subscriber = {
                selector: selector as PipelineSelector<unknown>,
                listener: listener as (next: unknown, prev: unknown) => void,
            };
            subscribers.add(subscriber);
            return () => subscribers.delete(subscriber);
        },
    };
    const setUnits = (units: object) => {
        const prev = state;
        state = { ...state, units } as PipelineState;
        for (const { selector, listener } of subscribers) {
            const [next, last] = [selector.select(state), selector.select(prev)];
            const same = selector.equalityFn ? selector.equalityFn(next, last) : next === last;
            if (!same) listener(next, last);
        }
    };
    return { sink, setUnits, subscribers };
}

function recordingScene() {
    const drawn = new Map<string, Primitive>();
    const scene = {
        get: (id: string) => drawn.get(id),
        add: (primitives: Primitive | Iterable<Primitive>) => {
            for (const p of Symbol.iterator in primitives ? primitives : [primitives])
                drawn.set(p.id, p);
        },
        update: (primitive: Primitive) => void drawn.set(primitive.id, primitive),
        remove: (ids: string | Iterable<string>) => {
            for (const id of typeof ids === "string" ? [ids] : ids) drawn.delete(id);
        },
    } as unknown as SceneWriter;
    return { scene, drawn };
}

const draftOf = (positions: number[]): DraftObject => ({
    key: "draft",
    type: "acme.ruler:ruler",
    geometry: new PolygonGeometry(positions, 2),
});

type Units = { readonly measurement: string };

/** One path through the draft's positions, labelled with the units it was drawn in. */
const map = vi.fn((draft: DraftObject, units: Units) => [
    path({
        id: `outline-${units.measurement}`,
        geometry: { positions: [...(draft.geometry.getAllPos() as number[])] },
        style: { strokeColor: [0, 0, 0, 255], strokeWidth: 1 },
    }),
]);

const running: (() => void)[] = [];

const unitsSelector: PipelineSelector<Units> = {
    select: (state) => state.units as unknown as Units,
    equalityFn: isEqual,
};

function mount() {
    const { draft, set, listeners } = fakeDraft();
    const { sink, setUnits, subscribers } = fakeSink();
    const { scene, drawn } = recordingScene();
    const contribution = draftPipeline({ id: "ruler", selector: unitsSelector, map });
    const pipeline = contribution.create({ id: STORED_ID, scene, sink, draft } as never);
    pipeline.initialize();
    running.push(() => pipeline.dispose());
    const nanoids = () => [...drawn.keys()].map((id) => codec.decode(id)!.nanoid);
    return { contribution, pipeline, set, setUnits, drawn, nanoids, listeners, subscribers };
}

afterEach(() => {
    running.splice(0).forEach((dispose) => dispose());
    map.mockClear();
});

describe("draftPipeline", () => {
    it("is registered under the short id its author wrote", () => {
        expect(mount().contribution.id).toBe("ruler");
    });

    it("draws nothing until the session holds a draft", () => {
        const { drawn } = mount();

        expect(drawn.size).toBe(0);
        expect(map).not.toHaveBeenCalled();
    });

    it("draws the draft under the pipeline's stored id, and again on every change", () => {
        const { set, drawn } = mount();
        const draft = draftOf([0, 0, 1, 1]);

        set(draft);
        draft.geometry.setPos([2, 2], 1);
        set(draft);

        expect(map).toHaveBeenCalledTimes(2);
        const [id] = drawn.keys();
        expect(codec.decode(id)!.object).toEqual({ type: STORED_ID, key: "draft" });
        expect([...drawn.values()][0]!.geometry).toMatchObject({
            positions: [0, 0, 2, 2],
        });
    });

    it("redraws in the new units when the units change, and not for an equal value", () => {
        const { set, setUnits, nanoids } = mount();
        set(draftOf([0, 0, 1, 1]));

        setUnits({ measurement: "METRIC" });
        expect(map).toHaveBeenCalledTimes(1);

        setUnits({ measurement: "IMPERIAL" });
        expect(nanoids()).toEqual(["outline-IMPERIAL"]);
    });

    it("redraws for no render-state change without a selector, and hands map nothing", () => {
        const { draft, set } = fakeDraft();
        const { sink, setUnits, subscribers } = fakeSink();
        const { scene } = recordingScene();
        const draw = vi.fn<(draft: DraftObject, selected: undefined) => Primitive[]>(() => []);
        const pipeline = draftPipeline({ id: "trace", map: draw }).create({
            id: STORED_ID,
            scene,
            sink,
            draft,
        } as never);
        pipeline.initialize();
        running.push(() => pipeline.dispose());

        set(draftOf([0, 0, 1, 1]));
        setUnits({ measurement: "IMPERIAL" });

        expect(subscribers.size).toBe(0);
        expect(draw).toHaveBeenCalledExactlyOnceWith(expect.anything(), undefined);
    });

    it("erases the drawing when the session ends", () => {
        const { set, drawn } = mount();
        set(draftOf([0, 0, 1, 1]));

        set(null);

        expect(drawn.size).toBe(0);
    });

    it("stops following the draft and the units once disposed", () => {
        const { pipeline, listeners, subscribers } = mount();

        pipeline.dispose();

        expect(listeners.size).toBe(0);
        expect(subscribers.size).toBe(0);
    });
});
