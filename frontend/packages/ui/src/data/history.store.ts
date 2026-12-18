// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { create, type StoreApi, type UseBoundStore } from "zustand";
import { persist } from "zustand/middleware";
import { v4 as uuid } from "uuid";

/** A saved item: an id the store assigns, the caller's own fields, and an optional operator label. */
export interface HistoryItem {
    id: string;
    label?: string;
}

/** An item as the caller hands it in: everything but the id. */
export type NewHistoryItem<E extends HistoryItem> = Omit<E, "id">;

export interface HistoryState<E extends HistoryItem> {
    favorites: E[];
    /** Newest first. */
    recents: E[];
}

export interface HistoryActions<E extends HistoryItem> {
    /** Adds a favorite, unless one with the same key exists. */
    addFavorite: (item: NewHistoryItem<E>) => void;
    removeFavorite: (id: string) => void;
    removeFavoriteByKey: (key: string) => void;
    /**
     * Puts the item first in the recents, replacing any recent with the same key. With no
     * label of its own, it keeps the label of that recent or of a favorite with the same key.
     */
    addRecent: (item: NewHistoryItem<E>) => void;
    /** Adds the recent as a favorite, unless one with the same key exists. */
    promoteRecentToFavorite: (id: string, label?: string) => void;
    updateRecentLabel: (key: string, label?: string) => void;
}

export type HistoryStore<E extends HistoryItem> = HistoryState<E> & HistoryActions<E>;

export interface HistoryStoreOptions<E extends HistoryItem> {
    /** The `localStorage` key both lists persist under. */
    name: string;
    /** What makes two items the same item. Each list holds a key at most once. */
    keyOf: (item: NewHistoryItem<E>) => string;
    /** Accepts a stored item on load; an item it rejects is dropped. */
    isItem: (value: unknown) => value is E;
    /** How many recents to keep. */
    maxRecents?: number;
}

const DEFAULT_MAX_RECENTS = 100;

/**
 * A picker's recents and favorites, persisted in `localStorage` under `name`.
 *
 * `localStorage` is synchronous, so the store holds the saved lists as soon as it is
 * created. On load, a list that is not an array reads as empty and an item `isItem`
 * rejects is dropped, so a stale or hand-edited entry never reaches a render.
 */
export function createHistoryStore<E extends HistoryItem>({
    name,
    keyOf,
    isItem,
    maxRecents = DEFAULT_MAX_RECENTS,
}: HistoryStoreOptions<E>): UseBoundStore<StoreApi<HistoryStore<E>>> {
    const withId = (item: NewHistoryItem<E>) => ({ ...item, id: uuid() }) as E;
    const valid = (list: unknown): E[] => (Array.isArray(list) ? list.filter(isItem) : []);

    return create<HistoryStore<E>>()(
        persist(
            (set, get) => ({
                favorites: [],
                recents: [],

                addFavorite: (item) => {
                    const key = keyOf(item);
                    if (get().favorites.some((f) => keyOf(f) === key)) return;
                    set({ favorites: [...get().favorites, withId(item)] });
                },

                removeFavorite: (id) => {
                    set({ favorites: get().favorites.filter((f) => f.id !== id) });
                },

                removeFavoriteByKey: (key) => {
                    set({ favorites: get().favorites.filter((f) => keyOf(f) !== key) });
                },

                addRecent: (item) => {
                    const key = keyOf(item);
                    const { favorites, recents } = get();
                    const label =
                        item.label ||
                        recents.find((r) => keyOf(r) === key)?.label ||
                        favorites.find((f) => keyOf(f) === key)?.label;
                    const others = recents.filter((r) => keyOf(r) !== key);
                    set({ recents: [withId({ ...item, label }), ...others].slice(0, maxRecents) });
                },

                promoteRecentToFavorite: (id, label) => {
                    const recent = get().recents.find((r) => r.id === id);
                    if (!recent) return;
                    const key = keyOf(recent);
                    if (get().favorites.some((f) => keyOf(f) === key)) return;
                    set({
                        favorites: [
                            ...get().favorites,
                            { ...recent, label: label || recent.label },
                        ],
                    });
                },

                updateRecentLabel: (key, label) => {
                    set({
                        recents: get().recents.map((r) => (keyOf(r) === key ? { ...r, label } : r)),
                    });
                },
            }),
            {
                name,
                partialize: ({ favorites, recents }) => ({ favorites, recents }),
                merge: (persisted, current) => {
                    const saved = persisted as Partial<HistoryState<E>> | undefined;
                    return {
                        ...current,
                        favorites: valid(saved?.favorites),
                        recents: valid(saved?.recents),
                    };
                },
            },
        ),
    );
}
