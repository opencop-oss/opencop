// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it } from "vitest";
import { SESSION_STORE_ID } from "@opencop/tools";
import { noop } from "lodash";
import { codec, heldSource, type Primitive, type Scene } from "@opencop/scene";
import { SessionPipeline } from "./SessionPipeline";
import type { SessionObject, SessionStore } from "./SessionStore";

/** A session store whose one object the test sets, emitting as the real one does. */
function sessionStore() {
    const held = heldSource<SessionObject>(SESSION_STORE_ID);
    const store: SessionStore = { ...held, connect: () => noop };
    const set = (next: Omit<SessionObject, "key"> | null) =>
        held.set(next && { key: "current", ...next });
    return { store, set };
}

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

const pipelines: SessionPipeline[] = [];

function setup() {
    const { store, set } = sessionStore();
    const { scene, drawn } = fakeScene();
    const pipeline = new SessionPipeline({ scene, store });
    pipeline.initialize();
    pipelines.push(pipeline);
    return { pipeline, set, drawn };
}

afterEach(() => {
    pipelines.splice(0).forEach((pipeline) => pipeline.dispose());
});

describe("SessionPipeline", () => {
    it("draws the construction path dashed, at ground level", () => {
        const { set, drawn } = setup();

        set({ construction: [0, 0, 1, 1] });

        expect([...drawn.values()]).toEqual([
            {
                id: codec.encode({
                    object: { type: SESSION_STORE_ID, key: "current" },
                    nanoid: "construction",
                }),
                geometry: { type: "path", positions: [0, 0, 0, 1, 1, 0] },
                style: {
                    type: "path",
                    strokeColor: [123, 116, 116, 255],
                    strokeWidth: 3,
                    strokeDash: [3, 3],
                },
            },
        ]);
    });

    it("erases what it drew when the path goes", () => {
        const { set, drawn } = setup();
        set({ construction: [0, 0, 1, 1] });

        set(null);

        expect(drawn.size).toBe(0);
    });

    it("leaves what it drew when disposed", () => {
        const { pipeline, set, drawn } = setup();
        set({ construction: [0, 0, 1, 1] });
        const before = new Map(drawn);

        pipeline.dispose();
        set(null);

        expect(drawn).toEqual(before);
    });
});
