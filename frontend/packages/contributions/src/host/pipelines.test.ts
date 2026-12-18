// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import { noop } from "lodash";
import type {
    ContributedPipeline,
    PipelineContribution,
    PipelineEnvironment,
    PipelineState,
} from "../pipeline.ts";
import { createContainment, nativeOwner, pluginOwner } from "../containment/index.ts";
import { createPipelineRegistry } from "./pipelines.ts";

function setup() {
    const log = { error: vi.fn(), warn: vi.fn() };
    const onFailure = vi.fn();
    const registry = createPipelineRegistry({ containment: createContainment({ log, onFailure }) });
    return { registry, onFailure };
}

const inert: ContributedPipeline = { initialize: noop, dispose: noop };
const pipeline = (
    id: string,
    create: PipelineContribution["create"] = () => inert,
): PipelineContribution => ({ id, create });

const STATE = {
    units: {},
    icons: { size: 1 },
    text: { size: 1 },
    view: { bounds: [0, 0, 1, 1], latitude: 0, zoom: 1 },
    historical: false,
} as unknown as PipelineState;

/** A sink that calls a subscriber's selector and listener once, as a state change would. */
const environment = {
    sink: {
        get: () => STATE,
        subscribe: (
            selector: { select(state: PipelineState): unknown },
            listener: (next: unknown, prev: unknown) => void,
        ) => {
            listener(selector.select(STATE), undefined);
            return noop;
        },
    },
    draft: { get: () => null, subscribe: () => noop },
} as unknown as PipelineEnvironment;

const boom = () => {
    throw new Error("boom");
};

describe("createPipelineRegistry", () => {
    it("holds a registration with its owner until it is removed", () => {
        const { registry } = setup();
        const listener = vi.fn();
        registry.subscribe(listener);

        const remove = registry.register(nativeOwner("opencop.things"), pipeline("things"));
        expect(registry.getEntries()).toEqual([
            expect.objectContaining({ ownerId: "opencop.things", pipeline: expect.anything() }),
        ]);

        remove();
        expect(registry.getEntries()).toEqual([]);
        expect(listener).toHaveBeenCalledTimes(2);
    });

    it("refuses an id another owner holds, naming the holder", () => {
        const { registry } = setup();
        registry.register(nativeOwner("opencop.things"), pipeline("things"));

        expect(() => registry.register(nativeOwner("opencop.things"), pipeline("things"))).toThrow(
            /"opencop.things:things" is already held by "opencop.things"/,
        );
        expect(registry.getEntries()).toHaveLength(1);
    });

    it("contains a throwing create: the host gets a pipeline that does nothing", () => {
        const { registry, onFailure } = setup();
        registry.register(pluginOwner("acme.things"), pipeline("things", boom));
        const [{ pipeline: contained }] = registry.getEntries();

        const created = contained.create(environment);

        expect(onFailure).toHaveBeenCalledWith(
            expect.objectContaining({
                contribution: "pipeline/acme.things:things",
                phase: "create",
            }),
            expect.any(Error),
        );
        expect(() => (created.initialize(), created.dispose())).not.toThrow();
    });

    it("contains a create that returns an object without members", () => {
        const { registry, onFailure } = setup();
        registry.register(
            nativeOwner("opencop.things"),
            pipeline("things", () => ({}) as ContributedPipeline),
        );
        const [{ pipeline: contained }] = registry.getEntries();

        const created = contained.create(environment);

        expect(() => (created.initialize(), created.dispose())).not.toThrow();
        expect(onFailure.mock.calls.map(([origin]) => origin.phase)).toEqual([
            "initialize",
            "dispose",
        ]);
    });

    it.each(["initialize", "dispose"] as const)("contains a throwing %s", (phase) => {
        const { registry, onFailure } = setup();
        registry.register(
            nativeOwner("opencop.things"),
            pipeline("things", () => ({ ...inert, [phase]: boom })),
        );
        const [{ pipeline: contained }] = registry.getEntries();

        expect(() => contained.create(environment)[phase]()).not.toThrow();
        expect(onFailure).toHaveBeenCalledWith(
            expect.objectContaining({ phase }),
            expect.any(Error),
        );
    });

    it("contains a throwing selector and listener on the sink", () => {
        const { registry, onFailure } = setup();
        registry.register(
            nativeOwner("opencop.things"),
            pipeline("things", ({ sink }) => ({
                ...inert,
                initialize: () => {
                    sink.subscribe({ select: boom }, noop);
                    sink.subscribe({ select: () => 1 }, boom);
                },
            })),
        );
        const [{ pipeline: contained }] = registry.getEntries();

        expect(() => contained.create(environment).initialize()).not.toThrow();
        expect(onFailure.mock.calls.map(([origin]) => origin.phase)).toEqual([
            "select",
            "listener",
        ]);
    });
});
