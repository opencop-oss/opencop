// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { noop } from "lodash";
import { QueryClient } from "@tanstack/react-query";
import type {
    PipelineDraft,
    PipelineEnvironment,
    PipelineSink,
    PipelineState,
} from "@opencop/contributions";
import type { SceneWriter } from "@opencop/scene";
import { watchboxPipeline } from "./watchbox-pipeline-contribution";
import { createWatchboxPanelStore } from "./watchbox-panel.store";
import { watchboxQueries } from "./watchbox.queries";

const scene: SceneWriter = { add: noop, update: noop, remove: noop, get: () => undefined };
const sink: PipelineSink = {
    get: () => ({ historical: false }) as PipelineState,
    subscribe: () => noop,
};
const noDraft: PipelineDraft = { get: () => null, subscribe: () => noop };

/** How many observers follow the watchbox list query on `client`. */
const listObservers = (client: QueryClient) =>
    client
        .getQueryCache()
        .find({ queryKey: watchboxQueries.watchboxes().queryKey })
        ?.getObserversCount() ?? 0;

function create(environment: Partial<PipelineEnvironment> = {}) {
    const client = new QueryClient();
    const pipeline = watchboxPipeline(client, createWatchboxPanelStore()).create({
        id: "opencop.watchbox:watchboxes",
        scene,
        sink,
        draft: noDraft,
        ...environment,
    });
    return { client, pipeline };
}

describe("watchboxPipeline", () => {
    it("follows the watchbox list query while initialized, and stops on dispose", () => {
        const { client, pipeline } = create();

        pipeline.initialize();
        expect(listObservers(client)).toBe(1);

        pipeline.dispose();
        expect(listObservers(client)).toBe(0);
    });

    it("stops following the list query when initialize threw part-way", () => {
        const { client, pipeline } = create({
            draft: {
                get: () => null,
                subscribe: () => {
                    throw new Error("boom");
                },
            },
        });
        expect(() => pipeline.initialize()).toThrow("boom");
        expect(listObservers(client)).toBe(1);

        pipeline.dispose();

        expect(listObservers(client)).toBe(0);
    });

    it("stops following the list query when an earlier undo step throws", () => {
        const { client, pipeline } = create({
            draft: {
                get: () => null,
                subscribe: () => () => {
                    throw new Error("boom");
                },
            },
        });
        pipeline.initialize();

        expect(() => pipeline.dispose()).toThrow(AggregateError);
        expect(listObservers(client)).toBe(0);
    });
});
