// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/** A tree node's place in the symbol hierarchy; an unset level is empty. */
export interface EntityPath {
    symbolSet: string;
    entity: string;
    entityType: string;
    entitySubType: string;
}

/**
 * A node's position in the tree, used as its expansion and selection key. Unset trailing
 * levels are dropped, so a symbol set's key is its code alone.
 */
export function nodeKey(
    symbolSet: string,
    entity?: string,
    entityType?: string,
    entitySubType?: string,
) {
    return [symbolSet, entity, entityType, entitySubType].filter(Boolean).join(":");
}

/** The inverse of `nodeKey`. A dropped type or subtype reads back as `"00"`, "none". */
export function parseNodeKey(key: string): EntityPath {
    const [symbolSet = "", entity = "", entityType = "00", entitySubType = "00"] = key.split(":");
    return { symbolSet, entity, entityType, entitySubType };
}

/**
 * Tree keys that must be open for an entity path to show. A level that is absent or `"00"` is
 * unpicked, and ends the path.
 */
export function expansionPath({
    symbolSet,
    entity,
    entityType,
}: {
    readonly symbolSet?: string;
    readonly entity?: string;
    readonly entityType?: string;
}): Set<string> {
    const picked = (code: string | undefined): code is string =>
        code !== undefined && code !== "00";
    const keys = new Set<string>();
    if (symbolSet === undefined || !picked(entity)) return keys;
    keys.add(nodeKey(symbolSet, entity));
    if (picked(entityType)) keys.add(nodeKey(symbolSet, entity, entityType));
    return keys;
}

/** `keys` with `key` toggled: an expanded tree node collapses, a collapsed one expands. */
export function toggleKey(keys: ReadonlySet<string>, key: string): Set<string> {
    const next = new Set(keys);
    if (!next.delete(key)) next.add(key);
    return next;
}
