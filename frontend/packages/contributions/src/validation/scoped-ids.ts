// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { ELEMENT_STORE_ID, SESSION_STORE_ID } from "@opencop/tools";

/**
 * The separator between an owner id and the short id an owner gives its own item. An owner id
 * never contains it, so a full id splits back into its owner and its short id.
 */
export const OWNER_SEPARATOR = ":";

/**
 * The owner of the host's own registrations. Its ids are the host's reserved ids, stored as
 * written: the host never scopes them.
 */
export const HOST_OWNER = "host";

/**
 * The id the host stores an owner's item under: `<ownerId>:<id>`. An author writes the short
 * id (`summary`); the host adds the owner (`opencop.shapes:summary`), for native subjects and
 * plugins alike. The host's own registrations keep the id they are written with.
 *
 * Other owners name an item by its stored id, so it never changes once shipped: renaming an
 * item's short id breaks every reference to it.
 */
export function scopedId(ownerId: string, id: string): string {
    return ownerId === HOST_OWNER ? id : `${ownerId}${OWNER_SEPARATOR}${id}`;
}

/**
 * The full id a reference names, read by one rule:
 *
 * - an id without `:` is the registering owner's own, and gets its prefix;
 * - an id with `:` is already a full id, naming another owner's item;
 * - an id in `reserved` is the host's own (a store, a panel, a landmark), and is never
 *   prefixed.
 */
export function resolveReference(
    ownerId: string,
    reference: string,
    reserved: ReadonlySet<string> = NO_RESERVED_IDS,
): string {
    if (reference.includes(OWNER_SEPARATOR) || reserved.has(reference)) return reference;
    return scopedId(ownerId, reference);
}

/** The owner a full id names, or `undefined` for a host id. */
export function ownerOfScopedId(id: string): string | undefined {
    const at = id.indexOf(OWNER_SEPARATOR);
    return at > 0 ? id.slice(0, at) : undefined;
}

/** A reserved set that holds nothing: a reference with no host ids of its own to keep. */
export const NO_RESERVED_IDS: ReadonlySet<string> = new Set();

/**
 * The store ids the host draws itself: its element store and its running session's
 * construction. Reserved: no owner registers one, and a reference to one is never prefixed.
 */
export const RESERVED_STORE_IDS: ReadonlySet<string> = new Set([
    ELEMENT_STORE_ID,
    SESSION_STORE_ID,
]);
