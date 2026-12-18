// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { act, API_BASE, HttpResponse, http, renderHook, server, waitFor } from "~/test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Element, getElementKey, IconStyle, PointGeometry } from "@opencop/elements";
import type { MyLayerInfo } from "@opencop/api";
import { dataSourceQueries } from "~/features/data-sources/data-sources.queries";
import { layerQueries } from "~/features/layers/layers.queries";
import { useAreaSelectionStore } from "./area-selection.store";
import { BULK_REQUEST_BATCH_SIZE } from "./settle-in-batches.util";
import { useSelectionEditability } from "./use-selection-editability.hook";
import { useBulkSendToSource } from "./use-bulk-send-to-source.hook";

const mockShowToast = vi.fn();

vi.mock("~/features/notifications/use-toast.hook", () => ({
    useToast: () => ({ showToast: mockShowToast }),
}));

const PUSH = `${API_BASE}/connections/:sourceId/events/push`;
const TARGET = { serverId: "source-target", serverName: "Target Source" };

/** `element`'s default `source`, a layer the user owns in `renderBulkSend`. */
const OWNED_LAYER = "layer-1";
const OWNED_LAYERS: MyLayerInfo[] = [
    {
        layerId: OWNED_LAYER,
        layerName: "Layer 1",
        role: "OWNER",
        accessScope: "PRIVATE",
        defaultVisible: true,
    },
];

function element(objectId: string, source = OWNED_LAYER): Element {
    return new Element({
        type: "symbol",
        objectId,
        source,
        displayName: objectId,
        geometry: new PointGeometry([1, 2]),
        style: new IconStyle({ size: 1, angle: 0 }),
    });
}

interface PushCall {
    sourceId: string;
    features: { properties: { opencop: { source: string; objectId: string } } }[];
}

const accepted = () => new HttpResponse(null, { status: 202 });
const declined = () =>
    HttpResponse.json(
        { code: "INVALID_OUTBOUND_MAPPING", message: "expected a SYMBOL geometry" },
        { status: 400 },
    );

/** Records every push request, answering each with `respond`. */
function capturePushes(respond: (call: PushCall) => Response | Promise<Response> = accepted) {
    const calls: PushCall[] = [];
    server.use(
        http.post(PUSH, async ({ request, params }) => {
            const body = (await request.json()) as { features: PushCall["features"] };
            const call = { sourceId: String(params.sourceId), features: body.features };
            calls.push(call);
            return respond(call);
        }),
    );
    return calls;
}

/** A source whose mapper declines any feature whose object id starts with "bad". */
const declinesBad = (call: PushCall) =>
    call.features.some((f) => f.properties.opencop.objectId.startsWith("bad"))
        ? declined()
        : accepted();

/** Mounts the hook with the editability of `elements` passed in. */
function useBulkSendWithAccess(elements: Element[]) {
    return useBulkSendToSource(elements, useSelectionEditability(elements));
}

function renderBulkSend(elements: Element[], myLayers: MyLayerInfo[] = OWNED_LAYERS) {
    return renderHook(() => useBulkSendWithAccess(elements), {
        queryData: {
            [JSON.stringify(layerQueries.myList().queryKey)]: myLayers,
            [JSON.stringify(dataSourceQueries.myList().queryKey)]: [],
        },
    });
}

function select(...elements: Element[]) {
    act(() => {
        useAreaSelectionStore.getState().select(elements, []);
    });
}

const checkedKeys = () => [...useAreaSelectionStore.getState().checkedKeys];

describe("useBulkSendToSource", () => {
    beforeEach(() => {
        mockShowToast.mockReset();
        act(() => {
            useAreaSelectionStore.getState().clear();
        });
    });

    it("sends every checked element in one request, retargeted to the destination", async () => {
        const calls = capturePushes();
        const elements = [element("obj-1"), element("obj-2"), element("obj-3")];
        select(...elements);

        const { result } = renderBulkSend(elements);
        await act(async () => {
            await result.current.sendSelected(TARGET);
        });

        expect(calls).toHaveLength(1);
        expect(calls[0].sourceId).toBe(TARGET.serverId);
        expect(calls[0].features.map((f) => f.properties.opencop.objectId)).toEqual([
            "obj-1",
            "obj-2",
            "obj-3",
        ]);
        expect(
            calls[0].features.every((f) => f.properties.opencop.source === TARGET.serverId),
        ).toBe(true);
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.objectContaining({
                type: "success",
                title: "Sent to Target Source",
                description: "Sent 3 items.",
            }),
        );
    });

    it("unchecks what was sent and leaves the originals in the selection", async () => {
        capturePushes();
        const elements = [element("obj-1"), element("obj-2")];
        select(...elements);

        const { result } = renderBulkSend(elements);
        await act(async () => {
            await result.current.sendSelected(TARGET);
        });

        expect(checkedKeys()).toEqual([]);
        expect(useAreaSelectionStore.getState().elements).toHaveLength(2);
    });

    it("splits a large selection into requests of at most 100 features", async () => {
        const calls = capturePushes();
        const elements = Array.from({ length: 250 }, (_, i) => element(`obj-${i}`));
        select(...elements);

        const { result } = renderBulkSend(elements);
        await act(async () => {
            await result.current.sendSelected(TARGET);
        });

        expect(calls.map((c) => c.features.length)).toEqual([100, 100, 50]);
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.objectContaining({ description: "Sent 250 items." }),
        );
    });

    it("retries a batch one feature at a time when the mapper declines one, sending the rest", async () => {
        const calls = capturePushes(declinesBad);
        const elements = [element("obj-1"), element("bad-2"), element("obj-3")];
        select(...elements);

        const { result } = renderBulkSend(elements);
        await act(async () => {
            await result.current.sendSelected(TARGET);
        });

        // One batch of three, then one request per feature.
        expect(calls.map((c) => c.features.length)).toEqual([3, 1, 1, 1]);
        expect(checkedKeys()).toEqual([elements[1].key]);
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.objectContaining({
                type: "error",
                title: "Some items were not sent",
                description:
                    "Sent 2 items. 1 item can't be represented by this data source. Items that weren't sent stay selected.",
            }),
        );
    });

    it("does not retry a lone feature the mapper declines", async () => {
        const calls = capturePushes(declined);
        const elements = [element("bad-1")];
        select(...elements);

        const { result } = renderBulkSend(elements);
        await act(async () => {
            await result.current.sendSelected(TARGET);
        });

        expect(calls).toHaveLength(1);
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.objectContaining({ type: "error", title: "Send failed" }),
        );
    });

    it("reports a total failure and leaves everything checked when every feature is declined", async () => {
        capturePushes(declined);
        const elements = [element("bad-1"), element("bad-2")];
        select(...elements);

        const { result } = renderBulkSend(elements);
        await act(async () => {
            await result.current.sendSelected(TARGET);
        });

        expect(checkedKeys()).toHaveLength(2);
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.objectContaining({
                type: "error",
                title: "Send failed",
                description: "2 items can't be represented by this data source.",
            }),
        );
    });

    it("does not retry any other failure, since the source may already have received the batch", async () => {
        const calls = capturePushes(() =>
            HttpResponse.json(
                { code: "INTERNAL", message: "Failed to push on source." },
                { status: 500 },
            ),
        );
        const elements = [element("obj-1"), element("obj-2")];
        select(...elements);

        const { result } = renderBulkSend(elements);
        await act(async () => {
            await result.current.sendSelected(TARGET);
        });

        expect(calls).toHaveLength(1);
        expect(checkedKeys()).toHaveLength(2);
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.objectContaining({
                type: "error",
                title: "Send failed",
                description: "2 items failed to send.",
            }),
        );
    });

    it("confines a decline to the batch it is in", async () => {
        const calls = capturePushes(declinesBad);
        const good = Array.from({ length: 100 }, (_, i) => element(`obj-${i}`));
        const mixed = [element("bad-x"), element("obj-y")];
        select(...good, ...mixed);

        const { result } = renderBulkSend([...good, ...mixed]);
        await act(async () => {
            await result.current.sendSelected(TARGET);
        });

        // The first batch of 100 is accepted whole; only the second batch is split.
        expect(calls.map((c) => c.features.length)).toEqual([100, 2, 1, 1]);
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.objectContaining({
                description:
                    "Sent 101 items. 1 item can't be represented by this data source. Items that weren't sent stay selected.",
            }),
        );
    });

    it('sends nothing and resolves "skipped" when nothing is checked', async () => {
        const calls = capturePushes();

        const { result } = renderBulkSend([]);
        let outcome: Awaited<ReturnType<typeof result.current.sendSelected>> | undefined;
        await act(async () => {
            outcome = await result.current.sendSelected(TARGET);
        });

        expect(outcome).toBe("skipped");
        expect(calls).toHaveLength(0);
        expect(mockShowToast).not.toHaveBeenCalled();
    });

    it('resolves "busy" for a second call made while a send is still running', async () => {
        const calls = capturePushes(async () => {
            await new Promise((resolve) => setTimeout(resolve, 5));
            return accepted();
        });
        const elements = [element("obj-1"), element("obj-2")];
        select(...elements);

        const { result } = renderBulkSend(elements);
        // Both calls run before React re-renders, so only a synchronous guard can stop the second.
        let outcomes: string[] = [];
        await act(async () => {
            outcomes = await Promise.all([
                result.current.sendSelected(TARGET),
                result.current.sendSelected(TARGET),
            ]);
        });

        expect(outcomes).toEqual(["ran", "busy"]);
        expect(calls).toHaveLength(1);
        expect(mockShowToast).toHaveBeenCalledTimes(1);
    });

    it('sends nothing and resolves "skipped" while any checked element is read-only', async () => {
        const calls = capturePushes();
        const elements = [element("obj-1"), element("obj-2", "somebody-elses-layer")];
        select(...elements);

        const { result } = renderBulkSend(elements);
        expect(result.current.blockedElements.map((e) => e.objectId)).toEqual(["obj-2"]);
        let outcome: Awaited<ReturnType<typeof result.current.sendSelected>> | undefined;
        await act(async () => {
            outcome = await result.current.sendSelected(TARGET);
        });

        expect(outcome).toBe("skipped");
        expect(calls).toHaveLength(0);
        expect(checkedKeys()).toHaveLength(2);
    });

    it("stops after the destination refuses a batch, leaving everything checked", async () => {
        // A revoked role or a nonexistent destination refuses every batch the same way.
        const calls = capturePushes(() =>
            HttpResponse.json({ message: "Insufficient permissions" }, { status: 403 }),
        );
        const elements = Array.from({ length: 205 }, (_, i) => element(`obj-${i}`));
        select(...elements);

        const { result } = renderBulkSend(elements);
        await act(async () => {
            await result.current.sendSelected(TARGET);
        });

        // The first batch of 100 is refused; the other 105 are never sent.
        expect(calls.map((c) => c.features.length)).toEqual([100]);
        expect(checkedKeys()).toHaveLength(205);
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.objectContaining({
                type: "error",
                title: "Send failed",
                description: "205 items failed to send. You can't send to this data source.",
            }),
        );
    });

    it("says the data source is unavailable, without the server's text, when no connection can take the push", async () => {
        // The backend's own message names the source by id, so it is not shown.
        const calls = capturePushes(() =>
            HttpResponse.json(
                { message: "No routable Connect instance available for source 0f3c" },
                { status: 503 },
            ),
        );
        const elements = Array.from({ length: 205 }, (_, i) => element(`obj-${i}`));
        select(...elements);

        const { result } = renderBulkSend(elements);
        await act(async () => {
            await result.current.sendSelected(TARGET);
        });

        expect(calls.map((c) => c.features.length)).toEqual([100]);
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.objectContaining({
                type: "error",
                title: "Send failed",
                description:
                    "205 items failed to send. The data source is unavailable right now, so nothing can be sent to it.",
            }),
        );
    });

    it("gives the reason as well when a refusal follows a batch that was sent", async () => {
        let requests = 0;
        const calls = capturePushes(() => {
            requests += 1;
            return requests === 1 ? accepted() : HttpResponse.json({}, { status: 403 });
        });
        const elements = Array.from({ length: 205 }, (_, i) => element(`obj-${i}`));
        select(...elements);

        const { result } = renderBulkSend(elements);
        await act(async () => {
            await result.current.sendSelected(TARGET);
        });

        // The second batch is refused, so the third is never sent.
        expect(calls.map((c) => c.features.length)).toEqual([100, 100]);
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.objectContaining({
                type: "error",
                title: "Some items were not sent",
                description:
                    "Sent 100 items. 105 items failed to send. You can't send to this data source. Items that weren't sent stay selected.",
            }),
        );
    });

    it("reports a refusal that arrives while a declined batch is retried one feature at a time", async () => {
        // The mapper declines the batch, then the destination refuses each single feature.
        const calls = capturePushes((call) =>
            call.features.length > 1 ? declined() : HttpResponse.json({}, { status: 403 }),
        );
        const elements = [element("obj-1"), element("obj-2")];
        select(...elements);

        const { result } = renderBulkSend(elements);
        await act(async () => {
            await result.current.sendSelected(TARGET);
        });

        expect(calls.map((c) => c.features.length)).toEqual([2, 1, 1]);
        expect(checkedKeys()).toHaveLength(2);
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.objectContaining({
                type: "error",
                title: "Send failed",
                description: "2 items failed to send. You can't send to this data source.",
            }),
        );
    });

    it("stops retrying a declined batch one feature at a time once the destination refuses", async () => {
        const calls = capturePushes((call) =>
            call.features.length > 1 ? declined() : HttpResponse.json({}, { status: 403 }),
        );
        const elements = Array.from({ length: 20 }, (_, i) => element(`obj-${i}`));
        select(...elements);

        const { result } = renderBulkSend(elements);
        await act(async () => {
            await result.current.sendSelected(TARGET);
        });

        // The wave that was already in flight meets the refusal; the waves after it are not sent.
        expect(calls.map((c) => c.features.length)).toEqual([
            20,
            ...Array(BULK_REQUEST_BATCH_SIZE).fill(1),
        ]);
        expect(checkedKeys()).toHaveLength(20);
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.objectContaining({
                type: "error",
                title: "Send failed",
                description: "20 items failed to send. You can't send to this data source.",
            }),
        );
    });

    it("keeps sending later batches after a failure that is not a refusal", async () => {
        // A 500 can come from one element the backend can't encode, not from the destination.
        let requests = 0;
        const calls = capturePushes(() => {
            requests += 1;
            return requests === 1
                ? HttpResponse.json(
                      { code: "INTERNAL_ERROR", message: "Something went wrong." },
                      { status: 500 },
                  )
                : accepted();
        });
        const elements = Array.from({ length: 205 }, (_, i) => element(`obj-${i}`));
        select(...elements);

        const { result } = renderBulkSend(elements);
        await act(async () => {
            await result.current.sendSelected(TARGET);
        });

        expect(calls.map((c) => c.features.length)).toEqual([100, 100, 5]);
        expect(new Set(checkedKeys())).toEqual(new Set(elements.slice(0, 100).map(getElementKey)));
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.objectContaining({
                type: "error",
                title: "Some items were not sent",
                description:
                    "Sent 105 items. 100 items failed to send. Items that weren't sent stay selected.",
            }),
        );
    });

    it("sends nothing until permissions have loaded", async () => {
        const calls = capturePushes();
        server.use(
            http.get(`${API_BASE}/me/layers`, () => new Promise<never>(() => {})),
            http.get(`${API_BASE}/me/sources`, () => new Promise<never>(() => {})),
        );
        const elements = [element("obj-1")];
        select(...elements);

        const { result } = renderHook(() => useBulkSendWithAccess(elements));
        let outcome: Awaited<ReturnType<typeof result.current.sendSelected>> | undefined;
        await act(async () => {
            outcome = await result.current.sendSelected(TARGET);
        });

        expect(outcome).toBe("skipped");
        expect(calls).toHaveLength(0);
    });

    it("leaves a replacement selection ticked when a send finishes after the selection was replaced", async () => {
        let releaseSecondBatch: () => void = () => {};
        const secondBatchGate = new Promise<void>((resolve) => {
            releaseSecondBatch = resolve;
        });
        let requests = 0;
        capturePushes(async () => {
            requests += 1;
            if (requests === 2) await secondBatchGate;
            return accepted();
        });
        const elements = Array.from({ length: 101 }, (_, i) => element(`obj-${i}`));
        select(...elements);

        const { result } = renderBulkSend(elements);
        let sending: Promise<unknown> = Promise.resolve();
        act(() => {
            sending = result.current.sendSelected(TARGET);
        });
        // The first batch of 100 is accepted; the second is held open.
        await waitFor(() => expect(requests).toBe(2));

        // A new lasso over the same objects: the same keys, a new boundary.
        act(() => {
            useAreaSelectionStore.getState().clear();
            useAreaSelectionStore.getState().select(elements, [[0, 0]]);
        });
        await act(async () => {
            releaseSecondBatch();
            await sending;
        });

        expect(new Set(checkedKeys())).toEqual(new Set(elements.map(getElementKey)));
    });
});
