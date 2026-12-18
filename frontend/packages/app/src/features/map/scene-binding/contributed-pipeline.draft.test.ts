// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import Logger from "js-logger";
import { noop } from "lodash";
import { PolygonGeometry, type DraftObject } from "@opencop/elements";
import { codec, path, type Primitive, type SceneWriter } from "@opencop/scene";
import { draftPipeline, type PipelineSink, type PipelineState } from "@opencop/contributions";
import { createSequentialGrammar } from "@opencop/tools";

import { pluginOwner } from "~/features/contributions/contribution-guard";

import type { Session } from "~/features/map/interaction-runtime/session/session";
import { resetInteractionForTest, setSessionForTest } from "~/test/interaction";
import { mountContributedPipeline } from "./contributed-pipeline";
import { getTool } from "~/test/registries";
import { testHost } from "~/test/host";
import { testRuntime } from "~/test/host";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";

/** The runtime this test runs on: its own, fresh per test. */
let rt: InteractionRuntime;
beforeEach(() => {
    rt = testRuntime();
});

/**
 * A plugin whose tool's product is never saved: it registers a draft pipeline and points its
 * tool at it, and the host draws the session's draft through that pipeline — the path lasso and
 * measure take.
 */
const OWNER = pluginOwner("acme.ruler");
const STORED_PIPELINE = "acme.ruler:ruler";
const STORED_TOOL = "acme.ruler:rulerTool";

const noSink: PipelineSink = {
    get: () =>
        ({
            units: { measurement: "METRIC" },
            icons: {},
            text: { size: 1 },
            view: {},
            historical: false,
        }) as unknown as PipelineState,
    subscribe: () => noop,
};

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

const outline = (draft: DraftObject): Primitive[] => [
    path({
        id: "outline",
        geometry: { positions: [...(draft.geometry.getAllPos() as number[])] },
        style: { strokeColor: [0, 0, 0, 255], strokeWidth: 1 },
    }),
];

const ruler = (): DraftObject => ({
    key: "draft",
    type: "acme.ruler:ruler",
    geometry: new PolygonGeometry([0, 0, 1, 1], 2),
});

function drawing(draft: DraftObject): Session {
    return {
        kind: "draw",
        descriptorId: STORED_TOOL,
        epoch: 1,
        params: {},
        custody: false,
        locked: 1,
        draft: { object: draft, placed: true },
    } as Session;
}

const stops: (() => void)[] = [];

afterEach(() => {
    stops.splice(0).forEach((stop) => stop());
    resetInteractionForTest();
    vi.restoreAllMocks();
});

/** Installs the fixture plugin's tool and draft pipeline, and mounts the pipeline as the host does. */
function install(map: (draft: DraftObject) => Primitive[]) {
    const context = testHost().contextFor(OWNER);
    stops.push(context.registerPipeline(draftPipeline({ id: "ruler", map })));
    stops.push(
        context.registerTool({
            id: "rulerTool",
            produces: { store: "ruler" },
            draw: { grammar: createSequentialGrammar({ min: 2, create: ruler }) },
        }),
    );
    const { pipeline } = testHost()
        .registries.pipelines.getEntries()
        .find((entry) => entry.pipeline.id === STORED_PIPELINE)!;
    const { scene, drawn } = recordingScene();
    stops.unshift(mountContributedPipeline(rt, scene, noSink, pipeline, getTool));
    return drawn;
}

describe("a plugin's draft pipeline", () => {
    it("draws its tool's draft while the session holds it, and erases it when the session ends", () => {
        const drawn = install(outline);

        setSessionForTest(drawing(ruler()));

        expect([...drawn.keys()].map((id) => codec.decode(id)!.object)).toEqual([
            { type: STORED_PIPELINE, key: "draft" },
        ]);

        resetInteractionForTest();

        expect(drawn.size).toBe(0);
    });

    it("contains a throwing map: it costs that pipeline's drawing, not the session", () => {
        const errors = vi.spyOn(Logger.get("plugins"), "error").mockImplementation(noop);
        const drawn = install(() => {
            throw new Error("map broke");
        });

        expect(() => setSessionForTest(drawing(ruler()))).not.toThrow();

        expect(drawn.size).toBe(0);
        expect(errors).toHaveBeenCalled();
    });
});
