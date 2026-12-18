// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { objectgroup } from "@opencop/proto";
import { afterEach, describe, expect, it, vi } from "vitest";

import { decodeObjectGroupsSnapshot } from "./object-group.util";

const { ObjectGroupState, ObjectGroupsSnapshot } = objectgroup.v1;

function group(
    key: string,
    overrides: Partial<objectgroup.v1.ObjectGroupInfo.$Properties> = {},
): objectgroup.v1.ObjectGroupInfo.$Properties {
    return {
        id: `id-${key}`,
        key,
        name: `Group ${key}`,
        locked: false,
        state: ObjectGroupState.OBJECT_GROUP_STATE_ACTIVE,
        ...overrides,
    };
}

function members(
    key: string,
    ...objectIds: string[]
): objectgroup.v1.ObjectGroupMembers.$Properties {
    return { key, members: objectIds.map((objectId) => ({ objectId })) };
}

function encode(snapshot: objectgroup.v1.ObjectGroupsSnapshot.$Properties): Uint8Array {
    return ObjectGroupsSnapshot.encode({ part: 0, last: true, ...snapshot }).finish();
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe("decodeObjectGroupsSnapshot", () => {
    it("reads a snapshot into groups with their members", () => {
        const state = decodeObjectGroupsSnapshot(
            encode({
                revision: 7,
                groups: [group("a", { locked: true }), group("b")],
                memberships: [members("a", "obj-1", "obj-2"), members("b", "obj-3")],
            }),
        );

        expect(state?.revision).toBe(7);
        expect(state?.groups).toEqual([
            {
                id: "id-a",
                key: "a",
                name: "Group a",
                locked: true,
                retired: false,
                members: new Set(["obj-1", "obj-2"]),
            },
            {
                id: "id-b",
                key: "b",
                name: "Group b",
                locked: false,
                retired: false,
                members: new Set(["obj-3"]),
            },
        ]);
    });

    it("reads the empty snapshot of a source with no groups", () => {
        expect(decodeObjectGroupsSnapshot(encode({ revision: 0 }))).toEqual({
            revision: 0,
            groups: [],
        });
    });

    it("keeps a group that has no members, and a member that is not on the map", () => {
        const state = decodeObjectGroupsSnapshot(
            encode({
                revision: 1,
                groups: [group("empty"), group("full")],
                memberships: [members("full", "not-on-the-map")],
            }),
        );

        expect(state?.groups.map((g) => [g.key, [...g.members]])).toEqual([
            ["empty", []],
            ["full", ["not-on-the-map"]],
        ]);
    });

    it("drops memberships under a key that has no group", () => {
        const state = decodeObjectGroupsSnapshot(
            encode({
                revision: 1,
                groups: [group("a")],
                memberships: [members("a", "obj-1"), members("gone", "obj-2")],
            }),
        );

        expect(state?.groups.map((g) => g.key)).toEqual(["a"]);
    });

    it("compares a revision above 2^31 as a number", () => {
        const revision = 2 ** 31 + 5;

        const state = decodeObjectGroupsSnapshot(encode({ revision }));

        expect(typeof state?.revision).toBe("number");
        expect(state?.revision).toBe(revision);
        expect(state!.revision > 2 ** 31).toBe(true);
    });

    // Node's decoder gives an int64 as a `Long`, so the case above reads that shape. A runtime whose
    // decoder gives a plain number is stood in for by what the decoder returns.
    it("reads a revision the decoder gives as a plain number", () => {
        vi.spyOn(ObjectGroupsSnapshot, "decode").mockReturnValue(
            ObjectGroupsSnapshot.create({ revision: 2 ** 31 + 5, last: true }),
        );

        const state = decodeObjectGroupsSnapshot(new Uint8Array());

        expect(state?.revision).toBe(2 ** 31 + 5);
    });

    it("marks a retired group and reads any other state as active", () => {
        const state = decodeObjectGroupsSnapshot(
            encode({
                revision: 1,
                groups: [
                    group("a", { state: ObjectGroupState.OBJECT_GROUP_STATE_RETIRED }),
                    group("b", { state: ObjectGroupState.OBJECT_GROUP_STATE_UNSPECIFIED }),
                    group("c", { state: 99 as objectgroup.v1.ObjectGroupState }),
                ],
            }),
        );

        expect(state?.groups.map((g) => [g.key, g.retired])).toEqual([
            ["a", true],
            ["b", false],
            ["c", false],
        ]);
    });

    it("sorts groups by name, then by key", () => {
        const state = decodeObjectGroupsSnapshot(
            encode({
                revision: 1,
                groups: [
                    group("3", { name: "Bravo" }),
                    group("2", { name: "Alpha" }),
                    group("1", { name: "Bravo" }),
                ],
            }),
        );

        expect(state?.groups.map((g) => [g.name, g.key])).toEqual([
            ["Alpha", "2"],
            ["Bravo", "1"],
            ["Bravo", "3"],
        ]);
    });

    it("refuses a snapshot that is not a complete single part", () => {
        const groups = [group("a")];

        expect(
            decodeObjectGroupsSnapshot(encode({ revision: 1, groups, part: 1 })),
        ).toBeUndefined();
        expect(
            decodeObjectGroupsSnapshot(encode({ revision: 1, groups, last: false })),
        ).toBeUndefined();
        expect(
            decodeObjectGroupsSnapshot(encode({ revision: 1, groups, part: 0, last: true })),
        ).toBeDefined();
    });

    it("throws on bytes that are not a snapshot", () => {
        expect(() => decodeObjectGroupsSnapshot(new Uint8Array([0xff, 0xff, 0xff]))).toThrow();
    });
});
