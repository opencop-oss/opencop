// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { objectgroup } from "@opencop/proto";
import Logger from "js-logger";

const logger = Logger.get("object_groups");

/** One Object Group of a source, as the client holds it. */
export interface ObjectGroup {
    /** Identifies the group. A key can come back as a new group with a new id. */
    id: string;
    key: string;
    /** Not unique, and may contain bidirectional-text characters. */
    name: string;
    /** Display only: it does not change what the client may do. */
    locked: boolean;
    /** Retired while its upstream reports it gone. A retired group has no members. */
    retired: boolean;
    /** The `objectId`s of the same source's objects, which may not all be on the map. */
    members: ReadonlySet<string>;
}

/** What the client holds of one source's Object Groups. */
export interface ObjectGroupsState {
    /** The revision these groups stand at, as a number: the snapshot's, then each applied changes frame's. */
    revision: number;
    /** Sorted by name, then key. */
    groups: readonly ObjectGroup[];
}

/** Decodes an `object-groups.snapshot` payload. Throws on bytes that do not decode. */
export function decodeObjectGroupsSnapshot(bytes: Uint8Array): ObjectGroupsState | undefined {
    return fromSnapshot(objectgroup.v1.ObjectGroupsSnapshot.decode(bytes));
}

/**
 * Reads a snapshot into plain state. A snapshot that is not a complete single part is refused
 * with `undefined`: taking part 1 for the whole snapshot would replace part 0's groups with a
 * list that looks complete and is not.
 */
function fromSnapshot(
    snapshot: objectgroup.v1.ObjectGroupsSnapshot,
): ObjectGroupsState | undefined {
    if (snapshot.part !== 0 || !snapshot.last) {
        // TODO: assemble a snapshot sent in several parts.
        logger.warn(
            `Ignoring object group snapshot part ${snapshot.part} (last: ${snapshot.last}): only a single-part snapshot is read`,
        );
        return undefined;
    }

    // The generated typings leave every field of a repeated message optional and nullable,
    // although a decoded message carries each field's default, so a missing one reads as that
    // default.
    const membersByKey = new Map<string, Set<string>>();
    for (const membership of snapshot.memberships) {
        const members = (membership.members ?? []).map((member) => member.objectId ?? "");
        membersByKey.set(membership.key ?? "", new Set(members));
    }

    const groups = snapshot.groups.map((info): ObjectGroup => {
        const read = readObjectGroupInfo(info);
        return { ...read, members: membersByKey.get(read.key) ?? new Set() };
    });
    groups.sort(compareObjectGroups);

    return { revision: toNumber(snapshot.revision), groups };
}

/**
 * Reads a group's own fields, which a snapshot and a `group` operation carry alike. Only
 * `RETIRED` reads as retired: an unspecified state, or one this client does not know, is shown as
 * active, so a state added later never hides a group.
 */
export function readObjectGroupInfo(
    info: objectgroup.v1.ObjectGroupInfo.$Properties | null | undefined,
): Omit<ObjectGroup, "members"> {
    return {
        id: info?.id ?? "",
        key: info?.key ?? "",
        name: info?.name ?? "",
        locked: info?.locked ?? false,
        retired: info?.state === objectgroup.v1.ObjectGroupState.OBJECT_GROUP_STATE_RETIRED,
    };
}

/** The order groups are held and shown in: by name, then by key. */
export function compareObjectGroups(a: ObjectGroup, b: ObjectGroup): number {
    return a.name.localeCompare(b.name) || a.key.localeCompare(b.key);
}

/**
 * The revision arrives as an int64, which the decoder gives as a `number` or a `Long` depending
 * on the runtime. Revisions are compared numerically, and a `number` is exact up to 2^53.
 */
export function toNumber(revision: number | { toNumber(): number }): number {
    return typeof revision === "number" ? revision : revision.toNumber();
}
