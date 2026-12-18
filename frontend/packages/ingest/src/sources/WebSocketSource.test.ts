// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import Logger from "js-logger";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebSocketSource, messages } from "./WebSocketSource";
import { ElementMessage, SocketMessage, objectgroup } from "@opencop/proto";
import type { OCMPClient } from "@opencop/websocket";
import type { Element } from "@opencop/elements";
import { ObjectGroupStore } from "../ObjectGroupStore";
import { testProcessor } from "../test-support/element-types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Builds a minimal ElementMessage for a symbol element. */
function buildElementMessage(overrides: Partial<ElementMessage> = {}): ElementMessage {
    const id = new Uint8Array(16);
    const source = new Uint8Array(16);

    return ElementMessage.create({
        type: "symbol",
        id,
        objectId: "obj-1",
        source,
        displayName: "Test Symbol",
        positions: [38.0, -77.0],
        stale: 0,
        start: Date.now(),
        time: Date.now(),
        values: {
            symbol: { string: "SFGPUCI----D***" },
            size: { double: 20 },
        },
        ...overrides,
    });
}

/** Encodes element messages into a MultiPayload Uint8Array. */
function encodeMultiPayload(messages: ElementMessage[]): Uint8Array {
    const payloads = messages.map((m) => ElementMessage.encode(m).finish());
    return SocketMessage.MultiPayload.encode({ payload: payloads }).finish();
}

type Headers = Readonly<Record<string, string>>;
type SubscribeHandler = (payload: Uint8Array, headers?: Headers) => unknown;
type SubscribeOptions = {
    onSubscribe?: () => void;
    onError?: (error: { code: string; operation: string; destination?: string }) => void;
};
type FakeClient = OCMPClient & {
    /** Delivers a frame to every handler, or only to `destination`'s. */
    simulateMessage(bytes: Uint8Array, headers?: Headers, destination?: string): void;
    /** What a `SUBSCRIBE` going out does in the real client: tells the destination's handlers. */
    simulateSubscribed(destination: string): void;
    /** What an `ERROR` frame naming `destination` does in the real client: tells its `onError`. */
    simulateError(destination: string, code: string): void;
};

function fakeClient(): FakeClient {
    const handlers = new Map<string, SubscribeHandler>();
    const options = new Map<string, SubscribeOptions>();

    return {
        subscribe: vi.fn((dest: string, handler: SubscribeHandler, opts: SubscribeOptions = {}) => {
            handlers.set(dest, handler);
            options.set(dest, opts);
        }),
        unsubscribe: vi.fn(),
        // As the real client does: a resubscribe sends a SUBSCRIBE, so the handlers are told.
        resubscribe: vi.fn((dest: string) => options.get(dest)?.onSubscribe?.()),
        simulateSubscribed(destination: string) {
            options.get(destination)?.onSubscribe?.();
        },
        simulateError(destination: string, code: string) {
            options.get(destination)?.onError?.({ code, operation: "SUBSCRIBE", destination });
        },
        simulateMessage(bytes: Uint8Array, headers?: Headers, destination?: string) {
            for (const [dest, handler] of handlers) {
                if (destination === undefined || destination === dest) handler(bytes, headers);
            }
        },
    } as unknown as FakeClient;
}

const topic = "/topic/test";

function snapshotBytes(snapshot: objectgroup.v1.ObjectGroupsSnapshot.$Properties = {}): Uint8Array {
    return objectgroup.v1.ObjectGroupsSnapshot.encode({
        revision: 1,
        part: 0,
        last: true,
        groups: [{ id: "id-a", key: "a", name: "Alpha" }],
        memberships: [{ key: "a", members: [{ objectId: "obj-1" }] }],
        ...snapshot,
    }).finish();
}

const snapshotHeaders = { "event-type": "object-groups.snapshot", "event-version": "1" };
const changesHeaders = { "event-type": "object-groups.changes", "event-version": "1" };

function changesBytes(
    revision: number,
    operations: objectgroup.v1.ObjectGroupOperation.$Properties[],
): Uint8Array {
    return objectgroup.v1.ObjectGroupsChanges.encode({ revision, operations }).finish();
}

/**
 * A changes frame whose one operation has a field number the contract has not defined yet, such
 * as a kind added after this client was built. Field 99 holds a length-delimited value.
 */
function unreadableChangesBytes(revision: number): Uint8Array {
    return Uint8Array.of(0x10, revision, 0x1a, 0x04, 0x9a, 0x06, 0x01, 0x78);
}

afterEach(() => {
    vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("WebSocketSource", () => {
    describe("decoding", () => {
        it("decodes a single element from a MultiPayload", () => {
            const client = fakeClient();
            const source = new WebSocketSource("ws-1", client, "/topic/test", testProcessor());
            const emitted: Element[][] = [];
            source.bind((elements) => emitted.push(elements));
            source.enable();

            const bytes = encodeMultiPayload([buildElementMessage()]);
            client.simulateMessage(bytes);

            expect(emitted).toHaveLength(1);
            expect(emitted[0]).toHaveLength(1);
            expect(emitted[0][0].getDisplayName()).toBe("Test Symbol");
        });

        it("decodes multiple elements from a MultiPayload", () => {
            const client = fakeClient();
            const source = new WebSocketSource("ws-1", client, "/topic/test", testProcessor());
            const emitted: Element[][] = [];
            source.bind((elements) => emitted.push(elements));
            source.enable();

            const bytes = encodeMultiPayload([
                buildElementMessage({ displayName: "Alpha" }),
                buildElementMessage({ displayName: "Bravo" }),
                buildElementMessage({ displayName: "Charlie" }),
            ]);
            client.simulateMessage(bytes);

            expect(emitted).toHaveLength(1);
            expect(emitted[0]).toHaveLength(3);
            expect(emitted[0].map((e) => e.getDisplayName())).toEqual([
                "Alpha",
                "Bravo",
                "Charlie",
            ]);
        });

        it("drops an element of a type no owner registered and emits the decoded ones", () => {
            const client = fakeClient();
            const source = new WebSocketSource("ws-1", client, "/topic/test", testProcessor());
            const emitted: Element[][] = [];
            source.bind((elements) => emitted.push(elements));
            source.enable();

            const bytes = encodeMultiPayload([
                buildElementMessage({ type: "unknown_type_xyz" }),
                buildElementMessage({ displayName: "Valid" }),
            ]);
            client.simulateMessage(bytes);

            expect(emitted).toHaveLength(1);
            expect(emitted[0]).toHaveLength(1);
            expect(emitted[0][0].getDisplayName()).toBe("Valid");
        });

        it("does not emit when no element's type is registered", () => {
            const client = fakeClient();
            const source = new WebSocketSource("ws-1", client, "/topic/test", testProcessor());
            const emitted: Element[][] = [];
            source.bind((elements) => emitted.push(elements));
            source.enable();

            const bytes = encodeMultiPayload([
                buildElementMessage({ type: "bogus_a" }),
                buildElementMessage({ type: "bogus_b" }),
            ]);
            client.simulateMessage(bytes);

            expect(emitted).toHaveLength(0);
        });

        it("does not emit when MultiPayload has no payloads", () => {
            const client = fakeClient();
            const source = new WebSocketSource("ws-1", client, "/topic/test", testProcessor());
            const emitted: Element[][] = [];
            source.bind((elements) => emitted.push(elements));
            source.enable();

            const bytes = SocketMessage.MultiPayload.encode({ payload: [] }).finish();
            client.simulateMessage(bytes);

            expect(emitted).toHaveLength(0);
        });
    });

    describe("frame kinds", () => {
        function enabled() {
            const client = fakeClient();
            const source = new WebSocketSource("ws-1", client, topic, testProcessor());
            const emitted: Element[][] = [];
            const groups = new ObjectGroupStore();
            source.bind((elements) => emitted.push(elements));
            source.bindObjectGroups(groups);
            source.enable();
            return { client, emitted, groups };
        }

        it("reads a frame that names objects at version 1 as an object batch", () => {
            const { client, emitted } = enabled();

            client.simulateMessage(
                encodeMultiPayload([buildElementMessage()]),
                { "event-type": "objects", "event-version": "1" },
                topic,
            );

            expect(emitted).toHaveLength(1);
        });

        it("reads a frame with no headers as an object batch", () => {
            const { client, emitted } = enabled();

            client.simulateMessage(encodeMultiPayload([buildElementMessage()]), undefined, topic);

            expect(emitted).toHaveLength(1);
        });

        it("ignores an object batch at another version", () => {
            const { client, emitted } = enabled();

            client.simulateMessage(
                encodeMultiPayload([buildElementMessage()]),
                { "event-type": "objects", "event-version": "2" },
                topic,
            );

            expect(emitted).toHaveLength(0);
        });

        it("replaces the held groups with a snapshot and keeps it from the elements handler", () => {
            const { client, emitted, groups } = enabled();

            client.simulateMessage(snapshotBytes(), snapshotHeaders, topic);

            expect(emitted).toHaveLength(0);
            expect(groups.get("ws-1")).toEqual({
                revision: 1,
                groups: [
                    {
                        id: "id-a",
                        key: "a",
                        name: "Alpha",
                        locked: false,
                        retired: false,
                        members: new Set(["obj-1"]),
                    },
                ],
            });
        });

        it("replaces again when a second snapshot arrives for the same source", () => {
            const { client, groups } = enabled();
            client.simulateMessage(snapshotBytes(), snapshotHeaders, topic);

            client.simulateMessage(
                snapshotBytes({ revision: 1, groups: [{ id: "id-b", key: "b", name: "Bravo" }] }),
                snapshotHeaders,
                topic,
            );

            expect(groups.get("ws-1")?.groups.map((g) => g.key)).toEqual(["b"]);
        });

        it("holds an empty entry for the empty snapshot of a source with no groups", () => {
            const { client, groups } = enabled();

            client.simulateMessage(
                snapshotBytes({ revision: 0, groups: [], memberships: [] }),
                snapshotHeaders,
                topic,
            );

            expect(groups.get("ws-1")).toEqual({ revision: 0, groups: [] });
        });

        it("ignores a snapshot at another version", () => {
            const { client, groups } = enabled();

            client.simulateMessage(
                snapshotBytes(),
                { "event-type": "object-groups.snapshot", "event-version": "2" },
                topic,
            );

            expect(groups.get("ws-1")).toBeUndefined();
        });

        it("leaves the held groups alone when a snapshot is one part of several", () => {
            const { client, groups } = enabled();
            client.simulateMessage(snapshotBytes(), snapshotHeaders, topic);
            const held = groups.get("ws-1");

            client.simulateMessage(snapshotBytes({ part: 1 }), snapshotHeaders, topic);

            expect(groups.get("ws-1")).toBe(held);
        });

        it("drops a snapshot that does not decode and keeps what is held", () => {
            const { client, groups } = enabled();
            client.simulateMessage(snapshotBytes(), snapshotHeaders, topic);
            const held = groups.get("ws-1");

            expect(() =>
                client.simulateMessage(new Uint8Array([0xff, 0xff, 0xff]), snapshotHeaders, topic),
            ).not.toThrow();

            expect(groups.get("ws-1")).toBe(held);
        });

        it("does not read a snapshot under a type it does not know", () => {
            const { client, groups } = enabled();

            client.simulateMessage(
                snapshotBytes(),
                { "event-type": "weather", "event-version": "1" },
                topic,
            );

            expect(groups.get("ws-1")).toBeUndefined();
        });

        // Group bytes decode as an empty object batch, so an assertion that nothing was emitted
        // proves nothing for them. A valid object batch does: it is emitted only if the headers
        // say it is one.
        it.each(["object-groups.snapshot", "object-groups.changes", "weather"])(
            "does not read an object batch as one when its headers name %s",
            (type) => {
                const { client, emitted } = enabled();

                client.simulateMessage(
                    encodeMultiPayload([buildElementMessage()]),
                    { "event-type": type, "event-version": "1" },
                    topic,
                );

                expect(emitted).toHaveLength(0);
            },
        );

        it("reads a snapshot with no group store bound without failing", () => {
            const client = fakeClient();
            const source = new WebSocketSource("ws-1", client, topic, testProcessor());
            source.enable();

            expect(() =>
                client.simulateMessage(snapshotBytes(), snapshotHeaders, topic),
            ).not.toThrow();
        });
    });

    describe("changes frames", () => {
        const members = (groups: ObjectGroupStore) => [
            ...(groups.get("ws-1")?.groups[0].members ?? []),
        ];

        function enabled() {
            const client = fakeClient();
            const source = new WebSocketSource("ws-1", client, topic, testProcessor());
            const emitted: Element[][] = [];
            const groups = new ObjectGroupStore();
            source.bind((elements) => emitted.push(elements));
            source.bindObjectGroups(groups);
            source.enable();
            const warn = vi
                .spyOn(Logger.get("ws_source"), "warn")
                .mockImplementation(() => undefined);
            const send = (bytes: Uint8Array) =>
                client.simulateMessage(bytes, changesHeaders, topic);
            const snapshot = (revision = 1) =>
                client.simulateMessage(snapshotBytes({ revision }), snapshotHeaders, topic);
            return { client, source, emitted, groups, warn, send, snapshot };
        }

        it("applies the next revision to the held groups and keeps it from the elements handler", () => {
            const { emitted, groups, snapshot, send } = enabled();
            snapshot();

            send(changesBytes(2, [{ joined: { objectId: "obj-2", key: "a" } }]));

            expect(groups.get("ws-1")?.revision).toBe(2);
            expect(members(groups)).toEqual(["obj-1", "obj-2"]);
            expect(emitted).toHaveLength(0);
        });

        it("applies every operation of a frame in order", () => {
            const { groups, snapshot, send } = enabled();
            snapshot();

            send(
                changesBytes(2, [
                    { emptied: "a" },
                    { group: { id: "id-a", key: "a", name: "Renamed" } },
                    { joined: { objectId: "obj-9", key: "a" } },
                ]),
            );

            expect(groups.get("ws-1")?.groups[0]).toMatchObject({ name: "Renamed" });
            expect(members(groups)).toEqual(["obj-9"]);
        });

        it("ignores a frame that arrives before a snapshot, without warning or resubscribing", () => {
            const { client, groups, warn, send } = enabled();

            send(changesBytes(2, [{ joined: { objectId: "obj-2", key: "a" } }]));

            expect(groups.get("ws-1")).toBeUndefined();
            expect(warn).not.toHaveBeenCalled();
            expect(client.resubscribe).not.toHaveBeenCalled();
        });

        it.each([1, 2])(
            "ignores a frame at revision %i when 2 is held, without warning",
            (revision) => {
                const { groups, warn, snapshot, send } = enabled();
                snapshot();
                send(changesBytes(2, [{ joined: { objectId: "obj-2", key: "a" } }]));
                const held = groups.get("ws-1");

                send(changesBytes(revision, [{ joined: { objectId: "obj-3", key: "a" } }]));

                expect(groups.get("ws-1")).toBe(held);
                expect(warn).not.toHaveBeenCalled();
            },
        );

        it("leaves the groups and the revision as they were for a gap, and resubscribes the event topic once", () => {
            const { client, groups, warn, snapshot, send } = enabled();
            snapshot();
            const held = groups.get("ws-1");

            send(changesBytes(3, [{ joined: { objectId: "obj-2", key: "a" } }]));

            expect(groups.get("ws-1")).toBe(held);
            expect(client.resubscribe).toHaveBeenCalledTimes(1);
            expect(client.resubscribe).toHaveBeenCalledWith(topic);
            expect(client.resubscribe).not.toHaveBeenCalledWith(messages);
            expect(warn).toHaveBeenCalledTimes(1);
            expect(String(warn.mock.calls[0][0])).toContain("gap");
        });

        it("leaves the groups and the revision as they were for an operation it cannot read, and resubscribes once", () => {
            const { client, groups, warn, snapshot, send } = enabled();
            snapshot();
            const held = groups.get("ws-1");

            send(unreadableChangesBytes(2));

            expect(groups.get("ws-1")).toBe(held);
            expect(groups.get("ws-1")?.revision).toBe(1);
            expect(client.resubscribe).toHaveBeenCalledTimes(1);
            expect(client.resubscribe).toHaveBeenCalledWith(topic);
            expect(warn).toHaveBeenCalledTimes(1);
            expect(String(warn.mock.calls[0][0])).toContain("unreadable");
        });

        it("does not warn or resubscribe for an unreadable frame that is not ahead of the held revision", () => {
            const { client, warn, snapshot, send } = enabled();
            snapshot(5);

            send(unreadableChangesBytes(5));
            send(unreadableChangesBytes(4));

            expect(warn).not.toHaveBeenCalled();
            expect(client.resubscribe).not.toHaveBeenCalled();
        });

        it("reads the frame after an unreadable one as a gap, so the groups stay as they were", () => {
            const { groups, snapshot, send } = enabled();
            snapshot();
            const held = groups.get("ws-1");

            send(unreadableChangesBytes(2));
            send(changesBytes(3, [{ joined: { objectId: "obj-2", key: "a" } }]));

            expect(groups.get("ws-1")).toBe(held);
        });

        it("warns once while the groups stay behind, and again after a snapshot", () => {
            const { warn, snapshot, send } = enabled();
            snapshot();

            send(changesBytes(3, []));
            send(changesBytes(4, []));
            send(unreadableChangesBytes(5));
            expect(warn).toHaveBeenCalledTimes(1);

            snapshot(10);
            send(changesBytes(12, []));
            expect(warn).toHaveBeenCalledTimes(2);
        });

        it("follows the source again from a new snapshot", () => {
            const { groups, snapshot, send } = enabled();
            snapshot();
            send(changesBytes(3, []));

            snapshot(10);
            send(changesBytes(11, [{ joined: { objectId: "obj-5", key: "a" } }]));

            expect(groups.get("ws-1")?.revision).toBe(11);
            expect(members(groups)).toEqual(["obj-1", "obj-5"]);
        });

        describe("resync", () => {
            const next = () => changesBytes(2, [{ joined: { objectId: "obj-2", key: "a" } }]);
            const gap = (revision: number) => changesBytes(revision, []);

            it("resubscribes once for three bad frames in a row, and again for one after a new snapshot", () => {
                const { client, snapshot, send } = enabled();
                snapshot();

                send(gap(3));
                send(gap(4));
                send(unreadableChangesBytes(5));
                expect(client.resubscribe).toHaveBeenCalledTimes(1);

                snapshot(10);
                send(gap(12));
                expect(client.resubscribe).toHaveBeenCalledTimes(2);
            });

            it("keeps the groups readable while the snapshot is awaited, then follows the one it brings", () => {
                const { groups, snapshot, send } = enabled();
                snapshot();
                send(gap(3));
                const held = groups.get("ws-1");

                send(next());

                expect(groups.get("ws-1")).toBe(held);

                snapshot(10);
                send(changesBytes(11, [{ joined: { objectId: "obj-5", key: "a" } }]));

                expect(groups.get("ws-1")?.revision).toBe(11);
            });

            it("makes the next frame, at the next revision or ahead, ignored and not a resync, once a SUBSCRIBE went out with groups held", () => {
                const { client, groups, warn, snapshot, send } = enabled();
                snapshot();
                const held = groups.get("ws-1");

                client.simulateSubscribed(topic);
                send(next());
                send(gap(7));

                expect(groups.get("ws-1")).toBe(held);
                expect(client.resubscribe).not.toHaveBeenCalled();
                expect(warn).not.toHaveBeenCalled();

                snapshot(7);
                send(changesBytes(8, [{ joined: { objectId: "obj-5", key: "a" } }]));

                expect(groups.get("ws-1")?.revision).toBe(8);
            });

            it("warns that the list stays as held when the snapshot a SUBSCRIBE awaits is refused, and keeps ignoring changes", () => {
                const { client, groups, warn, snapshot, send } = enabled();
                snapshot();
                client.simulateSubscribed(topic);
                const held = groups.get("ws-1");

                client.simulateMessage(
                    snapshotBytes({ part: 1, last: false }),
                    snapshotHeaders,
                    topic,
                );
                send(next());

                expect(groups.get("ws-1")).toBe(held);
                expect(client.resubscribe).not.toHaveBeenCalled();
                expect(warn).toHaveBeenCalledTimes(1);
                expect(String(warn.mock.calls[0][0])).toContain("the snapshot was not read");

                snapshot(7);
                send(changesBytes(8, [{ joined: { objectId: "obj-5", key: "a" } }]));

                expect(groups.get("ws-1")?.revision).toBe(8);
            });

            it("logs the failure and keeps ignoring changes when the snapshot a SUBSCRIBE awaits does not decode", () => {
                const { client, groups, warn, snapshot, send } = enabled();
                snapshot();
                client.simulateSubscribed(topic);
                const held = groups.get("ws-1");

                client.simulateMessage(new Uint8Array([0xff, 0xff, 0xff]), snapshotHeaders, topic);
                send(next());

                expect(groups.get("ws-1")).toBe(held);
                expect(client.resubscribe).not.toHaveBeenCalled();
                expect(warn).toHaveBeenCalledTimes(1);
                expect(String(warn.mock.calls[0][0])).toContain("Failed to decode");

                snapshot(7);
                send(changesBytes(8, [{ joined: { objectId: "obj-5", key: "a" } }]));

                expect(groups.get("ws-1")?.revision).toBe(8);
            });

            it("does not resync for a frame ahead of the held revision right after a disable and enable, before the snapshot", () => {
                // The controller purges a hidden source's groups, so the app does not reach this
                // path; the test pins the source's own contract: enable arms the wait again.
                const { client, source, groups, snapshot, send } = enabled();
                snapshot();
                const held = groups.get("ws-1");

                source.disable();
                source.enable();
                client.simulateSubscribed(topic);
                send(gap(5));

                expect(groups.get("ws-1")).toBe(held);
                expect(client.resubscribe).not.toHaveBeenCalled();
            });

            it("subscribes the event topic with onSubscribe and onError, and the messages topic with neither", () => {
                const { client } = enabled();

                expect(client.subscribe).toHaveBeenCalledWith(topic, expect.any(Function), {
                    onSubscribe: expect.any(Function),
                    onError: expect.any(Function),
                });
                expect(client.subscribe).toHaveBeenCalledWith(messages, expect.any(Function));
            });

            it("does not change the source's state when it resyncs", () => {
                const { client, source, snapshot, send } = enabled();
                const finished = new TextEncoder().encode(
                    JSON.stringify({ source: "ws-1", state: "FINISHED" }),
                );
                client.simulateMessage(finished, undefined, messages);
                snapshot();
                expect(source.state).toBe("enabled");

                send(gap(3));

                expect(client.resubscribe).toHaveBeenCalledOnce();
                expect(source.state).toBe("enabled");
            });
        });

        it("still waits for the snapshot after a SUBSCRIBE went out", () => {
            const { client, groups, warn, snapshot, send } = enabled();
            snapshot();
            const held = groups.get("ws-1");

            client.simulateSubscribed(topic);
            send(changesBytes(2, [{ joined: { objectId: "obj-2", key: "a" } }]));

            expect(groups.get("ws-1")).toBe(held);
            expect(warn).not.toHaveBeenCalled();
        });

        it("drops bytes that do not decode, keeps what is held and still emits objects", () => {
            const { client, emitted, groups, warn, snapshot, send } = enabled();
            snapshot();
            const held = groups.get("ws-1");

            expect(() => send(new Uint8Array([0xff, 0xff, 0xff]))).not.toThrow();
            client.simulateMessage(encodeMultiPayload([buildElementMessage()]), undefined, topic);

            expect(groups.get("ws-1")).toBe(held);
            expect(warn).toHaveBeenCalledTimes(1);
            expect(emitted).toHaveLength(1);
        });

        it("reads a changes frame with no group store bound without failing", () => {
            const client = fakeClient();
            const source = new WebSocketSource("ws-1", client, topic, testProcessor());
            source.enable();

            expect(() =>
                client.simulateMessage(changesBytes(2, []), changesHeaders, topic),
            ).not.toThrow();
        });

        it("ignores a changes frame at another version", () => {
            const { client, groups, snapshot } = enabled();
            snapshot();
            const held = groups.get("ws-1");

            client.simulateMessage(
                changesBytes(2, [{ joined: { objectId: "obj-2", key: "a" } }]),
                { "event-type": "object-groups.changes", "event-version": "2" },
                topic,
            );

            expect(groups.get("ws-1")).toBe(held);
        });
    });

    describe("subscription errors", () => {
        function enabled() {
            const client = fakeClient();
            const source = new WebSocketSource("ws-1", client, topic, testProcessor());
            const groups = new ObjectGroupStore();
            source.bind(() => undefined);
            source.bindObjectGroups(groups);
            source.enable();
            const snapshot = (revision = 1) =>
                client.simulateMessage(snapshotBytes({ revision }), snapshotHeaders, topic);
            const send = (bytes: Uint8Array) =>
                client.simulateMessage(bytes, changesHeaders, topic);
            return { client, source, groups, snapshot, send };
        }

        it("marks the groups denied, and drops them, when the server denies the event topic", () => {
            const { client, groups, snapshot } = enabled();
            snapshot();

            client.simulateError(topic, "SUBSCRIBE_DENIED");

            expect(groups.getStatus("ws-1")).toBe("denied");
            expect(groups.get("ws-1")).toBeUndefined();
        });

        it("marks the groups failed, and keeps them, when the server ends the event topic's subscription", () => {
            const { client, groups, snapshot } = enabled();
            snapshot();
            const held = groups.get("ws-1");

            client.simulateError(topic, "SUBSCRIPTION_FAILED");

            expect(groups.getStatus("ws-1")).toBe("failed");
            expect(groups.get("ws-1")).toBe(held);
        });

        it("ignores a changes frame while the subscription has failed", () => {
            const { client, groups, snapshot, send } = enabled();
            snapshot();
            client.simulateError(topic, "SUBSCRIPTION_FAILED");
            const held = groups.get("ws-1");

            send(changesBytes(2, [{ joined: { objectId: "obj-2", key: "a" } }]));

            expect(groups.get("ws-1")).toBe(held);
            expect(client.resubscribe).not.toHaveBeenCalled();
        });

        it("reads refreshing when a SUBSCRIBE goes out after a failure, and live when its snapshot arrives", () => {
            const { client, groups, snapshot } = enabled();
            snapshot();
            client.simulateError(topic, "SUBSCRIPTION_FAILED");

            client.simulateSubscribed(topic);
            expect(groups.getStatus("ws-1")).toBe("refreshing");

            snapshot(4);
            expect(groups.getStatus("ws-1")).toBe("live");
        });

        it("stays denied through a restored SUBSCRIBE, and reads live only once a snapshot arrives", () => {
            const { client, groups, snapshot } = enabled();
            client.simulateError(topic, "SUBSCRIBE_DENIED");

            client.simulateSubscribed(topic);
            expect(groups.getStatus("ws-1")).toBe("denied");

            snapshot();
            expect(groups.getStatus("ws-1")).toBe("live");
        });

        it.each([
            "SUBSCRIPTION_REVOKED",
            "UNKNOWN_TOPIC",
            "INVALID_TOPIC",
            "INVALID_DESTINATION",
            "INVALID_FRAME",
        ])("leaves the groups as they were for %s", (code) => {
            const { client, groups, snapshot } = enabled();
            snapshot();
            const held = groups.get("ws-1");

            client.simulateError(topic, code);

            expect(groups.getStatus("ws-1")).toBe("live");
            expect(groups.get("ws-1")).toBe(held);
        });

        it("does not change the source's state when the server ends or refuses the topic", () => {
            const { client, source, snapshot } = enabled();
            snapshot();

            client.simulateError(topic, "SUBSCRIPTION_FAILED");
            client.simulateError(topic, "SUBSCRIBE_DENIED");

            expect(source.state).toBe("syncing");
        });

        it("reports an error to no group store without failing when none is bound", () => {
            const client = fakeClient();
            new WebSocketSource("ws-1", client, topic, testProcessor()).enable();

            expect(() => client.simulateError(topic, "SUBSCRIBE_DENIED")).not.toThrow();
            expect(() => client.simulateError(topic, "SUBSCRIPTION_FAILED")).not.toThrow();
        });

        it("registers no error handler for the messages queue", () => {
            const { client } = enabled();

            const calls = vi.mocked(client.subscribe).mock.calls;
            const messagesCall = calls.find(([destination]) => destination === messages);

            expect(messagesCall).toHaveLength(2);
        });
    });

    describe("lifecycle", () => {
        it("subscribes to the correct destination on enable", () => {
            const client = fakeClient();
            const source = new WebSocketSource("ws-1", client, "/topic/test", testProcessor());
            source.enable();

            expect(client.subscribe).toHaveBeenCalledWith("/topic/test", expect.any(Function), {
                onSubscribe: expect.any(Function),
                onError: expect.any(Function),
            });
        });

        it("unsubscribes on disable", () => {
            const client = fakeClient();
            const source = new WebSocketSource("ws-1", client, "/topic/test", testProcessor());
            source.enable();
            source.disable();

            expect(client.unsubscribe).toHaveBeenCalledWith("/topic/test", expect.any(Function));
        });
    });
});
