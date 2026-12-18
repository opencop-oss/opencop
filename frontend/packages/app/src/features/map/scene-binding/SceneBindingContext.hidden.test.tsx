// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from "vitest";
import { Line, type Element } from "@opencop/elements";
import { _useIngestContext, type ObjectGroup } from "@opencop/ingest";
import { codec, path, type Primitive, type Scene } from "@opencop/scene";
import type { ElementMapper } from "@opencop/contributions";
import { act, render } from "~/test";
import { nativeOwner } from "~/features/contributions/contribution-guard";
import { registerElementMapper } from "~/test/registries";
import { useFilterPanelStore } from "~/features/filters/filter-panel.store";
import {
    SceneBindingProvider,
    useInitializeElementPipeline,
    useSceneBinding,
    type SceneBindingContextValue,
} from "./SceneBindingContext";

const { drawn, scene } = vi.hoisted(() => {
    const drawn = new Map<string, Primitive>();
    /** A scene that only records what it holds. */
    const scene = {
        get: (id: string) => drawn.get(id),
        add: (primitives: Primitive | Iterable<Primitive>) => {
            for (const primitive of Symbol.iterator in primitives ? primitives : [primitives])
                drawn.set(primitive.id, { ...primitive });
        },
        update: (primitive: Primitive) => void drawn.set(primitive.id, { ...primitive }),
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

const stubMapper = {
    type: "line",
    map: () => [
        path({
            id: "path",
            geometry: { positions: [0, 0, 0, 1, 1, 0] },
            style: { strokeColor: [0, 0, 0, 255], strokeWidth: 1 },
        }),
    ],
} satisfies ElementMapper;

const line = (objectId: string) =>
    Line.create({ positions: [0, 0, 1, 1], meta: { objectId, source: "feed" } });

const group = (key: string, ...members: string[]): ObjectGroup => ({
    id: `id-${key}`,
    key,
    name: key,
    locked: false,
    retired: false,
    members: new Set(members),
});

/** The filter value of the path the mapper drew for `element`. */
const filterOf = (element: Element) =>
    [...drawn.entries()].find(
        ([id]) => codec.decode(id)?.object.key === element.key && !id.includes("raw-"),
    )?.[1].filter;

const cleanups: (() => void)[] = [];

afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    drawn.clear();
    useFilterPanelStore.setState(useFilterPanelStore.getInitialState(), true);
});

type Ingest = ReturnType<typeof _useIngestContext>;

function Pipeline({
    onRender,
}: {
    onRender: (ingest: Ingest, binding: SceneBindingContextValue) => void;
}) {
    onRender(_useIngestContext(), useSceneBinding());
    useInitializeElementPipeline();
    return null;
}

/**
 * Mounts the element pipeline under the app's own providers, `HiddenObjectGroupsProvider`
 * included, with source `feed` holding group `alpha` = {a}.
 */
function mount(...elements: Element[]) {
    cleanups.push(registerElementMapper(nativeOwner("opencop.test"), stubMapper));
    let binding!: SceneBindingContextValue;
    let seeded = false;
    render(
        <SceneBindingProvider>
            <Pipeline
                onRender={({ store, objectGroups }, current) => {
                    binding = current;
                    if (seeded) return;
                    seeded = true;
                    objectGroups.replace("feed", { revision: 1, groups: [group("alpha", "a")] });
                    store.add(elements);
                }}
            />
        </SceneBindingProvider>,
    );
    return { binding: () => binding };
}

describe("SceneBindingProvider hands the hidden Object Groups to the map", () => {
    it("adds the hidden group's filter to the sink it builds", () => {
        const { binding } = mount();
        expect(binding().sink.get().inclusion.filters).toEqual([]);

        act(() => useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-alpha"));

        expect(binding().sink.get().inclusion.filters).toHaveLength(1);
    });

    it("filters out a hidden group's member and no other", () => {
        const a = line("a");
        const b = line("b");
        mount(a, b);
        expect(filterOf(a)).toEqual([1]);

        act(() => useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-alpha"));

        expect(filterOf(a)).toEqual([-1]);
        expect(filterOf(b)).toEqual([1]);
    });
});
