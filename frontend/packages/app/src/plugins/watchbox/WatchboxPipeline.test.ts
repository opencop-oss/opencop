// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it } from "vitest";
import { noop } from "lodash";
import { QueryClient } from "@tanstack/react-query";
import { PolygonGeometry } from "@opencop/elements";
import type { PipelineSink, PipelineState } from "@opencop/contributions";
import { codec, type ObjectRef, type Primitive, type Scene } from "@opencop/scene";
import { createWatchboxPanelStore } from "./watchbox-panel.store";
import { WatchboxPipeline } from "./WatchboxPipeline";
import type { Watchbox } from "./watchbox.model";
import {
    createWatchboxStore,
    watchboxDraftOf,
    WATCHBOX_DRAFT_KEY,
    WATCHBOX_STORE_ID,
    WATCHBOX_TYPE,
    type WatchboxObject,
    type WatchboxStore,
} from "./watchbox.store";

function watchbox(id: string, enabled = true): WatchboxObject {
    return {
        key: id,
        type: WATCHBOX_TYPE,
        watchbox: { id, name: `Watchbox ${id}`, enabled } as Watchbox,
        polygon: [0, 0, 2, 0, 2, 2],
    };
}

/** A watchbox store already holding `objects`; it never changes. */
function heldStore(objects: WatchboxObject[]): WatchboxStore {
    const held = new Map(objects.map((object) => [object.key, object]));
    return {
        type: WATCHBOX_STORE_ID,
        get: (key: string) => held.get(key),
        getAll: () => held.values(),
        ref: (object: WatchboxObject): ObjectRef => ({ type: WATCHBOX_STORE_ID, key: object.key }),
        on: noop,
        off: noop,
        connect: () => noop,
    } as unknown as WatchboxStore;
}

/** A scene that only records what it holds. */
function fakeScene() {
    const drawn = new Map<string, Primitive>();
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
    return { scene, drawn };
}

/** A sink whose `historical` the test sets, notifying a subscriber when its selection changes. */
function fakeSink() {
    let state = { historical: false } as PipelineState;
    const notifiers = new Set<() => void>();
    const sink: PipelineSink = {
        get: () => state,
        subscribe(selector, listener) {
            let last = selector.select(state);
            const notify = () => {
                const next = selector.select(state);
                if (next === last) return;
                const prev = last;
                last = next;
                listener(next, prev);
            };
            notifiers.add(notify);
            return () => notifiers.delete(notify);
        },
    };
    const setHistorical = (historical: boolean) => {
        state = { ...state, historical };
        notifiers.forEach((notify) => notify());
    };
    return { sink, setHistorical };
}

const pipelines: WatchboxPipeline[] = [];

function draw(objects: WatchboxObject[]) {
    const { scene, drawn } = fakeScene();
    const { sink, setHistorical } = fakeSink();
    const store = heldStore(objects);
    const panel = createWatchboxPanelStore();
    const pipeline = new WatchboxPipeline({ scene, store, sink, panel });
    pipeline.initialize();
    pipelines.push(pipeline);
    const labels = () =>
        [...drawn.values()]
            .filter((p) => p.style.type === "text")
            .map((p) => codec.decode(p.id)?.object.key);
    const keys = () => new Set([...drawn.keys()].map((id) => id.split(":")[1]));
    return { pipeline, store, panel, labels, keys, setHistorical };
}

afterEach(() => {
    pipelines.splice(0).forEach((pipeline) => pipeline.dispose());
});

describe("WatchboxPipeline", () => {
    it("draws every saved watchbox, unlabelled", () => {
        const { keys, labels } = draw([watchbox("a"), watchbox("b")]);

        expect(keys()).toEqual(new Set(["a", "b"]));
        expect(labels()).toEqual([]);
    });

    it("labels the watchbox hovered or selected in the panel, and drops the label after", () => {
        const { labels, panel } = draw([watchbox("a"), watchbox("b")]);

        panel.getState().hover("a");
        expect(labels()).toEqual(["a"]);

        panel.getState().select("b");
        expect(new Set(labels())).toEqual(new Set(["a", "b"]));

        panel.getState().hover(null);
        panel.getState().select(null);
        expect(labels()).toEqual([]);
    });

    it("removes disabled watchboxes while hide-disabled is on, and restores them after", () => {
        const { keys, panel } = draw([watchbox("on"), watchbox("off", false)]);

        panel.getState().setHideDisabled(true);
        expect(keys()).toEqual(new Set(["on"]));

        panel.getState().setHideDisabled(false);
        expect(keys()).toEqual(new Set(["on", "off"]));
    });

    it("hides every watchbox in History and draws them again on returning live", () => {
        const { keys, setHistorical } = draw([watchbox("a"), watchbox("b")]);

        setHistorical(true);
        expect(keys()).toEqual(new Set());

        setHistorical(false);
        expect(keys()).toEqual(new Set(["a", "b"]));
    });

    it("draws the watchbox being drawn, unlabelled, until the store drops it", () => {
        const store = createWatchboxStore(new QueryClient(), WATCHBOX_STORE_ID);
        const { scene, drawn } = fakeScene();
        const pipeline = new WatchboxPipeline({
            scene,
            store,
            sink: fakeSink().sink,
            panel: createWatchboxPanelStore(),
        });
        pipeline.initialize();
        pipelines.push(pipeline);
        const geometry = new PolygonGeometry([0, 0, 2, 0, 2, 2], 2);

        store.setDraft(watchboxDraftOf({ key: "d", type: WATCHBOX_TYPE, geometry }));
        const keys = [...drawn.keys()].map((id) => id.split(":")[1]);
        expect(new Set(keys)).toEqual(new Set([WATCHBOX_DRAFT_KEY]));
        expect([...drawn.values()].filter((p) => p.style.type === "text")).toEqual([]);

        store.clearDraft();
        expect(drawn.size).toBe(0);
    });
});
