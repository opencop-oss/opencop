// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { isBoolean } from "lodash";
import type { HistoryEntry } from "./history.ts";

/** Where the symbology plugin kept the editor's auto-hide preference, for both tools. */
const SYMBOLOGY_AUTO_HIDE = "opencop.plugin.opencop.symbology.tool-editor-auto-hide";
/** The editor's auto-hide preference from before plugins existed: a boolean. */
const PRE_PLUGIN_AUTO_HIDE = "tool-editor-auto-hide";

/** The `persist` envelope a zustand store saves: `{ state, version }`. */
export interface Envelope<S> {
    state: S;
    version: number;
}

/** A history store's saved lists. */
export interface HistoryLists {
    favorites: HistoryEntry[];
    recents: HistoryEntry[];
}

/** One place a plugin's data was saved before the plugin existed. */
export interface LegacySource {
    /** The value to adopt, already in the shape the plugin saves, or `undefined` when there is none. */
    readonly read: () => unknown;
    /**
     * Keys to remove after adopting from this source. Only keys no current build reads: a
     * rollback to a build that still reads them starts that build without the moved data.
     */
    readonly clear?: readonly string[];
}

/**
 * Copy the first legacy source that holds a value into `key`, and only while `key` is empty,
 * so a value the plugin saved always wins and adoption is a no-op once done.
 *
 * Call it before the store that owns `key` is created, so that store loads what was adopted.
 * Best effort: a `localStorage` that throws skips adoption.
 */
export function adoptLegacyStorage(key: string, sources: readonly LegacySource[]): void {
    try {
        if (localStorage.getItem(key) !== null) return;
        for (const source of sources) {
            const value = source.read();
            if (value === undefined) continue;
            localStorage.setItem(key, JSON.stringify(value));
            source.clear?.forEach((legacy) => localStorage.removeItem(legacy));
            return;
        }
    } catch {
        // The store loads whatever `localStorage` already holds.
    }
}

/**
 * Adopt the editor's auto-hide preference saved before the MIL-STD plugins existed into `key`,
 * as the preferences store's envelope. The legacy preference was one value for both tools, so
 * each plugin adopts it and none removes it.
 */
export function adoptLegacyEditorPreferences(key: string): void {
    const autoHide = (value: unknown) =>
        isBoolean(value) ? { state: { autoHide: value }, version: 0 } : undefined;
    adoptLegacyStorage(key, [
        { read: () => autoHide(readLegacyJson(SYMBOLOGY_AUTO_HIDE)) },
        { read: () => autoHide(readLegacyJson(PRE_PLUGIN_AUTO_HIDE)) },
    ]);
}

/** A saved history envelope at `legacyKey`, re-wrapped by {@link historyEnvelope}. */
export function readHistoryEnvelope(legacyKey: string): Envelope<HistoryLists> | undefined {
    const state = (readLegacyJson(legacyKey) as { state?: Record<string, unknown> } | undefined)
        ?.state;
    return state ? historyEnvelope(state.favorites, state.recents) : undefined;
}

/**
 * A history store's envelope at version 0 for two legacy lists: a missing list reads as empty,
 * anything else that is not a list rejects the source, and two empty lists are nothing to adopt.
 */
export function historyEnvelope(
    favorites: unknown,
    recents: unknown,
): Envelope<HistoryLists> | undefined {
    const list = (value: unknown): HistoryEntry[] | null =>
        value === undefined ? [] : Array.isArray(value) ? (value as HistoryEntry[]) : null;
    const [f, r] = [list(favorites), list(recents)];
    if (!f || !r || (f.length === 0 && r.length === 0)) return undefined;
    return { state: { favorites: f, recents: r }, version: 0 };
}

/** The JSON value saved at `key`, or `undefined` when there is none or it does not parse. */
export function readLegacyJson(key: string): unknown {
    try {
        const raw = localStorage.getItem(key);
        return raw === null ? undefined : ((JSON.parse(raw) as unknown) ?? undefined);
    } catch {
        return undefined;
    }
}
