// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";

import { ObjectGroupStore } from "./ObjectGroupStore";
import type { DecodedObjectGroupsChanges, ObjectGroupOperation } from "./object-group-changes.util";
import type { ObjectGroup, ObjectGroupsState } from "./object-group.util";

function state(revision: number, groups: readonly ObjectGroup[] = []): ObjectGroupsState {
    return { revision, groups };
}

function group(key: string, members: Iterable<string> = []): ObjectGroup {
    return {
        id: `id-${key}`,
        key,
        name: key,
        locked: false,
        retired: false,
        members: new Set(members),
    };
}

describe("ObjectGroupStore", () => {
    it("holds nothing for a source until a snapshot replaces it", () => {
        expect(new ObjectGroupStore().get("source-1")).toBeUndefined();
    });

    it("replaces what it holds for a source and leaves other sources alone", () => {
        const store = new ObjectGroupStore();
        const other = state(3, [group("x")]);
        store.replace("source-2", other);

        store.replace("source-1", state(1, [group("a")]));
        const replacement = state(2, [group("b")]);
        store.replace("source-1", replacement);

        expect(store.get("source-1")).toBe(replacement);
        expect(store.get("source-2")).toBe(other);
    });

    it("clears one source and leaves other sources alone", () => {
        const store = new ObjectGroupStore();
        const other = state(3);
        store.replace("source-1", state(1));
        store.replace("source-2", other);

        store.clear("source-1");

        expect(store.get("source-1")).toBeUndefined();
        expect(store.get("source-2")).toBe(other);
    });

    it("notifies once per replace, not once per group", () => {
        const store = new ObjectGroupStore();
        const listener = vi.fn();
        store.subscribe(listener);

        store.replace("source-1", state(1, [group("a", ["obj-1"]), group("b"), group("c")]));

        expect(listener).toHaveBeenCalledTimes(1);
    });

    it("notifies on clear only when the source held something", () => {
        const store = new ObjectGroupStore();
        const listener = vi.fn();
        store.subscribe(listener);

        store.clear("source-1");
        expect(listener).not.toHaveBeenCalled();

        store.replace("source-1", state(1));
        store.clear("source-1");
        expect(listener).toHaveBeenCalledTimes(2);

        store.clear("source-1");
        expect(listener).toHaveBeenCalledTimes(2);
    });

    it("reads the current state on a subscribe that comes after the snapshot", () => {
        const store = new ObjectGroupStore();
        const held = state(4, [group("a", ["obj-1"])]);
        store.replace("source-1", held);
        const listener = vi.fn();

        store.subscribe(listener);

        expect(store.get("source-1")).toBe(held);
        expect(listener).not.toHaveBeenCalled();
    });

    it("stops notifying a listener once it unsubscribes", () => {
        const store = new ObjectGroupStore();
        const listener = vi.fn();
        const unsubscribe = store.subscribe(listener);

        unsubscribe();
        store.replace("source-1", state(1));

        expect(listener).not.toHaveBeenCalled();
    });

    describe("apply", () => {
        function changes(
            revision: number,
            ...operations: ObjectGroupOperation[]
        ): DecodedObjectGroupsChanges {
            return { kind: "changes", revision, operations };
        }

        const joined = (key: string, objectId: string): ObjectGroupOperation => ({
            kind: "joined",
            key,
            objectId,
        });

        function holding(revision = 5) {
            const store = new ObjectGroupStore();
            store.replace("source-1", state(revision, [group("a", ["obj-1"])]));
            return store;
        }

        it("ignores a frame while no snapshot is held", () => {
            const store = new ObjectGroupStore();
            const listener = vi.fn();
            store.subscribe(listener);

            expect(store.apply("source-1", changes(2, joined("a", "obj-1")))).toBe("ignored");

            expect(store.get("source-1")).toBeUndefined();
            expect(listener).not.toHaveBeenCalled();
        });

        it.each([5, 4, 1, 0])("ignores a frame at revision %i when 5 is held", (revision) => {
            const store = holding(5);
            const before = store.get("source-1");
            const listener = vi.fn();
            store.subscribe(listener);

            expect(store.apply("source-1", changes(revision, joined("a", "obj-9")))).toBe(
                "ignored",
            );

            expect(store.get("source-1")).toBe(before);
            expect(listener).not.toHaveBeenCalled();
        });

        it("applies a frame exactly one above the held revision and holds its revision", () => {
            const store = holding(5);

            expect(store.apply("source-1", changes(6, joined("a", "obj-2")))).toBe("applied");

            const held = store.get("source-1");
            expect(held?.revision).toBe(6);
            expect([...(held?.groups[0].members ?? [])]).toEqual(["obj-1", "obj-2"]);
        });

        it("takes the next frame after one it applied, and ignores a repeat of it", () => {
            const store = holding(5);

            store.apply("source-1", changes(6, joined("a", "obj-2")));

            expect(store.apply("source-1", changes(6, joined("a", "obj-3")))).toBe("ignored");
            expect(store.apply("source-1", changes(7, joined("a", "obj-3")))).toBe("applied");
            expect(store.get("source-1")?.revision).toBe(7);
        });

        it.each([7, 8, 1000])(
            "reports a gap for revision %i when 5 is held and applies nothing",
            (revision) => {
                const store = holding(5);
                const before = store.get("source-1");
                const listener = vi.fn();
                store.subscribe(listener);

                expect(store.apply("source-1", changes(revision, joined("a", "obj-2")))).toBe(
                    "gap",
                );

                expect(store.get("source-1")).toBe(before);
                expect(listener).not.toHaveBeenCalled();
            },
        );

        it("applies nothing and keeps the revision for an unreadable frame ahead of the held one", () => {
            const store = holding(5);
            const before = store.get("source-1");
            const listener = vi.fn();
            store.subscribe(listener);

            expect(store.apply("source-1", { kind: "unreadable", revision: 6 })).toBe("unreadable");
            expect(store.apply("source-1", { kind: "unreadable", revision: 9 })).toBe("unreadable");

            expect(store.get("source-1")).toBe(before);
            expect(listener).not.toHaveBeenCalled();
        });

        it("ignores an unreadable frame that is not ahead, or that arrives with nothing held", () => {
            const store = holding(5);

            expect(store.apply("source-1", { kind: "unreadable", revision: 5 })).toBe("ignored");
            expect(store.apply("source-1", { kind: "unreadable", revision: 3 })).toBe("ignored");
            expect(
                new ObjectGroupStore().apply("source-1", { kind: "unreadable", revision: 6 }),
            ).toBe("ignored");
        });

        it("notifies once for an applied frame however many operations it holds", () => {
            const store = holding(5);
            const listener = vi.fn();
            store.subscribe(listener);

            store.apply(
                "source-1",
                changes(6, joined("a", "obj-2"), joined("a", "obj-3"), joined("a", "obj-4")),
            );

            expect(listener).toHaveBeenCalledTimes(1);
        });

        it("advances the revision for a frame with no operations and keeps the same groups", () => {
            const store = holding(5);
            const groups = store.get("source-1")?.groups;
            const listener = vi.fn();
            store.subscribe(listener);

            expect(store.apply("source-1", changes(6))).toBe("applied");

            expect(store.get("source-1")?.revision).toBe(6);
            expect(store.get("source-1")?.groups).toBe(groups);
            expect(store.apply("source-1", changes(6))).toBe("ignored");
            expect(store.apply("source-1", changes(7))).toBe("applied");
            expect(listener).toHaveBeenCalledTimes(2);
        });

        it("keeps the groups as the same array for a frame that names only keys it does not hold", () => {
            const store = holding(5);
            const groups = store.get("source-1")?.groups;

            store.apply("source-1", changes(6, joined("ghost", "obj-2")));

            expect(store.get("source-1")?.revision).toBe(6);
            expect(store.get("source-1")?.groups).toBe(groups);
        });

        it("leaves other sources alone", () => {
            const store = holding(5);
            const other = state(5, [group("x")]);
            store.replace("source-2", other);

            store.apply("source-1", changes(6, joined("a", "obj-2")));

            expect(store.get("source-2")).toBe(other);
        });

        it("ignores frames after the source is cleared", () => {
            const store = holding(5);

            store.clear("source-1");

            expect(store.apply("source-1", changes(6, joined("a", "obj-2")))).toBe("ignored");
            expect(store.get("source-1")).toBeUndefined();
        });

        it("ignores a frame at the old revision after a snapshot at a higher one replaces the state", () => {
            const store = holding(5);

            store.replace("source-1", state(9, [group("a")]));

            expect(store.apply("source-1", changes(6, joined("a", "obj-2")))).toBe("ignored");
            expect(store.apply("source-1", changes(10, joined("a", "obj-2")))).toBe("applied");
        });

        it("compares a revision above 2^31 numerically", () => {
            const store = new ObjectGroupStore();
            const base = 2 ** 31 + 5;
            store.replace("source-1", state(base, [group("a")]));

            expect(store.apply("source-1", changes(base + 1, joined("a", "obj-1")))).toBe(
                "applied",
            );
            expect(store.apply("source-1", changes(base + 3))).toBe("gap");
        });
    });

    describe("awaitSnapshot", () => {
        const joined: ObjectGroupOperation = { kind: "joined", key: "a", objectId: "obj-2" };
        const changes = (revision: number): DecodedObjectGroupsChanges => ({
            kind: "changes",
            revision,
            operations: [joined],
        });

        function holding(revision = 5) {
            const store = new ObjectGroupStore();
            store.replace("source-1", state(revision, [group("a", ["obj-1"])]));
            return store;
        }

        it("keeps the held groups readable as the same instance, and notifies once that they are refreshing", () => {
            const store = holding();
            const held = store.get("source-1");
            const listener = vi.fn();
            store.subscribe(listener);

            store.awaitSnapshot("source-1");

            expect(store.get("source-1")).toBe(held);
            expect(store.getStatus("source-1")).toBe("refreshing");
            expect(listener).toHaveBeenCalledTimes(1);
        });

        it("notifies when a wait starts and not again for one already started", () => {
            const store = holding();
            const listener = vi.fn();
            store.subscribe(listener);

            store.awaitSnapshot("source-1");
            store.awaitSnapshot("source-1");

            expect(listener).toHaveBeenCalledTimes(1);
        });

        it("says nothing for a source that holds nothing", () => {
            const store = new ObjectGroupStore();
            const listener = vi.fn();
            store.subscribe(listener);

            store.awaitSnapshot("source-1");

            expect(store.getStatus("source-1")).toBe("waiting");
            expect(listener).not.toHaveBeenCalled();
        });

        it("ignores every frame while waiting: the next revision, a gap, and an unreadable one", () => {
            const store = holding(5);
            const held = store.get("source-1");
            store.awaitSnapshot("source-1");
            const listener = vi.fn();
            store.subscribe(listener);

            expect(store.apply("source-1", changes(6))).toBe("ignored");
            expect(store.apply("source-1", changes(8))).toBe("ignored");
            expect(store.apply("source-1", { kind: "unreadable", revision: 6 })).toBe("ignored");

            expect(store.get("source-1")).toBe(held);
            expect(listener).not.toHaveBeenCalled();
        });

        it("does not hold up the changes that follow a source's first snapshot when marked before it", () => {
            const store = new ObjectGroupStore();
            const listener = vi.fn();
            store.subscribe(listener);

            store.awaitSnapshot("source-1");
            store.replace("source-1", state(5, [group("a")]));

            expect(listener).toHaveBeenCalledTimes(1);
            expect(store.apply("source-1", changes(6))).toBe("applied");
        });

        it("ends when a snapshot replaces what is held, and the next frame must follow its revision", () => {
            const store = holding(5);
            store.awaitSnapshot("source-1");

            store.replace("source-1", state(9, [group("a")]));

            expect(store.apply("source-1", changes(6))).toBe("ignored");
            expect(store.apply("source-1", changes(11))).toBe("gap");
            expect(store.apply("source-1", changes(10))).toBe("applied");
        });

        it("ends when the source is cleared, so a later snapshot is followed normally", () => {
            const store = holding(5);
            store.awaitSnapshot("source-1");

            store.clear("source-1");
            store.replace("source-1", state(3, [group("a")]));

            expect(store.apply("source-1", changes(4))).toBe("applied");
        });

        it("is per source", () => {
            const store = holding(5);
            store.replace("source-2", state(5, [group("a")]));

            store.awaitSnapshot("source-1");

            expect(store.apply("source-1", changes(6))).toBe("ignored");
            expect(store.apply("source-2", changes(6))).toBe("applied");
        });

        it("is one wait however many times it is marked", () => {
            const store = holding(5);

            store.awaitSnapshot("source-1");
            store.awaitSnapshot("source-1");
            store.replace("source-1", state(5, [group("a")]));

            expect(store.apply("source-1", changes(6))).toBe("applied");
        });
    });

    describe("getStatus", () => {
        it("reads waiting, live, refreshing, then live again and waiting again", () => {
            const store = new ObjectGroupStore();
            expect(store.getStatus("source-1")).toBe("waiting");

            store.replace("source-1", state(1));
            expect(store.getStatus("source-1")).toBe("live");

            store.awaitSnapshot("source-1");
            expect(store.getStatus("source-1")).toBe("refreshing");

            store.replace("source-1", state(2));
            expect(store.getStatus("source-1")).toBe("live");

            store.clear("source-1");
            expect(store.getStatus("source-1")).toBe("waiting");
        });

        it("is per source", () => {
            const store = new ObjectGroupStore();
            store.replace("source-1", state(1));
            store.replace("source-2", state(1));

            store.awaitSnapshot("source-1");

            expect(store.getStatus("source-1")).toBe("refreshing");
            expect(store.getStatus("source-2")).toBe("live");
        });
    });

    describe("markFailed", () => {
        const changes = (revision: number): DecodedObjectGroupsChanges => ({
            kind: "changes",
            revision,
            operations: [{ kind: "joined", key: "a", objectId: "obj-2" }],
        });

        function holding(revision = 5) {
            const store = new ObjectGroupStore();
            store.replace("source-1", state(revision, [group("a", ["obj-1"])]));
            return store;
        }

        it("keeps the held groups readable as the same instance, and notifies once", () => {
            const store = holding();
            const held = store.get("source-1");
            const listener = vi.fn();
            store.subscribe(listener);

            store.markFailed("source-1");

            expect(store.get("source-1")).toBe(held);
            expect(store.getStatus("source-1")).toBe("failed");
            expect(listener).toHaveBeenCalledTimes(1);
        });

        it("does nothing, and says nothing, for a source that has already failed", () => {
            const store = holding();
            store.markFailed("source-1");
            const listener = vi.fn();
            store.subscribe(listener);

            store.markFailed("source-1");

            expect(listener).not.toHaveBeenCalled();
        });

        it("reads failed for a source that holds nothing", () => {
            const store = new ObjectGroupStore();

            store.markFailed("source-1");

            expect(store.get("source-1")).toBeUndefined();
            expect(store.getStatus("source-1")).toBe("failed");
        });

        it("ignores every frame while the source has failed", () => {
            const store = holding(5);
            const held = store.get("source-1");
            store.markFailed("source-1");

            expect(store.apply("source-1", changes(6))).toBe("ignored");
            expect(store.apply("source-1", changes(9))).toBe("ignored");

            expect(store.get("source-1")).toBe(held);
        });

        it("ends when a snapshot replaces what is held, and the next frame must follow its revision", () => {
            const store = holding(5);
            store.markFailed("source-1");

            store.replace("source-1", state(9, [group("a")]));

            expect(store.getStatus("source-1")).toBe("live");
            expect(store.apply("source-1", changes(10))).toBe("applied");
        });

        it("ends when the source is cleared, and the clear notifies", () => {
            const store = new ObjectGroupStore();
            store.markFailed("source-1");
            const listener = vi.fn();
            store.subscribe(listener);

            store.clear("source-1");

            expect(store.getStatus("source-1")).toBe("waiting");
            expect(listener).toHaveBeenCalledTimes(1);
        });

        it("ends with the SUBSCRIBE that retries it, so held groups read refreshing, notifying once", () => {
            const store = holding();
            store.markFailed("source-1");
            const listener = vi.fn();
            store.subscribe(listener);

            store.awaitSnapshot("source-1");

            expect(store.getStatus("source-1")).toBe("refreshing");
            expect(listener).toHaveBeenCalledTimes(1);
        });

        it("ends with the SUBSCRIBE that retries it, so a source holding nothing reads waiting", () => {
            const store = new ObjectGroupStore();
            store.markFailed("source-1");

            store.awaitSnapshot("source-1");

            expect(store.getStatus("source-1")).toBe("waiting");
        });

        it("keeps a wait that was already started, so the retry's frames are still ignored", () => {
            const store = holding(5);
            store.awaitSnapshot("source-1");
            store.markFailed("source-1");

            store.awaitSnapshot("source-1");

            expect(store.getStatus("source-1")).toBe("refreshing");
            expect(store.apply("source-1", changes(6))).toBe("ignored");
        });

        it("is per source", () => {
            const store = holding();
            store.replace("source-2", state(5, [group("a")]));

            store.markFailed("source-1");

            expect(store.getStatus("source-2")).toBe("live");
            expect(store.apply("source-2", changes(6))).toBe("applied");
        });
    });

    describe("markDenied", () => {
        const changes = (revision: number): DecodedObjectGroupsChanges => ({
            kind: "changes",
            revision,
            operations: [{ kind: "joined", key: "a", objectId: "obj-2" }],
        });

        function holding(revision = 5) {
            const store = new ObjectGroupStore();
            store.replace("source-1", state(revision, [group("a", ["obj-1"])]));
            return store;
        }

        it("drops what is held for the source and notifies once", () => {
            const store = holding();
            const listener = vi.fn();
            store.subscribe(listener);

            store.markDenied("source-1");

            expect(store.get("source-1")).toBeUndefined();
            expect(store.getStatus("source-1")).toBe("denied");
            expect(listener).toHaveBeenCalledTimes(1);
        });

        it("reads denied for a source that held nothing", () => {
            const store = new ObjectGroupStore();

            store.markDenied("source-1");

            expect(store.getStatus("source-1")).toBe("denied");
        });

        it("does nothing, and says nothing, for a source that is already denied", () => {
            const store = holding();
            store.markDenied("source-1");
            const listener = vi.fn();
            store.subscribe(listener);

            store.markDenied("source-1");

            expect(listener).not.toHaveBeenCalled();
        });

        it("stays denied through the SUBSCRIBE a reconnect restores, without notifying", () => {
            const store = holding();
            store.markDenied("source-1");
            const listener = vi.fn();
            store.subscribe(listener);

            store.awaitSnapshot("source-1");

            expect(store.getStatus("source-1")).toBe("denied");
            expect(listener).not.toHaveBeenCalled();
        });

        it("is not undone by a failure", () => {
            const store = holding();
            store.markDenied("source-1");

            store.markFailed("source-1");

            expect(store.getStatus("source-1")).toBe("denied");
        });

        it("ignores every frame", () => {
            const store = holding(5);
            store.markDenied("source-1");

            expect(store.apply("source-1", changes(6))).toBe("ignored");
            expect(store.get("source-1")).toBeUndefined();
        });

        it("ends when a snapshot arrives, and the next frame must follow its revision", () => {
            const store = holding(5);
            store.markDenied("source-1");

            store.replace("source-1", state(9, [group("a")]));

            expect(store.getStatus("source-1")).toBe("live");
            expect(store.apply("source-1", changes(10))).toBe("applied");
        });

        it("drops a wait that was in progress, so the first snapshot after it is followed normally", () => {
            const store = holding(5);
            store.awaitSnapshot("source-1");
            store.markDenied("source-1");

            store.replace("source-1", state(3, [group("a")]));

            expect(store.apply("source-1", changes(4))).toBe("applied");
        });

        it("ends when the source is cleared, and the clear notifies", () => {
            const store = holding();
            store.markDenied("source-1");
            const listener = vi.fn();
            store.subscribe(listener);

            store.clear("source-1");

            expect(store.getStatus("source-1")).toBe("waiting");
            expect(listener).toHaveBeenCalledTimes(1);
        });

        it("is per source", () => {
            const store = holding();
            store.replace("source-2", state(5, [group("a")]));

            store.markDenied("source-1");

            expect(store.getStatus("source-2")).toBe("live");
            expect(store.get("source-2")?.revision).toBe(5);
        });
    });
});
