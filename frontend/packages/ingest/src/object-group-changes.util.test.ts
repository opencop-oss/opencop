// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { objectgroup } from "@opencop/proto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
    applyObjectGroupOperations,
    decodeObjectGroupsChanges,
    type ObjectGroupOperation,
} from "./object-group-changes.util";
import type { ObjectGroup } from "./object-group.util";

const { ObjectGroupsChanges, ObjectGroupState } = objectgroup.v1;

afterEach(() => {
    vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function encode(
    revision: number,
    operations: objectgroup.v1.ObjectGroupOperation.$Properties[],
): Uint8Array {
    return ObjectGroupsChanges.encode({ revision, operations }).finish();
}

function info(
    key: string,
    overrides: objectgroup.v1.ObjectGroupInfo.$Properties = {},
): objectgroup.v1.ObjectGroupInfo.$Properties {
    return {
        id: `id-${key}`,
        key,
        name: key,
        locked: false,
        state: ObjectGroupState.OBJECT_GROUP_STATE_ACTIVE,
        ...overrides,
    };
}

/** A held group, named by its key unless told otherwise. */
function held(key: string, members: Iterable<string> = [], overrides: Partial<ObjectGroup> = {}) {
    return {
        id: `id-${key}`,
        key,
        name: key,
        locked: false,
        retired: false,
        members: new Set(members),
        ...overrides,
    } satisfies ObjectGroup;
}

/** A group's own fields, as a `group` operation carries them. */
function ownFields(key: string, overrides: Partial<ObjectGroup> = {}) {
    const { id, name, locked, retired } = held(key, [], overrides);
    return { id, key: overrides.key ?? key, name, locked, retired };
}

const op = {
    group: (key: string, overrides: Partial<ObjectGroup> = {}): ObjectGroupOperation => ({
        kind: "group",
        group: ownFields(key, overrides),
    }),
    members: (key: string, ...objectIds: string[]): ObjectGroupOperation => ({
        kind: "members",
        key,
        objectIds,
    }),
    joined: (key: string, objectId: string): ObjectGroupOperation => ({
        kind: "joined",
        key,
        objectId,
    }),
    left: (key: string, objectId: string): ObjectGroupOperation => ({
        kind: "left",
        key,
        objectId,
    }),
    emptied: (key: string): ObjectGroupOperation => ({ kind: "emptied", key }),
    removed: (key: string): ObjectGroupOperation => ({ kind: "group-removed", key }),
};

function members(groups: readonly ObjectGroup[], key: string): string[] | undefined {
    const group = groups.find((candidate) => candidate.key === key);
    return group && [...group.members].sort();
}

// ---------------------------------------------------------------------------
// Decoding
// ---------------------------------------------------------------------------

describe("decodeObjectGroupsChanges", () => {
    it("reads each of the six operations into its plain form", () => {
        const decoded = decodeObjectGroupsChanges(
            encode(2, [
                { group: info("a", { name: "Alpha", locked: true }) },
                { members: { key: "a", members: [{ objectId: "o1" }, { objectId: "o2" }] } },
                { joined: { objectId: "o3", key: "a" } },
                { left: { objectId: "o1", key: "a" } },
                { emptied: "b" },
                { groupRemoved: "c" },
            ]),
        );

        expect(decoded).toEqual({
            kind: "changes",
            revision: 2,
            operations: [
                {
                    kind: "group",
                    group: ownFields("a", { name: "Alpha", locked: true }),
                },
                { kind: "members", key: "a", objectIds: ["o1", "o2"] },
                { kind: "joined", key: "a", objectId: "o3" },
                { kind: "left", key: "a", objectId: "o1" },
                { kind: "emptied", key: "b" },
                { kind: "group-removed", key: "c" },
            ],
        });
    });

    it("reads a frame with no operations as changes", () => {
        expect(decodeObjectGroupsChanges(encode(5, []))).toEqual({
            kind: "changes",
            revision: 5,
            operations: [],
        });
    });

    it("reads a revision above 2^31 as a number", () => {
        const revision = 2 ** 31 + 5;

        const decoded = decodeObjectGroupsChanges(encode(revision, []));

        expect(typeof decoded.revision).toBe("number");
        expect(decoded.revision).toBe(revision);
    });

    // Node's decoder gives an int64 as a `Long`, so the case above reads that shape. A runtime whose
    // decoder gives a plain number is stood in for by what the decoder returns.
    it("reads a revision the decoder gives as a plain number", () => {
        vi.spyOn(ObjectGroupsChanges, "decode").mockReturnValue(
            ObjectGroupsChanges.create({ revision: 2 ** 31 + 5 }),
        );

        expect(decodeObjectGroupsChanges(new Uint8Array()).revision).toBe(2 ** 31 + 5);
    });

    it("reads a group state it does not know, or leaves unset, as active", () => {
        const decoded = decodeObjectGroupsChanges(
            encode(2, [
                { group: info("known", { state: 7 as objectgroup.v1.ObjectGroupState }) },
                {
                    group: info("unset", {
                        state: ObjectGroupState.OBJECT_GROUP_STATE_UNSPECIFIED,
                    }),
                },
                {
                    group: info("retired", {
                        state: ObjectGroupState.OBJECT_GROUP_STATE_RETIRED,
                    }),
                },
            ]),
        );

        expect(decoded.kind).toBe("changes");
        const groups =
            decoded.kind === "changes"
                ? decoded.operations.map((operation) =>
                      operation.kind === "group" ? operation.group.retired : undefined,
                  )
                : [];
        expect(groups).toEqual([false, false, true]);
    });

    // A field number the contract has not defined yet decodes as an operation with no kind set.
    // Field 99 holding a length-delimited value stands in for a kind added after this client.
    const unknownOperation = Uint8Array.of(0x9a, 0x06, 0x01, 0x78);

    function frameWith(...operations: Uint8Array[]): Uint8Array {
        const bytes: number[] = [0x10, 0x07]; // revision (field 2) = 7
        for (const operation of operations) {
            bytes.push(0x1a, operation.length, ...operation); // operations (field 3)
        }
        return Uint8Array.from(bytes);
    }

    it("reads a frame holding an operation of an unknown field number as unreadable", () => {
        expect(decodeObjectGroupsChanges(frameWith(unknownOperation))).toEqual({
            kind: "unreadable",
            revision: 7,
        });
    });

    it("reads a frame holding an operation with no kind set as unreadable", () => {
        expect(decodeObjectGroupsChanges(frameWith(new Uint8Array()))).toEqual({
            kind: "unreadable",
            revision: 7,
        });
    });

    it("reads a frame holding a group with no key as unreadable", () => {
        const keyless = objectgroup.v1.ObjectGroupOperation.encode({
            group: { id: "id-x", name: "X" },
        }).finish();

        expect(decodeObjectGroupsChanges(frameWith(keyless))).toEqual({
            kind: "unreadable",
            revision: 7,
        });
    });

    it("reads a frame holding an empty group as unreadable", () => {
        const empty = objectgroup.v1.ObjectGroupOperation.encode({ group: {} }).finish();

        expect(decodeObjectGroupsChanges(frameWith(empty))).toEqual({
            kind: "unreadable",
            revision: 7,
        });
    });

    it("reads a frame as unreadable when a group with no key is among readable operations", () => {
        const readable = objectgroup.v1.ObjectGroupOperation.encode({
            group: info("a"),
        }).finish();
        const keyless = objectgroup.v1.ObjectGroupOperation.encode({
            group: { id: "id-x", name: "X" },
        }).finish();

        expect(decodeObjectGroupsChanges(frameWith(readable, keyless, readable))).toEqual({
            kind: "unreadable",
            revision: 7,
        });
    });

    it("reads a frame as unreadable when one operation among readable ones is", () => {
        const readable = objectgroup.v1.ObjectGroupOperation.encode({
            emptied: "a",
        }).finish();

        expect(decodeObjectGroupsChanges(frameWith(readable, unknownOperation, readable))).toEqual({
            kind: "unreadable",
            revision: 7,
        });
    });

    it("throws on bytes that do not decode", () => {
        expect(() => decodeObjectGroupsChanges(new Uint8Array([0xff, 0xff, 0xff]))).toThrow();
    });
});

// ---------------------------------------------------------------------------
// Applying
// ---------------------------------------------------------------------------

describe("applyObjectGroupOperations", () => {
    describe("group", () => {
        it("adds a group whose key is not held, with no members", () => {
            const next = applyObjectGroupOperations([held("a")], [op.group("b")]);

            expect(next.map((group) => group.key)).toEqual(["a", "b"]);
            expect(members(next, "b")).toEqual([]);
        });

        it("replaces the name, lock and state of a held group and keeps its members", () => {
            const next = applyObjectGroupOperations(
                [held("a", ["o1", "o2"])],
                [op.group("a", { name: "Renamed", locked: true, retired: true })],
            );

            expect(next).toHaveLength(1);
            expect(next[0]).toMatchObject({
                id: "id-a",
                name: "Renamed",
                locked: true,
                retired: true,
            });
            expect(members(next, "a")).toEqual(["o1", "o2"]);
        });

        it("replaces a group under a held key with a new id, keeping the members until told otherwise", () => {
            const next = applyObjectGroupOperations(
                [held("a", ["o1"])],
                [op.group("a", { id: "id-new" })],
            );

            expect(next.map((group) => group.id)).toEqual(["id-new"]);
            expect(members(next, "a")).toEqual(["o1"]);
        });

        it("keeps the groups sorted by name, then key, after a rename and an add", () => {
            const next = applyObjectGroupOperations(
                [held("a", [], { name: "Alpha" }), held("b", [], { name: "Bravo" })],
                [
                    op.group("a", { name: "Zulu" }),
                    op.group("c", { name: "Bravo" }),
                    op.group("d", { name: "Aardvark" }),
                ],
            );

            expect(next.map((group) => group.key)).toEqual(["d", "b", "c", "a"]);
        });

        it("keeps the object of a group an identical operation did not change", () => {
            const groups = [held("a", ["o1"])];

            expect(applyObjectGroupOperations(groups, [op.group("a")])).toBe(groups);
        });
    });

    describe("members", () => {
        it("replaces the member set of a held group, and the set may become empty", () => {
            const groups = [held("a", ["o1", "o2"]), held("b", ["o3"])];

            const replaced = applyObjectGroupOperations(groups, [op.members("a", "o2", "o9")]);
            const emptied = applyObjectGroupOperations(groups, [op.members("a")]);

            expect(members(replaced, "a")).toEqual(["o2", "o9"]);
            expect(members(emptied, "a")).toEqual([]);
        });

        it("ignores a key that is not held", () => {
            const groups = [held("a", ["o1"])];

            const next = applyObjectGroupOperations(groups, [op.members("ghost", "o1")]);

            expect(next).toBe(groups);
        });
    });

    describe("joined and left", () => {
        it("adds an object to a group's set and removes it again", () => {
            const joined = applyObjectGroupOperations([held("a", ["o1"])], [op.joined("a", "o2")]);
            const left = applyObjectGroupOperations(joined, [op.left("a", "o1")]);

            expect(members(joined, "a")).toEqual(["o1", "o2"]);
            expect(members(left, "a")).toEqual(["o2"]);
        });

        it("treats a repeated join, and the leave of a non-member, as no change", () => {
            const groups = [held("a", ["o1"])];

            expect(applyObjectGroupOperations(groups, [op.joined("a", "o1")])).toBe(groups);
            expect(applyObjectGroupOperations(groups, [op.left("a", "o9")])).toBe(groups);
        });

        it("ignores a key that is not held", () => {
            const groups = [held("a")];

            expect(applyObjectGroupOperations(groups, [op.joined("ghost", "o1")])).toBe(groups);
            expect(applyObjectGroupOperations(groups, [op.left("ghost", "o1")])).toBe(groups);
        });
    });

    describe("emptied", () => {
        it("empties the set and keeps the group", () => {
            const next = applyObjectGroupOperations([held("a", ["o1", "o2"])], [op.emptied("a")]);

            expect(next.map((group) => group.key)).toEqual(["a"]);
            expect(members(next, "a")).toEqual([]);
        });

        it("ignores a key that is not held, and an already empty group", () => {
            const groups = [held("a")];

            expect(applyObjectGroupOperations(groups, [op.emptied("ghost")])).toBe(groups);
            expect(applyObjectGroupOperations(groups, [op.emptied("a")])).toBe(groups);
        });
    });

    describe("group-removed", () => {
        it("drops the group and its members, and leaves the others alone", () => {
            const keep = held("b", ["o2"]);

            const next = applyObjectGroupOperations([held("a", ["o1"]), keep], [op.removed("a")]);

            expect(next).toEqual([keep]);
            expect(next[0]).toBe(keep);
        });

        it("does nothing for a key that is not held", () => {
            const groups = [held("a")];

            expect(applyObjectGroupOperations(groups, [op.removed("ghost")])).toBe(groups);
        });
    });

    describe("order within a frame", () => {
        it("applies `emptied` then `joined`: the object is the only member", () => {
            const next = applyObjectGroupOperations(
                [held("a", ["o1", "o2"])],
                [op.emptied("a"), op.joined("a", "o3")],
            );

            expect(members(next, "a")).toEqual(["o3"]);
        });

        it("applies `emptied`, a retired `group`, an active `group`, then `joined`", () => {
            const next = applyObjectGroupOperations(
                [held("a", ["o1"])],
                [
                    op.emptied("a"),
                    op.group("a", { retired: true }),
                    op.group("a", { retired: false }),
                    op.joined("a", "o2"),
                ],
            );

            expect(next[0].retired).toBe(false);
            expect(members(next, "a")).toEqual(["o2"]);
        });

        it("applies `group` then `members`: a new group holds the listed members", () => {
            const next = applyObjectGroupOperations(
                [],
                [op.group("a"), op.members("a", "o1", "o2")],
            );

            expect(members(next, "a")).toEqual(["o1", "o2"]);
        });

        it("applies `left` then `joined` and `joined` then `left` in the order given", () => {
            const start = [held("a", ["o1"])];

            const leftThenJoined = applyObjectGroupOperations(start, [
                op.left("a", "o1"),
                op.joined("a", "o1"),
            ]);
            const joinedThenLeft = applyObjectGroupOperations(start, [
                op.joined("a", "o1"),
                op.left("a", "o1"),
            ]);

            expect(members(leftThenJoined, "a")).toEqual(["o1"]);
            expect(members(joinedThenLeft, "a")).toEqual([]);
        });

        it("applies `joined`, `group`, `members` with none, then `left`", () => {
            const next = applyObjectGroupOperations(
                [held("a", ["o1"])],
                [
                    op.joined("a", "o2"),
                    op.group("a", { name: "Renamed" }),
                    op.members("a"),
                    op.left("a", "o2"),
                ],
            );

            expect(next[0].name).toBe("Renamed");
            expect(members(next, "a")).toEqual([]);
        });

        it("replaces a group by `emptied`, `group` with a new id and `members`, without a removal", () => {
            const next = applyObjectGroupOperations(
                [held("a", ["o1", "o2"])],
                [op.emptied("a"), op.group("a", { id: "id-new" }), op.members("a", "o3")],
            );

            expect(next.map((group) => group.id)).toEqual(["id-new"]);
            expect(members(next, "a")).toEqual(["o3"]);
        });

        it("applies a removal and a later group under the same key as a new, empty group", () => {
            const next = applyObjectGroupOperations(
                [held("a", ["o1"])],
                [op.removed("a"), op.group("a", { id: "id-new" })],
            );

            expect(next.map((group) => group.id)).toEqual(["id-new"]);
            expect(members(next, "a")).toEqual([]);
        });
    });

    describe("what comes back", () => {
        it("gives the same state when the same operations are applied again", () => {
            const operations = [
                op.group("a", { name: "Renamed" }),
                op.members("a", "o1", "o2"),
                op.joined("a", "o3"),
                op.group("b"),
            ];

            const once = applyObjectGroupOperations([held("a")], operations);
            const twice = applyObjectGroupOperations(once, operations);

            expect(twice).toEqual(once);
        });

        it("never changes the groups or sets it was given", () => {
            const original = held("a", ["o1"]);
            const groups = Object.freeze([original]);
            Object.freeze(original);
            Object.freeze(original.members);

            const next = applyObjectGroupOperations(groups, [
                op.joined("a", "o2"),
                op.group("a", { name: "Renamed" }),
                op.group("b"),
                op.removed("a"),
            ]);

            expect(next.map((group) => group.key)).toEqual(["b"]);
            expect([...original.members]).toEqual(["o1"]);
            expect(original.name).toBe("a");
            expect(groups).toEqual([original]);
        });

        it("keeps the object, and the member set, of every group it did not change", () => {
            const untouched = held("a", ["o1"]);
            const touched = held("b", ["o2"]);

            const next = applyObjectGroupOperations([untouched, touched], [op.joined("b", "o3")]);

            expect(next[0]).toBe(untouched);
            expect(next[1]).not.toBe(touched);
            expect(next[1].members).not.toBe(touched.members);
        });

        it("gives the same array for a frame with no operations", () => {
            const groups = [held("a")];

            expect(applyObjectGroupOperations(groups, [])).toBe(groups);
        });

        it("gives one state for a frame of 30,000 joins", () => {
            const joins = Array.from({ length: 30_000 }, (_, index) => op.joined("a", `o${index}`));

            const next = applyObjectGroupOperations([held("a")], joins);

            expect(next[0].members.size).toBe(30_000);
        });
    });
});
