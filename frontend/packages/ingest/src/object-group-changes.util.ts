// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { objectgroup } from "@opencop/proto";
import {
    compareObjectGroups,
    readObjectGroupInfo,
    toNumber,
    type ObjectGroup,
} from "./object-group.util";

/**
 * One change to a source's groups, in the form the client applies. Every operation names its
 * group by `key`. A key can come back as a new group with a new id, so a `group` operation
 * carries the id and the rest of the group's own fields.
 */
export type ObjectGroupOperation =
    | { kind: "group"; group: Omit<ObjectGroup, "members"> }
    | { kind: "members"; key: string; objectIds: readonly string[] }
    | { kind: "joined"; key: string; objectId: string }
    | { kind: "left"; key: string; objectId: string }
    | { kind: "emptied"; key: string }
    | { kind: "group-removed"; key: string };

/** A changes frame whose every operation the client can read. */
export interface ObjectGroupChanges {
    kind: "changes";
    /** The revision the frame takes the source's groups to, as a number. */
    revision: number;
    operations: readonly ObjectGroupOperation[];
}

/**
 * A changes frame holding an operation the client cannot read, such as a kind added to the
 * contract after this client was built, or a `group` with no key, which cannot be held. Applying
 * the rest would leave the groups wrong in a way the revision does not show, so the frame carries
 * only the revision it would have taken.
 */
export interface UnreadableObjectGroupChanges {
    kind: "unreadable";
    revision: number;
}

export type DecodedObjectGroupsChanges = ObjectGroupChanges | UnreadableObjectGroupChanges;

/**
 * Decodes an `object-groups.changes` payload. Throws on bytes that do not decode; an operation
 * that decodes but names no kind this client knows, or a `group` with no key, makes the whole
 * frame `unreadable`.
 */
export function decodeObjectGroupsChanges(bytes: Uint8Array): DecodedObjectGroupsChanges {
    const message = objectgroup.v1.ObjectGroupsChanges.decode(bytes);
    const revision = toNumber(message.revision);

    const operations: ObjectGroupOperation[] = [];
    for (const operation of message.operations) {
        const read = readOperation(operation);
        if (!read) return { kind: "unreadable", revision };
        operations.push(read);
    }
    return { kind: "changes", revision, operations };
}

/**
 * Reads one operation, or `undefined` when its kind is unset or one this client does not know, or
 * when it is a `group` with no key.
 */
function readOperation(
    operation: objectgroup.v1.ObjectGroupOperation.$Properties,
): ObjectGroupOperation | undefined {
    const kind = operation.operation;
    if (kind === undefined) return undefined;

    if (kind === "group") {
        // A group is held under its key, which is never blank, and an absent key reads as "".
        if (!operation.group?.key) return undefined;
        return { kind: "group", group: readObjectGroupInfo(operation.group) };
    } else if (kind === "members") {
        return {
            kind: "members",
            key: operation.members?.key ?? "",
            objectIds: (operation.members?.members ?? []).map((member) => member.objectId ?? ""),
        };
    } else if (kind === "joined" || kind === "left") {
        return {
            kind,
            key: operation[kind]?.key ?? "",
            objectId: operation[kind]?.objectId ?? "",
        };
    } else if (kind === "emptied") {
        return { kind, key: operation.emptied ?? "" };
    } else if (kind === "groupRemoved") {
        return { kind: "group-removed", key: operation.groupRemoved ?? "" };
    } else {
        // Defensive: a new proto kind fails to compile here; the throw is the runtime guard.
        const _exhaustive: never = kind;
        throw new Error(`Unsupported object group operation: ${_exhaustive as string}`);
    }
}

/** A group while a frame is being applied. */
interface Draft {
    group: Omit<ObjectGroup, "members">;
    /** The group as held, or `undefined` for one the frame added. */
    original: ObjectGroup | undefined;
    /** The members as held, which the frame never changes. */
    held: ReadonlySet<string>;
    /** The frame's own member set, once the frame has changed the members. */
    own: Set<string> | undefined;
    /** What the frame has made of the group differs from what was held. */
    changed: boolean;
}

/**
 * Applies a frame's operations, in order, to the groups a source holds, and returns the groups
 * the frame leaves. Nothing passed in is changed. A group the frame did not change keeps its
 * object, and its member set, so a view can tell what changed by identity; when none of the
 * frame's operations changes a group, the same array comes back. A group an operation changed
 * and a later one changed back is still a new object, with the same contents.
 *
 * An operation for a key that is not held is ignored, except `group`, which adds it. A `group`
 * operation keeps the members held under its key, even when its id is new: `members` or
 * `emptied` follows it when they changed. A member set is copied once per frame however many
 * operations touch it, so a frame of tens of thousands of joins stays linear.
 */
export function applyObjectGroupOperations(
    groups: readonly ObjectGroup[],
    operations: readonly ObjectGroupOperation[],
): readonly ObjectGroup[] {
    const drafts = new Map<string, Draft>(
        groups.map((group) => [
            group.key,
            { group, original: group, held: group.members, own: undefined, changed: false },
        ]),
    );
    let removed = false;
    let added = false;

    for (const operation of operations) {
        if (operation.kind === "group") {
            const { group } = operation;
            const draft = drafts.get(group.key);
            if (!draft) {
                drafts.set(group.key, {
                    group,
                    original: undefined,
                    held: new Set(),
                    own: undefined,
                    changed: true,
                });
                added = true;
            } else if (!sameInfo(draft.group, group)) {
                draft.group = group;
                draft.changed = true;
            }
        } else if (operation.kind === "group-removed") {
            if (drafts.delete(operation.key)) removed = true;
        } else {
            const draft = drafts.get(operation.key);
            if (draft) changeMembers(draft, operation);
        }
    }

    const changed = added || removed || [...drafts.values()].some((draft) => draft.changed);
    if (!changed) return groups;

    const next = [...drafts.values()].map((draft): ObjectGroup => {
        if (draft.original && !draft.changed) return draft.original;
        return { ...draft.group, members: membersOf(draft) };
    });
    return next.sort(compareObjectGroups);
}

function sameInfo(a: Omit<ObjectGroup, "members">, b: Omit<ObjectGroup, "members">): boolean {
    return a.id === b.id && a.name === b.name && a.locked === b.locked && a.retired === b.retired;
}

/** The members a draft stands at now: the frame's own set once it has one, else the held set. */
function membersOf(draft: Draft): ReadonlySet<string> {
    return draft.own ?? draft.held;
}

/** The member set a draft may change in place, copied from the held one on first use. */
function ownMembers(draft: Draft): Set<string> {
    draft.own ??= new Set(draft.held);
    return draft.own;
}

function changeMembers(
    draft: Draft,
    operation: Exclude<ObjectGroupOperation, { kind: "group" | "group-removed" }>,
): void {
    if (operation.kind === "joined") {
        if (!membersOf(draft).has(operation.objectId)) {
            ownMembers(draft).add(operation.objectId);
            draft.changed = true;
        }
    } else if (operation.kind === "left") {
        if (membersOf(draft).has(operation.objectId)) {
            ownMembers(draft).delete(operation.objectId);
            draft.changed = true;
        }
    } else if (operation.kind === "emptied") {
        if (membersOf(draft).size > 0) {
            draft.own = new Set();
            draft.changed = true;
        }
    } else if (operation.kind === "members") {
        const next = new Set(operation.objectIds);
        if (!sameMembers(membersOf(draft), next)) {
            draft.own = next;
            draft.changed = true;
        }
    } else {
        // Defensive: a new operation kind fails to compile here; the throw is the runtime guard.
        const _exhaustive: never = operation;
        throw new Error(
            `Unsupported object group operation: ${(_exhaustive as { kind: string }).kind}`,
        );
    }
}

function sameMembers(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
    if (a.size !== b.size) return false;
    for (const member of a) if (!b.has(member)) return false;
    return true;
}
