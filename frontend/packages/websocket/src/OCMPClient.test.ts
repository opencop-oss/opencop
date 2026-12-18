// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SocketMessage, objectgroup } from "@opencop/proto";
import Logger from "js-logger";
import pako from "pako";
import { isTerminalClose, OCMPClient, SESSION_ENDED } from "./OCMPClient";
import type { WebsocketTransport, WebsocketTransportBuilder } from "./WebsocketTransport";

/**
 * A transport that does exactly what {@link WebsocketTransport} promises and nothing more.
 *
 * It never queues, never reconnects, and never decides an ordering — those belong to the real
 * transport, and the adapter's conformance to them is covered by `WebsocketTsTransport.test.ts`.
 * Tests here drive the client by emitting the events a connection would.
 */
class MockWebsocketTransport implements WebsocketTransport {
    private opened = false;
    private closed = false;
    private connecting = true;

    /** Frames that reached the wire, in order. */
    readonly sent: Array<string | ArrayBufferLike | Blob | ArrayBufferView> = [];
    closeCalls = 0;

    private readonly listeners: MockWebsocketTransportBuilder;

    constructor(listeners: MockWebsocketTransportBuilder) {
        this.listeners = listeners;
    }

    send(data: string | ArrayBufferLike | Blob | ArrayBufferView): void {
        if (!this.opened) return;
        this.sent.push(data);
    }

    close(): void {
        this.closeCalls++;
        this.connecting = false;
        this.opened = false;
        this.closed = true;
    }

    isOpen(): boolean {
        return this.opened;
    }

    isClosed(): boolean {
        return this.closed;
    }

    isConnecting(): boolean {
        return this.connecting;
    }

    emitOpen(): void {
        this.connecting = false;
        this.closed = false;
        this.opened = true;
        this.listeners.openListeners.forEach((listener) => listener());
    }

    emitReconnect(): void {
        this.listeners.reconnectListeners.forEach((listener) => listener());
    }

    emitClose(code: number): CloseEvent {
        this.connecting = false;
        this.opened = false;
        this.closed = true;
        const event = new CloseEvent("close", { code });
        this.listeners.closeListeners.forEach((listener) => listener(event));
        return event;
    }

    emitMessage(message: SocketMessage.$Properties): void {
        this.emitRawMessage(SocketMessage.encode(SocketMessage.create(message)).finish());
    }

    emitRawMessage(data: Uint8Array): void {
        const event = new MessageEvent("message", {
            data: new Blob([new Uint8Array(data).buffer]),
        });
        this.listeners.messageListeners.forEach((listener) => listener(event));
    }

    /** Forgets earlier frames, so an assertion can speak about one connection. */
    clearSent(): void {
        this.sent.length = 0;
    }

    decodeSentFrames(): SocketMessage[] {
        return this.sent.map((data) => SocketMessage.decode(data as Uint8Array));
    }
}

class MockWebsocketTransportBuilder implements WebsocketTransportBuilder {
    static instance?: MockWebsocketTransport;

    readonly openListeners: (() => void)[] = [];
    readonly reconnectListeners: (() => void)[] = [];
    readonly closeListeners: ((event: CloseEvent) => void)[] = [];
    readonly messageListeners: ((event: MessageEvent) => void)[] = [];

    withBackoff(): this {
        return this;
    }
    onOpen(listener: () => void): this {
        this.openListeners.push(listener);
        return this;
    }
    onClose(listener: (event: CloseEvent) => void): this {
        this.closeListeners.push(listener);
        return this;
    }
    onError(): this {
        return this;
    }
    onRetry(): this {
        return this;
    }
    onReconnect(listener: () => void): this {
        this.reconnectListeners.push(listener);
        return this;
    }
    onMessage(listener: (event: MessageEvent) => void): this {
        this.messageListeners.push(listener);
        return this;
    }
    build(): WebsocketTransport {
        MockWebsocketTransportBuilder.instance = new MockWebsocketTransport(this);
        return MockWebsocketTransportBuilder.instance;
    }
}

/** Clients built during a test, so teardown can stop the heartbeat each one starts on open. */
const activeClients: OCMPClient[] = [];

afterEach(() => {
    activeClients.splice(0).forEach((client) => client.disconnect());
    vi.restoreAllMocks();
});

/** Builds a client on the mock transport and hands back both. */
function createClient(options: Omit<ConstructorParameters<typeof OCMPClient>[1], "builder"> = {}): {
    client: OCMPClient;
    ws: MockWebsocketTransport;
} {
    const client = new OCMPClient("ws://localhost/socket", {
        ...options,
        builder: MockWebsocketTransportBuilder,
    });
    activeClients.push(client);
    return { client, ws: MockWebsocketTransportBuilder.instance! };
}

function typedDestinations(frames: SocketMessage[]): Array<{ type: number; destination: string }> {
    return frames.map(({ type, destination }) => ({ type, destination }));
}

describe("isTerminalClose", () => {
    it.each([
        { code: 1000, expected: true },
        { code: SESSION_ENDED, expected: true },
        { code: 1006, expected: false },
        { code: 1011, expected: false },
        { code: 4403, expected: false },
    ])("returns $expected for close code $code", ({ code, expected }) => {
        expect(isTerminalClose(code)).toBe(expected);
    });
});

describe("OCMPClient subscription ownership", () => {
    it("shares one wire subscription among distinct local subscribers", async () => {
        const { client, ws } = createClient();
        ws.emitOpen();
        const firstHandler = vi.fn();
        const secondHandler = vi.fn();

        client.subscribe("/topic/events", firstHandler);
        client.subscribe("/topic/events", secondHandler);

        expect(ws.decodeSentFrames()).toMatchObject([
            {
                type: SocketMessage.Type.SUBSCRIBE,
                destination: "/topic/events",
            },
        ]);

        const payload = new Uint8Array([1, 2, 3]);
        ws.emitMessage({
            type: SocketMessage.Type.SEND,
            destination: "/topic/events",
            payload,
        });

        await vi.waitFor(() => {
            expect(firstHandler).toHaveBeenCalledOnce();
            expect(secondHandler).toHaveBeenCalledOnce();
        });
        expect(firstHandler).toHaveBeenCalledWith(payload, {});
        expect(secondHandler).toHaveBeenCalledWith(payload, {});
    });

    it("uses an ordered subscriber snapshot with shared decoded inputs", async () => {
        const { client, ws } = createClient();
        ws.emitOpen();
        const deliveryOrder: string[] = [];
        const firstInputs: Array<[Uint8Array, Record<string, string> | undefined]> = [];
        const removedInputs: Array<[Uint8Array, Record<string, string> | undefined]> = [];
        const addedHandler = vi.fn(() => deliveryOrder.push("added"));
        const removedHandler = vi.fn((payload: Uint8Array, headers?: Record<string, string>) => {
            removedInputs.push([payload, headers]);
            deliveryOrder.push("removed");
        });
        const firstHandler = vi.fn((payload: Uint8Array, headers?: Record<string, string>) => {
            firstInputs.push([payload, headers]);
            deliveryOrder.push("first");
            client.unsubscribe("/topic/events", removedHandler);
            client.subscribe("/topic/events", addedHandler);
        });
        client.subscribe("/topic/events", firstHandler);
        client.subscribe("/topic/events", removedHandler);

        ws.emitMessage({
            type: SocketMessage.Type.SEND,
            destination: "/topic/events",
            payload: new Uint8Array([1, 2, 3]),
            headers: { classification: "SECRET" },
        });

        await vi.waitFor(() => expect(removedHandler).toHaveBeenCalledOnce());
        expect(deliveryOrder).toEqual(["first", "removed"]);
        expect(addedHandler).not.toHaveBeenCalled();
        expect(firstInputs[0]?.[0]).toBe(removedInputs[0]?.[0]);
        expect(firstInputs[0]?.[1]).toBe(removedInputs[0]?.[1]);

        // A second frame is what shows the mutations landed rather than being discarded.
        ws.emitMessage({
            type: SocketMessage.Type.SEND,
            destination: "/topic/events",
            payload: new Uint8Array([4, 5, 6]),
        });

        await vi.waitFor(() => expect(addedHandler).toHaveBeenCalledOnce());
        expect(deliveryOrder).toEqual(["first", "removed", "first", "added"]);
        expect(removedHandler).toHaveBeenCalledOnce();
    });

    it("isolates a synchronous subscriber failure without logging payload-derived details", async () => {
        const { client, ws } = createClient();
        const failingHandler = vi.fn((payload: Readonly<Uint8Array>) => {
            throw new Error(new TextDecoder().decode(Uint8Array.from(payload)));
        });
        const laterHandler = vi.fn();
        const errorSpy = vi.spyOn(Logger.get("ws"), "error").mockImplementation(() => undefined);
        ws.emitOpen();
        client.subscribe("/topic/events", failingHandler);
        client.subscribe("/topic/events", laterHandler);

        ws.emitMessage({
            type: SocketMessage.Type.SEND,
            destination: "/topic/events",
            payload: new TextEncoder().encode("classified-payload"),
            headers: { classification: "SECRET" },
        });

        await vi.waitFor(() => expect(laterHandler).toHaveBeenCalledOnce());
        expect(errorSpy.mock.calls).toEqual([
            ["Subscriber failed for destination:", "/topic/events"],
        ]);
    });

    it("observes rejected subscriber promises without logging retained delivery data", async () => {
        const { client, ws } = createClient();
        const deliveryOrder: string[] = [];
        const errorSpy = vi.spyOn(Logger.get("ws"), "error").mockImplementation(() => undefined);
        ws.emitOpen();
        client.subscribe("/topic/events", () => {
            deliveryOrder.push("pending");
            return new Promise(() => undefined);
        });
        client.subscribe("/topic/events", (payload, headers) => {
            deliveryOrder.push("rejecting");
            return Promise.reject({ payload, headers });
        });
        client.subscribe("/topic/events", () => {
            deliveryOrder.push("later");
        });

        ws.emitMessage({
            type: SocketMessage.Type.SEND,
            destination: "/topic/events",
            payload: new TextEncoder().encode("classified-payload"),
            headers: { classification: "SECRET" },
        });

        await vi.waitFor(() => {
            expect(deliveryOrder).toEqual(["pending", "rejecting", "later"]);
            expect(errorSpy.mock.calls).toEqual([
                ["Subscriber failed for destination:", "/topic/events"],
            ]);
        });
    });

    it("observes a rejected subscriber thenable", async () => {
        const { client, ws } = createClient();
        const failure = new Error("thenable subscriber failed");
        const laterHandler = vi.fn();
        const errorSpy = vi.spyOn(Logger.get("ws"), "error").mockImplementation(() => undefined);
        ws.emitOpen();
        client.subscribe("/topic/events", () => ({
            then: (_resolve: unknown, reject: (reason: unknown) => void) => reject(failure),
        }));
        client.subscribe("/topic/events", laterHandler);

        ws.emitMessage({
            type: SocketMessage.Type.SEND,
            destination: "/topic/events",
            payload: new Uint8Array([1, 2, 3]),
        });

        await vi.waitFor(() => {
            expect(laterHandler).toHaveBeenCalledOnce();
            expect(errorSpy).toHaveBeenCalledWith(
                "Subscriber failed for destination:",
                "/topic/events",
            );
        });
    });

    it("discards an invalid protobuf frame and delivers a later frame on the same connection", async () => {
        const { client, ws } = createClient();
        const handler = vi.fn();
        const errorSpy = vi.spyOn(Logger.get("ws"), "error").mockImplementation(() => undefined);
        ws.emitOpen();
        client.subscribe("/topic/events", handler);

        ws.emitRawMessage(new Uint8Array([0x12, 0x05, 0x61]));
        ws.emitMessage({
            type: SocketMessage.Type.SEND,
            destination: "/topic/events",
            payload: new Uint8Array([1, 2, 3]),
        });

        await vi.waitFor(() => {
            expect(errorSpy).toHaveBeenCalledOnce();
            expect(handler).toHaveBeenCalledOnce();
        });
        expect(errorSpy).toHaveBeenCalledWith(
            "Failed to process inbound frame:",
            expect.any(Error),
        );
        expect(ws.decodeSentFrames()).toHaveLength(1);
    });

    it("discards invalid compressed payloads without logging frame contents", async () => {
        const { client, ws } = createClient();
        const handler = vi.fn();
        const errorSpy = vi.spyOn(Logger.get("ws"), "error").mockImplementation(() => undefined);
        ws.emitOpen();
        client.subscribe("/topic/events", handler);

        ws.emitMessage({
            type: SocketMessage.Type.SEND,
            destination: "/topic/events",
            payload: new Uint8Array([0xde, 0xad, 0xbe, 0xef]),
            headers: { classification: "SECRET" },
            compressed: true,
        });
        ws.emitMessage({
            type: SocketMessage.Type.SEND,
            destination: "/topic/events",
            payload: new Uint8Array([1, 2, 3]),
        });

        await vi.waitFor(() => {
            expect(errorSpy).toHaveBeenCalledOnce();
            expect(handler).toHaveBeenCalledOnce();
        });
        expect(errorSpy.mock.calls[0]).toEqual([
            "Failed to process inbound frame:",
            expect.anything(),
        ]);
        expect(errorSpy.mock.calls.flat().map(String).join(" ")).not.toContain("SECRET");
    });

    it("delivers a compressed Object Group snapshot decompressed, with its event headers", async () => {
        const { client, ws } = createClient();
        const handler = vi.fn();
        ws.emitOpen();
        client.subscribe("/topic/queue/event/source-1", handler);
        const snapshot = objectgroup.v1.ObjectGroupsSnapshot.encode({
            revision: 4,
            part: 0,
            last: true,
            groups: [{ id: "id-a", key: "a", name: "Alpha" }],
            memberships: [{ key: "a", members: [{ objectId: "obj-1" }] }],
        }).finish();
        const headers = { "event-type": "object-groups.snapshot", "event-version": "1" };

        ws.emitMessage({
            type: SocketMessage.Type.SEND,
            destination: "/topic/queue/event/source-1",
            payload: pako.gzip(snapshot),
            headers,
            compressed: true,
        });

        await vi.waitFor(() => expect(handler).toHaveBeenCalledOnce());
        const [payload, delivered] = handler.mock.calls[0] as [Uint8Array, Record<string, string>];
        expect(Array.from(payload)).toEqual(Array.from(snapshot));
        expect(delivered).toEqual(headers);
    });

    it("warns when a valid message has no local subscribers", async () => {
        const { ws } = createClient();
        const warnSpy = vi.spyOn(Logger.get("ws"), "warn").mockImplementation(() => undefined);
        ws.emitOpen();

        ws.emitMessage({
            type: SocketMessage.Type.SEND,
            destination: "/topic/without-subscribers",
            payload: new Uint8Array([1, 2, 3]),
        });

        await vi.waitFor(() => {
            expect(warnSpy).toHaveBeenCalledWith(
                "No handlers for destination:",
                "/topic/without-subscribers",
            );
        });
    });

    it("restores destinations before invoking the onOpen callback", () => {
        const onOpen = vi.fn(() => {
            expect(MockWebsocketTransportBuilder.instance!.decodeSentFrames()).toMatchObject([
                {
                    type: SocketMessage.Type.SUBSCRIBE,
                    destination: "/topic/events",
                },
            ]);
        });
        const { client, ws } = createClient({ onOpen });

        client.subscribe("/topic/events", vi.fn());

        expect(ws.sent).toHaveLength(0);

        ws.emitOpen();

        expect(onOpen).toHaveBeenCalledOnce();
        expect(ws.sent).toHaveLength(1);
    });

    it("does not restore a destination removed before the first open", () => {
        const { client, ws } = createClient();
        const handler = vi.fn();

        client.subscribe("/topic/events", handler);
        client.unsubscribe("/topic/events", handler);
        ws.emitOpen();

        expect(ws.sent).toHaveLength(0);
    });

    it("restores only currently registered destinations on a replacement connection", () => {
        const onReconnect = vi.fn();
        const { client, ws } = createClient({ onReconnect });
        ws.emitOpen();
        const removedHandler = vi.fn();
        client.subscribe("/topic/removed", removedHandler);
        client.subscribe("/topic/retained", vi.fn());

        ws.emitClose(1006);
        client.unsubscribe("/topic/removed", removedHandler);
        client.subscribe("/topic/added", vi.fn());
        ws.clearSent();

        ws.emitReconnect();
        ws.emitOpen();

        expect(onReconnect).toHaveBeenCalledOnce();
        expect(typedDestinations(ws.decodeSentFrames())).toEqual([
            {
                type: SocketMessage.Type.SUBSCRIBE,
                destination: "/topic/retained",
            },
            {
                type: SocketMessage.Type.SUBSCRIBE,
                destination: "/topic/added",
            },
        ]);
    });

    it("collapses disconnected subscription churn to final destination state", () => {
        const { client, ws } = createClient();
        ws.emitOpen();
        ws.emitClose(1006);
        const firstHandler = vi.fn();
        const finalHandler = vi.fn();
        const inactiveHandler = vi.fn();

        client.subscribe("/topic/active", firstHandler);
        client.unsubscribe("/topic/active", firstHandler);
        client.subscribe("/topic/active", finalHandler);
        client.subscribe("/topic/inactive", inactiveHandler);
        client.unsubscribe("/topic/inactive", inactiveHandler);

        expect(ws.sent).toHaveLength(0);

        ws.emitOpen();

        expect(typedDestinations(ws.decodeSentFrames())).toEqual([
            {
                type: SocketMessage.Type.SUBSCRIBE,
                destination: "/topic/active",
            },
        ]);
    });

    it("restores active destinations before replaying queued sends in FIFO order", () => {
        const { client, ws } = createClient();
        ws.emitOpen();
        ws.emitClose(1006);

        client.subscribe("/topic/events", vi.fn());
        client.send("/queue/first", new Uint8Array([1]));
        client.send("/queue/second", new Uint8Array([2]));

        ws.emitOpen();

        expect(
            ws.decodeSentFrames().map(({ type, destination, payload }) => ({
                type,
                destination,
                payload: Array.from(payload),
            })),
        ).toEqual([
            {
                type: SocketMessage.Type.SUBSCRIBE,
                destination: "/topic/events",
                payload: [],
            },
            {
                type: SocketMessage.Type.SEND,
                destination: "/queue/first",
                payload: [1],
            },
            {
                type: SocketMessage.Type.SEND,
                destination: "/queue/second",
                payload: [2],
            },
        ]);
    });

    it("replays a queued send exactly once across repeated opens", () => {
        const { client, ws } = createClient();
        client.send("/queue/first", new Uint8Array([1]));

        ws.emitOpen();
        ws.emitClose(1006);
        ws.emitOpen();

        expect(
            ws.decodeSentFrames().map(({ type, destination }) => ({ type, destination })),
        ).toEqual([
            {
                type: SocketMessage.Type.SEND,
                destination: "/queue/first",
            },
        ]);
    });

    it("restores normally when the first connection attempt failed", () => {
        const onOpen = vi.fn();
        const onReconnect = vi.fn();
        const { client, ws } = createClient({ onOpen, onReconnect });
        client.subscribe("/topic/events", vi.fn());

        ws.emitClose(1006);
        ws.emitOpen();

        expect(onReconnect).not.toHaveBeenCalled();
        expect(onOpen).toHaveBeenCalledOnce();
        expect(typedDestinations(ws.decodeSentFrames())).toEqual([
            {
                type: SocketMessage.Type.SUBSCRIBE,
                destination: "/topic/events",
            },
        ]);
    });

    it("treats duplicate registration of one handler as idempotent", async () => {
        const { client, ws } = createClient();
        ws.emitOpen();
        const handler = vi.fn();

        client.subscribe("/topic/events", handler);
        client.subscribe("/topic/events", handler);

        expect(ws.decodeSentFrames()).toHaveLength(1);

        ws.emitMessage({
            type: SocketMessage.Type.SEND,
            destination: "/topic/events",
            payload: new Uint8Array([1, 2, 3]),
        });

        await vi.waitFor(() => expect(handler).toHaveBeenCalledOnce());
    });

    it("removes one local subscriber without tearing down the active destination", async () => {
        const { client, ws } = createClient();
        ws.emitOpen();
        const removedHandler = vi.fn();
        const remainingHandler = vi.fn();
        client.subscribe("/topic/events", removedHandler);
        client.subscribe("/topic/events", remainingHandler);

        client.unsubscribe("/topic/events", removedHandler);

        expect(ws.decodeSentFrames()).toHaveLength(1);

        ws.emitMessage({
            type: SocketMessage.Type.SEND,
            destination: "/topic/events",
            payload: new Uint8Array([1, 2, 3]),
        });

        await vi.waitFor(() => expect(remainingHandler).toHaveBeenCalledOnce());
        expect(removedHandler).not.toHaveBeenCalled();
    });

    it("tears down only the final exact handler registration", () => {
        const { client, ws } = createClient();
        ws.emitOpen();
        const handler = vi.fn();
        const absentHandler = vi.fn();
        client.subscribe("/topic/events", handler);

        client.unsubscribe("/topic/events", absentHandler);
        client.unsubscribe("/topic/events", handler);
        client.unsubscribe("/topic/events", handler);
        client.unsubscribe("/topic/unknown", absentHandler);

        expect(typedDestinations(ws.decodeSentFrames())).toEqual([
            {
                type: SocketMessage.Type.SUBSCRIBE,
                destination: "/topic/events",
            },
            {
                type: SocketMessage.Type.UNSUBSCRIBE,
                destination: "/topic/events",
            },
        ]);
    });
});

describe("OCMPClient resubscribe and onSubscribe", () => {
    const { SUBSCRIBE, UNSUBSCRIBE } = SocketMessage.Type;
    const sent = (ws: MockWebsocketTransport) => typedDestinations(ws.decodeSentFrames());
    const frame = (type: number, destination: string) => ({ type, destination });

    async function deliver(ws: MockWebsocketTransport, destination: string): Promise<void> {
        ws.emitMessage({
            type: SocketMessage.Type.SEND,
            destination,
            payload: new Uint8Array([1]),
        });
    }

    describe("resubscribe", () => {
        it("sends UNSUBSCRIBE then SUBSCRIBE for a destination with one handler, and keeps the handler", async () => {
            const { client, ws } = createClient();
            ws.emitOpen();
            const handler = vi.fn();
            client.subscribe("/topic/events", handler);
            ws.clearSent();

            client.resubscribe("/topic/events");

            expect(sent(ws)).toEqual([
                frame(UNSUBSCRIBE, "/topic/events"),
                frame(SUBSCRIBE, "/topic/events"),
            ]);

            await deliver(ws, "/topic/events");
            await vi.waitFor(() => expect(handler).toHaveBeenCalledOnce());
        });

        it("sends one pair for a destination with two handlers, and keeps both", async () => {
            const { client, ws } = createClient();
            ws.emitOpen();
            const first = vi.fn();
            const second = vi.fn();
            client.subscribe("/topic/events", first);
            client.subscribe("/topic/events", second);
            ws.clearSent();

            client.resubscribe("/topic/events");

            expect(sent(ws)).toEqual([
                frame(UNSUBSCRIBE, "/topic/events"),
                frame(SUBSCRIBE, "/topic/events"),
            ]);

            await deliver(ws, "/topic/events");
            await vi.waitFor(() => {
                expect(first).toHaveBeenCalledOnce();
                expect(second).toHaveBeenCalledOnce();
            });
        });

        it("touches only the destination it is given", () => {
            const { client, ws } = createClient();
            ws.emitOpen();
            client.subscribe("/topic/events", vi.fn());
            client.subscribe("/topic/other", vi.fn());
            ws.clearSent();

            client.resubscribe("/topic/events");

            expect(sent(ws).map((f) => f.destination)).toEqual(["/topic/events", "/topic/events"]);
        });

        it("sends nothing for a destination with no handler", () => {
            const { client, ws } = createClient();
            ws.emitOpen();
            const handler = vi.fn();
            client.subscribe("/topic/events", handler);
            client.unsubscribe("/topic/events", handler);
            ws.clearSent();

            client.resubscribe("/topic/events");
            client.resubscribe("/topic/never-subscribed");

            expect(ws.sent).toHaveLength(0);
        });

        it("sends nothing while the socket is closed, and the next open sends one SUBSCRIBE", () => {
            const { client, ws } = createClient();
            ws.emitOpen();
            client.subscribe("/topic/events", vi.fn());
            ws.emitClose(1006);
            ws.clearSent();

            client.resubscribe("/topic/events");

            expect(ws.sent).toHaveLength(0);

            ws.emitOpen();

            expect(sent(ws)).toEqual([frame(SUBSCRIBE, "/topic/events")]);
        });
    });

    describe("onSubscribe", () => {
        it("fires once for the first handler on an open socket, after the frame is on the wire", () => {
            const { client, ws } = createClient();
            ws.emitOpen();
            const seen: unknown[][] = [];
            const onSubscribe = vi.fn(() => seen.push(sent(ws)));

            client.subscribe("/topic/events", vi.fn(), { onSubscribe });

            expect(onSubscribe).toHaveBeenCalledOnce();
            expect(seen).toEqual([[frame(SUBSCRIBE, "/topic/events")]]);
        });

        it("does not fire for a second handler on the destination, nor for a repeat registration", () => {
            const { client, ws } = createClient();
            ws.emitOpen();
            const first = vi.fn();
            const second = vi.fn();
            const handler = vi.fn();
            client.subscribe("/topic/events", handler, { onSubscribe: first });

            client.subscribe("/topic/events", vi.fn(), { onSubscribe: second });
            client.subscribe("/topic/events", handler, { onSubscribe: first });

            expect(first).toHaveBeenCalledOnce();
            expect(second).not.toHaveBeenCalled();
            expect(ws.decodeSentFrames()).toHaveLength(1);
        });

        it("does not fire for a subscribe made while closed, fires when the socket opens, and again on a replacement connection", () => {
            const { client, ws } = createClient();
            const onSubscribe = vi.fn();

            client.subscribe("/topic/events", vi.fn(), { onSubscribe });

            expect(onSubscribe).not.toHaveBeenCalled();

            ws.emitOpen();

            expect(onSubscribe).toHaveBeenCalledTimes(1);

            ws.emitClose(1006);
            ws.emitReconnect();
            ws.emitOpen();

            expect(onSubscribe).toHaveBeenCalledTimes(2);
        });

        it("fires for each restored destination after its own SUBSCRIBE", () => {
            const { client, ws } = createClient();
            ws.emitOpen();
            const order: string[] = [];
            client.subscribe("/topic/a", vi.fn(), { onSubscribe: () => order.push("a") });
            client.subscribe("/topic/b", vi.fn(), { onSubscribe: () => order.push("b") });
            order.length = 0;
            ws.emitClose(1006);
            ws.clearSent();

            ws.emitOpen();

            expect(order).toEqual(["a", "b"]);
            expect(sent(ws)).toEqual([frame(SUBSCRIBE, "/topic/a"), frame(SUBSCRIBE, "/topic/b")]);
        });

        it("fires once after a resubscribe, after both frames", () => {
            const { client, ws } = createClient();
            ws.emitOpen();
            const seen: unknown[][] = [];
            const onSubscribe = vi.fn(() => seen.push(sent(ws)));
            client.subscribe("/topic/events", vi.fn(), { onSubscribe });
            onSubscribe.mockClear();
            seen.length = 0;
            ws.clearSent();

            client.resubscribe("/topic/events");

            expect(onSubscribe).toHaveBeenCalledOnce();
            expect(seen).toEqual([
                [frame(UNSUBSCRIBE, "/topic/events"), frame(SUBSCRIBE, "/topic/events")],
            ]);
        });

        it("does not fire for a resubscribe that sends nothing", () => {
            const { client, ws } = createClient();
            ws.emitOpen();
            const onSubscribe = vi.fn();
            client.subscribe("/topic/events", vi.fn(), { onSubscribe });
            onSubscribe.mockClear();
            ws.emitClose(1006);

            client.resubscribe("/topic/events");

            expect(onSubscribe).not.toHaveBeenCalled();
        });

        it("never fires for a handler removed before the first open", () => {
            const { client, ws } = createClient();
            const onSubscribe = vi.fn();
            const handler = vi.fn();
            client.subscribe("/topic/events", handler, { onSubscribe });
            client.unsubscribe("/topic/events", handler);

            ws.emitOpen();

            expect(onSubscribe).not.toHaveBeenCalled();
        });

        it("tells every handler on the destination, and a callback that throws stops neither the others nor the send", () => {
            const logged = vi.spyOn(Logger.get("ws"), "error").mockImplementation(() => undefined);
            const { client, ws } = createClient();
            ws.emitOpen();
            const first = vi.fn(() => {
                throw new Error("callback failed");
            });
            const second = vi.fn();
            client.subscribe("/topic/events", vi.fn(), { onSubscribe: first });
            client.subscribe("/topic/events", vi.fn(), { onSubscribe: second });
            first.mockClear();
            logged.mockClear();
            ws.clearSent();

            client.resubscribe("/topic/events");

            expect(first).toHaveBeenCalledOnce();
            expect(second).toHaveBeenCalledOnce();
            expect(sent(ws)).toEqual([
                frame(UNSUBSCRIBE, "/topic/events"),
                frame(SUBSCRIBE, "/topic/events"),
            ]);
            expect(logged.mock.calls).toEqual([
                ["Subscriber failed for destination:", "/topic/events"],
            ]);
        });

        it("does not restore a destination that an earlier callback removed during the same restore", () => {
            const { client, ws } = createClient();
            ws.emitOpen();
            const removedHandler = vi.fn();
            let removeOnRestore = false;
            client.subscribe("/topic/a", vi.fn(), {
                onSubscribe: () => {
                    if (removeOnRestore) client.unsubscribe("/topic/b", removedHandler);
                },
            });
            client.subscribe("/topic/b", removedHandler);
            ws.emitClose(1006);
            ws.clearSent();
            removeOnRestore = true;

            ws.emitOpen();

            expect(sent(ws).filter((f) => f.type === SUBSCRIBE)).toEqual([
                frame(SUBSCRIBE, "/topic/a"),
            ]);
        });
    });
});

describe("OCMPClient terminal session close", () => {
    it("closes the transport before forwarding a terminal close event", () => {
        const onClose = vi.fn((event: CloseEvent) => {
            expect(event.code).toBe(SESSION_ENDED);
            expect(MockWebsocketTransportBuilder.instance!.closeCalls).toBe(1);
        });
        const { ws } = createClient({ onClose });
        ws.emitOpen();

        const terminalEvent = ws.emitClose(SESSION_ENDED);

        expect(onClose).toHaveBeenCalledOnce();
        expect(onClose).toHaveBeenCalledWith(terminalEvent);
    });

    it.each([
        { code: 1000, label: "a normal closure" },
        { code: SESSION_ENDED, label: "an ended session" },
    ])("closes the transport after $label", ({ code }) => {
        const { ws } = createClient();
        ws.emitOpen();

        ws.emitClose(code);

        expect(ws.closeCalls).toBe(1);
    });

    it("leaves the transport open to reconnect after a non-terminal close", () => {
        const { ws } = createClient();
        ws.emitOpen();

        ws.emitClose(1006);

        expect(ws.closeCalls).toBe(0);
    });

    it("drops outbound work and does not resubscribe after SESSION_ENDED", () => {
        const clientRef: { current?: OCMPClient } = {};
        const onClose = vi.fn(() => {
            clientRef.current?.send("/topic/events", new Uint8Array([1, 2, 3]));
        });
        const { client, ws } = createClient({ onClose });
        clientRef.current = client;

        ws.emitOpen();
        client.subscribe("/topic/events", vi.fn());
        expect(ws.sent).toHaveLength(1);

        ws.emitClose(SESSION_ENDED);

        expect(onClose).toHaveBeenCalledOnce();
        expect(ws.sent).toHaveLength(1);
    });

    it("retains queue replay and active-destination resubscription after code 1006", () => {
        const { client, ws } = createClient();
        ws.emitOpen();
        client.subscribe("/topic/events", vi.fn());

        ws.emitClose(1006);
        client.send("/topic/events", new Uint8Array([1, 2, 3]));
        ws.clearSent();

        ws.emitOpen();

        expect(typedDestinations(ws.decodeSentFrames())).toEqual([
            {
                type: SocketMessage.Type.SUBSCRIBE,
                destination: "/topic/events",
            },
            {
                type: SocketMessage.Type.SEND,
                destination: "/topic/events",
            },
        ]);
    });
});

/** An `ERROR` frame as the server sends it: no destination, the topic in a header. */
function errorFrame({
    code = "SUBSCRIBE_DENIED",
    operation = "SUBSCRIBE",
    rejected,
    reason = "",
}: {
    code?: string;
    operation?: string;
    rejected?: string;
    reason?: string;
}): SocketMessage.$Properties {
    return {
        type: SocketMessage.Type.ERROR,
        destination: "",
        headers: {
            code,
            operation,
            ...(rejected === undefined ? {} : { "rejected-destination": rejected }),
        },
        payload: new TextEncoder().encode(reason),
    };
}

describe("OCMPClient protocol errors", () => {
    it("delivers a decoded error to both the client-wide sink and the named subscription", async () => {
        const onProtocolError = vi.fn();
        const onError = vi.fn();
        const { client, ws } = createClient({ onProtocolError });
        ws.emitOpen();
        client.subscribe("/topic/events", vi.fn(), { onError });

        ws.emitMessage(
            errorFrame({
                code: "SUBSCRIPTION_REVOKED",
                operation: "SUBSCRIBE",
                rejected: "/topic/events",
                reason: "clearance withdrawn",
            }),
        );

        await vi.waitFor(() => {
            expect(onProtocolError).toHaveBeenCalledOnce();
            expect(onError).toHaveBeenCalledOnce();
        });
        const expected = {
            code: "SUBSCRIPTION_REVOKED",
            operation: "SUBSCRIBE",
            destination: "/topic/events",
            reason: "clearance withdrawn",
        };
        expect(onProtocolError).toHaveBeenCalledWith(expected);
        expect(onError).toHaveBeenCalledWith(expected);
    });

    it("routes on the rejected-destination header without delivering the frame as a message", async () => {
        const onError = vi.fn();
        const messageHandler = vi.fn();
        const { client, ws } = createClient();
        ws.emitOpen();
        client.subscribe("/topic/events", messageHandler, { onError });

        ws.emitMessage(errorFrame({ rejected: "/topic/events", reason: "denied" }));

        await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce());
        expect(messageHandler).not.toHaveBeenCalled();
    });

    it("reports a destination-less fault to the client-wide sink alone", async () => {
        const onProtocolError = vi.fn();
        const onError = vi.fn();
        const { client, ws } = createClient({ onProtocolError });
        ws.emitOpen();
        client.subscribe("/topic/events", vi.fn(), { onError });

        ws.emitMessage(errorFrame({ code: "INVALID_DESTINATION", reason: "destination too long" }));

        await vi.waitFor(() => expect(onProtocolError).toHaveBeenCalledOnce());
        expect(onProtocolError).toHaveBeenCalledWith({
            code: "INVALID_DESTINATION",
            operation: "SUBSCRIBE",
            destination: undefined,
            reason: "destination too long",
        });
        expect(onError).not.toHaveBeenCalled();
    });

    it("reports an error whose subscription is already gone", async () => {
        const onProtocolError = vi.fn();
        const { ws } = createClient({ onProtocolError });
        ws.emitOpen();

        ws.emitMessage(errorFrame({ rejected: "/topic/unsubscribed", reason: "denied" }));

        await vi.waitFor(() => expect(onProtocolError).toHaveBeenCalledOnce());
        expect(onProtocolError).toHaveBeenCalledWith(
            expect.objectContaining({ destination: "/topic/unsubscribed" }),
        );
    });

    it("still notifies the revoked subscription when the client-wide sink throws", async () => {
        const onProtocolError = vi.fn(() => {
            throw new Error("sink failed");
        });
        const onError = vi.fn();
        const warnSpy = vi.spyOn(Logger.get("ws"), "warn").mockImplementation(() => undefined);
        const { client, ws } = createClient({ onProtocolError });
        ws.emitOpen();
        client.subscribe("/topic/events", vi.fn(), { onError });

        ws.emitMessage(errorFrame({ rejected: "/topic/events", reason: "denied" }));

        await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce());
        expect(warnSpy).toHaveBeenCalledWith(
            expect.stringContaining("onProtocolError failed"),
            expect.anything(),
        );
    });

    it("isolates a throwing subscription handler from its siblings", async () => {
        const failing = vi.fn(() => {
            throw new Error("subscriber failed");
        });
        const later = vi.fn();
        const errorSpy = vi.spyOn(Logger.get("ws"), "error").mockImplementation(() => undefined);
        const { client, ws } = createClient();
        ws.emitOpen();
        client.subscribe("/topic/events", vi.fn(), { onError: failing });
        client.subscribe("/topic/events", vi.fn(), { onError: later });

        ws.emitMessage(errorFrame({ rejected: "/topic/events", reason: "denied" }));

        await vi.waitFor(() => expect(later).toHaveBeenCalledOnce());
        expect(errorSpy).toHaveBeenCalledWith(
            "Subscriber failed for destination:",
            "/topic/events",
        );
    });

    it("skips subscribers registered without an error handler", async () => {
        const onError = vi.fn();
        const errorSpy = vi.spyOn(Logger.get("ws"), "error").mockImplementation(() => undefined);
        const { client, ws } = createClient();
        ws.emitOpen();
        client.subscribe("/topic/events", vi.fn());
        client.subscribe("/topic/events", vi.fn(), { onError });

        ws.emitMessage(errorFrame({ rejected: "/topic/events", reason: "denied" }));

        await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce());
        // Skipped, not invoked and swallowed — an absent handler must not log a failure.
        expect(errorSpy).not.toHaveBeenCalled();
    });

    it("still notifies a revoked subscription that the client-wide sink unsubscribes", async () => {
        const onError = vi.fn();
        const handler = vi.fn();
        const clientRef: { current?: OCMPClient } = {};
        const onProtocolError = vi.fn(() => {
            clientRef.current?.unsubscribe("/topic/events", handler);
        });
        const { client, ws } = createClient({ onProtocolError });
        clientRef.current = client;
        ws.emitOpen();
        client.subscribe("/topic/events", handler, { onError });

        ws.emitMessage(
            errorFrame({
                code: "SUBSCRIPTION_REVOKED",
                rejected: "/topic/events",
                reason: "clearance withdrawn",
            }),
        );

        await vi.waitFor(() => expect(onProtocolError).toHaveBeenCalledOnce());
        expect(onError).toHaveBeenCalledOnce();
    });
});

describe("OCMPClient retry after SUBSCRIPTION_FAILED", () => {
    const { SUBSCRIBE, UNSUBSCRIBE } = SocketMessage.Type;
    const TOPIC = "/topic/events";

    /** Wire frames of one type for a destination, in order. */
    const wire = (ws: MockWebsocketTransport, type: number, destination = TOPIC) =>
        typedDestinations(ws.decodeSentFrames()).filter(
            (f) => f.type === type && f.destination === destination,
        );

    /**
     * Gives an emitted frame's async decode macrotask turns until `condition` holds. Only
     * `setTimeout`, `clearTimeout` and `Date` are faked, so the macrotask queue still turns;
     * `vi.waitFor` is avoided because it advances fake timers itself and would fire the retry it
     * is meant to observe.
     */
    async function until(condition: () => boolean): Promise<void> {
        for (let turn = 0; turn < 200; turn++) {
            if (condition()) return;
            await new Promise<void>((resolve) => setImmediate(resolve));
        }
        throw new Error("the frame was never dispatched");
    }

    /** The client-wide error sink, called first for every error frame, so a call means "dispatched". */
    let sink = vi.fn();

    function newClient(options: Parameters<typeof createClient>[0] = {}) {
        return createClient({ ...options, onProtocolError: sink });
    }

    async function fail(
        ws: MockWebsocketTransport,
        rejected: string | null = TOPIC,
        code = "SUBSCRIPTION_FAILED",
    ): Promise<void> {
        const before = sink.mock.calls.length;
        ws.emitMessage(
            errorFrame({ code, rejected: rejected ?? undefined, reason: "snapshot failed" }),
        );
        await until(() => sink.mock.calls.length > before);
    }

    beforeEach(() => {
        sink = vi.fn();
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
        // Zero jitter: the first delay is exactly 1000 ms, then 2000, 4000, capped at 30000.
        vi.spyOn(Math, "random").mockReturnValue(0);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("sends one SUBSCRIBE after the delay, keeps the handler, and the handler hears the next message", async () => {
        const handler = vi.fn();
        const onError = vi.fn();
        const { client, ws } = newClient();
        ws.emitOpen();
        client.subscribe(TOPIC, handler, { onError });
        ws.clearSent();

        await fail(ws);
        // The error is still delivered as before; the retry only adds a later SUBSCRIBE.
        expect(onError).toHaveBeenCalledOnce();
        expect(wire(ws, SUBSCRIBE)).toHaveLength(0);

        vi.advanceTimersByTime(999);
        expect(wire(ws, SUBSCRIBE)).toHaveLength(0);
        vi.advanceTimersByTime(1);
        // The pair `resubscribe` sends, in that order.
        expect(typedDestinations(ws.decodeSentFrames())).toEqual([
            { type: UNSUBSCRIBE, destination: TOPIC },
            { type: SUBSCRIBE, destination: TOPIC },
        ]);

        ws.emitMessage({
            type: SocketMessage.Type.SEND,
            destination: TOPIC,
            payload: new Uint8Array([1]),
        });
        await until(() => handler.mock.calls.length > 0);
        expect(handler).toHaveBeenCalledOnce();
    });

    it("sends the UNSUBSCRIBE and SUBSCRIBE pair when the failure describes a subscription the client has since replaced", async () => {
        // The server ended the subscription, the client resubscribed before the ERROR reached it,
        // and the server now holds the new subscription: a bare SUBSCRIBE would be ignored.
        const { client, ws } = newClient();
        ws.emitOpen();
        client.subscribe(TOPIC, vi.fn());
        client.resubscribe(TOPIC);
        ws.clearSent();

        await fail(ws);
        vi.advanceTimersByTime(1000);

        expect(typedDestinations(ws.decodeSentFrames())).toEqual([
            { type: UNSUBSCRIBE, destination: TOPIC },
            { type: SUBSCRIBE, destination: TOPIC },
        ]);
    });

    it("doubles the delay while failures follow each retry, up to the cap", async () => {
        const { client, ws } = newClient();
        ws.emitOpen();
        client.subscribe(TOPIC, vi.fn());
        ws.clearSent();

        const gaps = [1000, 2000, 4000, 8000, 16000, 30000, 30000];
        for (const gap of gaps) {
            const before = wire(ws, SUBSCRIBE).length;
            await fail(ws);
            vi.advanceTimersByTime(gap - 1);
            expect(wire(ws, SUBSCRIBE)).toHaveLength(before);
            vi.advanceTimersByTime(1);
            expect(wire(ws, SUBSCRIBE)).toHaveLength(before + 1);
        }
    });

    it("sends a single SUBSCRIBE when more failures arrive before the retry fires", async () => {
        const { client, ws } = newClient();
        ws.emitOpen();
        client.subscribe(TOPIC, vi.fn());
        ws.clearSent();

        await fail(ws);
        await fail(ws);
        await fail(ws);
        vi.advanceTimersByTime(60_000);

        expect(wire(ws, SUBSCRIBE)).toHaveLength(1);
    });

    it("tells each handler's onSubscribe once when the retry goes out, and not when the frame is dropped", async () => {
        const first = vi.fn();
        const second = vi.fn();
        const { client, ws } = newClient();
        ws.emitOpen();
        client.subscribe(TOPIC, vi.fn(), { onSubscribe: first });
        client.subscribe(TOPIC, vi.fn(), { onSubscribe: second });
        first.mockClear();
        second.mockClear();

        await fail(ws);
        vi.advanceTimersByTime(1000);
        expect(first).toHaveBeenCalledOnce();
        expect(second).toHaveBeenCalledOnce();

        // The transport stops being open without the client hearing a close: the frame is dropped.
        first.mockClear();
        await fail(ws);
        ws.close();
        vi.advanceTimersByTime(2000);
        expect(first).not.toHaveBeenCalled();
    });

    it("lets every handler on the destination hear the error and sends one retry", async () => {
        const onErrorA = vi.fn();
        const onErrorB = vi.fn();
        const { client, ws } = newClient();
        ws.emitOpen();
        client.subscribe(TOPIC, vi.fn(), { onError: onErrorA });
        client.subscribe(TOPIC, vi.fn(), { onError: onErrorB });
        ws.clearSent();

        await fail(ws);
        vi.advanceTimersByTime(60_000);

        expect(onErrorA).toHaveBeenCalledOnce();
        expect(onErrorB).toHaveBeenCalledOnce();
        expect(wire(ws, SUBSCRIBE)).toHaveLength(1);
    });

    describe("what cancels a pending retry", () => {
        it("removing the last handler sends the UNSUBSCRIBE and no SUBSCRIBE", async () => {
            const handler = vi.fn();
            const { client, ws } = newClient();
            ws.emitOpen();
            client.subscribe(TOPIC, handler);
            ws.clearSent();

            await fail(ws);
            client.unsubscribe(TOPIC, handler);
            // Checked before time advances: a timer left behind would fire and remove itself.
            expect(vi.getTimerCount()).toBe(0);
            vi.advanceTimersByTime(60_000);

            expect(wire(ws, SUBSCRIBE)).toHaveLength(0);
            expect(wire(ws, UNSUBSCRIBE)).toHaveLength(1);
        });

        it("removing one of two handlers leaves the retry", async () => {
            const leaving = vi.fn();
            const { client, ws } = newClient();
            ws.emitOpen();
            client.subscribe(TOPIC, leaving);
            client.subscribe(TOPIC, vi.fn());
            ws.clearSent();

            await fail(ws);
            client.unsubscribe(TOPIC, leaving);
            vi.advanceTimersByTime(1000);

            expect(wire(ws, SUBSCRIBE)).toHaveLength(1);
        });

        it("keeps retry state per destination", async () => {
            const OTHER = "/topic/other";
            const leaves = vi.fn();
            const { client, ws } = newClient();
            ws.emitOpen();
            client.subscribe(TOPIC, vi.fn());
            client.subscribe(OTHER, leaves);
            ws.clearSent();

            await fail(ws, TOPIC);
            vi.advanceTimersByTime(1000);
            await fail(ws, TOPIC);
            await fail(ws, OTHER);
            vi.advanceTimersByTime(1000);
            // Each destination retries on its own clock: OTHER's retry must not resubscribe TOPIC.
            expect(wire(ws, SUBSCRIBE, OTHER)).toHaveLength(1);
            expect(wire(ws, SUBSCRIBE, TOPIC)).toHaveLength(1);

            // A handler leaving OTHER leaves TOPIC's pending retry alone.
            await fail(ws, OTHER);
            client.unsubscribe(OTHER, leaves);
            vi.advanceTimersByTime(1000);
            expect(wire(ws, SUBSCRIBE, TOPIC)).toHaveLength(2);
        });

        it("a close cancels it, and the reconnect sends one SUBSCRIBE", async () => {
            const { client, ws } = newClient();
            ws.emitOpen();
            client.subscribe(TOPIC, vi.fn());
            ws.clearSent();

            await fail(ws);
            ws.emitClose(1006);
            expect(vi.getTimerCount()).toBe(0);
            vi.advanceTimersByTime(60_000);
            expect(wire(ws, SUBSCRIBE)).toHaveLength(0);

            ws.emitOpen();
            expect(wire(ws, SUBSCRIBE)).toHaveLength(1);
            vi.advanceTimersByTime(60_000);
            expect(wire(ws, SUBSCRIBE)).toHaveLength(1);
        });

        it("disconnect() cancels it", async () => {
            const { client, ws } = newClient();
            ws.emitOpen();
            client.subscribe(TOPIC, vi.fn());
            ws.clearSent();

            await fail(ws);
            client.disconnect();
            expect(vi.getTimerCount()).toBe(0);
            vi.advanceTimersByTime(60_000);

            expect(wire(ws, SUBSCRIBE)).toHaveLength(0);
        });

        it("a resubscribe leaves one pair on the wire and no later duplicate, and the delay stays longer", async () => {
            const { client, ws } = newClient();
            ws.emitOpen();
            client.subscribe(TOPIC, vi.fn());
            ws.clearSent();

            await fail(ws);
            client.resubscribe(TOPIC);
            // Past when the cancelled retry would have fired, and inside the quiet period.
            vi.advanceTimersByTime(1000);
            expect(wire(ws, UNSUBSCRIBE)).toHaveLength(1);
            expect(wire(ws, SUBSCRIBE)).toHaveLength(1);

            // The count was kept: the next failure waits 2 s, not 1 s.
            await fail(ws);
            vi.advanceTimersByTime(1999);
            expect(wire(ws, SUBSCRIBE)).toHaveLength(1);
            vi.advanceTimersByTime(1);
            expect(wire(ws, SUBSCRIBE)).toHaveLength(2);
        });

        it("an onError that removes the last handler leaves no retry", async () => {
            const handler = vi.fn();
            const { client, ws } = newClient();
            ws.emitOpen();
            client.subscribe(TOPIC, handler, {
                onError: () => client.unsubscribe(TOPIC, handler),
            });
            ws.clearSent();

            await fail(ws);
            expect(vi.getTimerCount()).toBe(0);
            vi.advanceTimersByTime(60_000);

            expect(wire(ws, SUBSCRIBE)).toHaveLength(0);
        });
    });

    describe("the delay after a retry", () => {
        it("a failure soon after the retry's SUBSCRIBE keeps the longer delay, even when a message arrived", async () => {
            const { client, ws } = newClient();
            ws.emitOpen();
            const handler = vi.fn();
            client.subscribe(TOPIC, handler);

            await fail(ws);
            vi.advanceTimersByTime(1000);
            ws.emitMessage({
                type: SocketMessage.Type.SEND,
                destination: TOPIC,
                payload: new Uint8Array([1]),
            });
            await until(() => handler.mock.calls.length > 0);
            vi.advanceTimersByTime(5000);
            ws.clearSent();

            await fail(ws);
            vi.advanceTimersByTime(1999);
            expect(wire(ws, SUBSCRIBE)).toHaveLength(0);
            vi.advanceTimersByTime(1);
            expect(wire(ws, SUBSCRIBE)).toHaveLength(1);
        });

        it("a failure 30 s or more after the last SUBSCRIBE starts again at the base delay", async () => {
            const { client, ws } = newClient();
            ws.emitOpen();
            client.subscribe(TOPIC, vi.fn());

            await fail(ws);
            vi.advanceTimersByTime(1000);
            await fail(ws);
            vi.advanceTimersByTime(2000);

            vi.advanceTimersByTime(30_000);
            ws.clearSent();
            await fail(ws);
            vi.advanceTimersByTime(999);
            expect(wire(ws, SUBSCRIBE)).toHaveLength(0);
            vi.advanceTimersByTime(1);
            expect(wire(ws, SUBSCRIBE)).toHaveLength(1);
        });
    });

    describe("what is not retried", () => {
        it.each([
            "SUBSCRIBE_DENIED",
            "SUBSCRIPTION_REVOKED",
            "INVALID_DESTINATION",
            "INVALID_TOPIC",
            "UNKNOWN_TOPIC",
            "SEND_NOT_SUPPORTED",
        ])("%s sends nothing, and the sink and handler still hear it", async (code) => {
            const onError = vi.fn();
            const { client, ws } = newClient();
            ws.emitOpen();
            client.subscribe(TOPIC, vi.fn(), { onError });
            ws.clearSent();

            await fail(ws, TOPIC, code);
            expect(vi.getTimerCount()).toBe(0);
            vi.advanceTimersByTime(60_000);

            expect(sink).toHaveBeenCalledOnce();
            expect(onError).toHaveBeenCalledOnce();
            expect(wire(ws, SUBSCRIBE)).toHaveLength(0);
        });

        it("a failure with no rejected-destination, or for a destination with no handler, sends nothing", async () => {
            const { client, ws } = newClient();
            ws.emitOpen();
            client.subscribe(TOPIC, vi.fn());
            ws.clearSent();

            await fail(ws, null);
            await fail(ws, "/topic/unsubscribed");
            expect(vi.getTimerCount()).toBe(0);
            vi.advanceTimersByTime(60_000);

            expect(sink).toHaveBeenCalledTimes(2);
            expect(ws.decodeSentFrames()).toHaveLength(0);
        });
    });
});
