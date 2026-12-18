// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { API_BASE, HttpResponse, http, renderHook, server } from "~/test";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetLatestGeojson = vi.fn();

vi.mock("./use-event-details.hook", () => ({
    useEventDetails: () => ({ getLatestGeojson: mockGetLatestGeojson }),
}));

import { useEventPush } from "./use-event-push.hook";

const PUSH = `${API_BASE}/connections/:sourceId/events/push`;

function makeGeojson() {
    return {
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [1, 2] as [number, number] },
        properties: {
            opencop: {
                id: "rev-1",
                objectId: "event-1",
                displayName: "Original Name",
                source: "layer-1",
                element: { type: "point" },
                timestampz: { start: 10, time: 15, stale: 25 },
                attributes: {},
            },
        },
    };
}

interface PushCall {
    sourceId: string;
    body: { type: string; features: ReturnType<typeof makeGeojson>[] };
}

/** Records every push request, answering each with `respond`. */
function capturePushes(respond: () => Response = () => new HttpResponse(null, { status: 202 })) {
    const calls: PushCall[] = [];
    server.use(
        http.post(PUSH, async ({ request, params }) => {
            calls.push({
                sourceId: String(params.sourceId),
                body: (await request.json()) as PushCall["body"],
            });
            return respond();
        }),
    );
    return calls;
}

describe("useEventPush", () => {
    beforeEach(() => {
        mockGetLatestGeojson.mockReset();
        mockGetLatestGeojson.mockReturnValue(makeGeojson());
    });

    it("pushes the event as a one-feature collection re-sourced to the destination", async () => {
        const calls = capturePushes();
        const { result } = renderHook(() => useEventPush());

        await expect(result.current("source-target")).resolves.toBeUndefined();

        expect(calls).toHaveLength(1);
        expect(calls[0].sourceId).toBe("source-target");
        expect(calls[0].body.type).toBe("FeatureCollection");
        expect(calls[0].body.features).toHaveLength(1);
        expect(calls[0].body.features[0].properties.opencop).toMatchObject({
            objectId: "event-1",
            source: "source-target",
        });
    });

    it("rejects without a request when there are no changes to save", async () => {
        const calls = capturePushes();
        mockGetLatestGeojson.mockReturnValue(undefined);
        const { result } = renderHook(() => useEventPush());

        await expect(result.current("source-target")).rejects.toThrow("No changes to save");

        expect(calls).toHaveLength(0);
    });

    it("rejects when the data source refuses the push", async () => {
        capturePushes(() => new HttpResponse(null, { status: 403 }));
        const { result } = renderHook(() => useEventPush());

        await expect(result.current("source-target")).rejects.toMatchObject({ status: 403 });
    });
});
