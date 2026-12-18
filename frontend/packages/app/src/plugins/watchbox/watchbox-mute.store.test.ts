// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
    createWatchboxMuteStore,
    WATCHBOX_MUTE_STORAGE_KEY,
    type WatchboxMuteStore,
} from "./watchbox-mute.store";

let store: WatchboxMuteStore;

beforeEach(() => {
    localStorage.removeItem(WATCHBOX_MUTE_STORAGE_KEY);
    store = createWatchboxMuteStore();
});
afterEach(() => localStorage.removeItem(WATCHBOX_MUTE_STORAGE_KEY));

const USER_A = "user-a";
const USER_B = "user-b";

describe("watchbox mute store", () => {
    it("mutes a watchbox for one user without affecting others", () => {
        const { setMuted, isMuted } = store.getState().actions;
        setMuted(USER_A, "wb-1", true);

        expect(isMuted(USER_A, "wb-1")).toBe(true);
        expect(isMuted(USER_B, "wb-1")).toBe(false);
    });

    it("unmutes a watchbox while leaving the user's other mutes intact", () => {
        const { setMuted, isMuted } = store.getState().actions;
        setMuted(USER_A, "wb-1", true);
        setMuted(USER_A, "wb-2", true);

        setMuted(USER_A, "wb-1", false);

        expect(isMuted(USER_A, "wb-1")).toBe(false);
        expect(isMuted(USER_A, "wb-2")).toBe(true);
    });

    it("leaves other users' mutes untouched when one user's set changes", () => {
        const { setMuted, isMuted } = store.getState().actions;
        setMuted(USER_A, "wb-1", true);
        setMuted(USER_B, "wb-1", true);

        setMuted(USER_A, "wb-1", false);

        expect(isMuted(USER_A, "wb-1")).toBe(false);
        expect(isMuted(USER_B, "wb-1")).toBe(true);
    });

    it("persists mutes under the namespaced storage key", () => {
        store.getState().actions.setMuted(USER_A, "wb-1", true);

        const persisted = JSON.parse(localStorage.getItem(WATCHBOX_MUTE_STORAGE_KEY)!);
        expect(persisted.state.mutedIdsByUser).toEqual({ [USER_A]: ["wb-1"] });
    });

    it("a store made later, as the next turn on makes it, loads the mutes saved before", () => {
        store.getState().actions.setMuted(USER_A, "wb-1", true);

        const next = createWatchboxMuteStore();

        expect(next.getState().actions.isMuted(USER_A, "wb-1")).toBe(true);
    });

    it("loads a persisted mute set for its user", () => {
        localStorage.setItem(
            WATCHBOX_MUTE_STORAGE_KEY,
            JSON.stringify({ state: { mutedIdsByUser: { [USER_A]: ["wb-1"] } }, version: 0 }),
        );

        store = createWatchboxMuteStore();

        expect(store.getState().actions.isMuted(USER_A, "wb-1")).toBe(true);
    });

    it("drops non-array entries, non-string ids, and duplicates from a malformed persisted blob", () => {
        localStorage.setItem(
            WATCHBOX_MUTE_STORAGE_KEY,
            JSON.stringify({
                state: {
                    mutedIdsByUser: {
                        [USER_A]: ["wb-1", "wb-1", 42, null, "wb-2"],
                        [USER_B]: "not-an-array",
                    },
                },
                version: 0,
            }),
        );

        store = createWatchboxMuteStore();

        expect(store.getState().mutedIdsByUser).toEqual({
            [USER_A]: ["wb-1", "wb-2"],
        });
    });

    it("falls back to an empty map for a completely malformed persisted value", () => {
        localStorage.setItem(
            WATCHBOX_MUTE_STORAGE_KEY,
            JSON.stringify({ state: { mutedIdsByUser: "garbage" }, version: 0 }),
        );

        store = createWatchboxMuteStore();

        expect(store.getState().mutedIdsByUser).toEqual({});
    });
});
