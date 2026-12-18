// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it } from "vitest";
import { createHistoryStore } from "./history.store";

interface Item {
    id: string;
    code: string;
    label?: string;
}

const NAME = "test.history";

const isItem = (value: unknown): value is Item =>
    typeof (value as Item | null)?.id === "string" &&
    typeof (value as Item | null)?.code === "string";

const createStore = (maxRecents?: number) =>
    createHistoryStore<Item>({ name: NAME, keyOf: (item) => item.code, isItem, maxRecents });

let store = createStore();
const state = () => store.getState();
const codes = (items: readonly Item[]) => items.map((i) => i.code);

beforeEach(() => {
    localStorage.clear();
    store = createStore();
});

describe("favorites", () => {
    it("adds a favorite with a new id and its label", () => {
        state().addFavorite({ code: "A", label: "Alpha" });

        expect(state().favorites).toEqual([{ id: expect.any(String), code: "A", label: "Alpha" }]);
    });

    it("ignores a favorite whose key is already a favorite", () => {
        state().addFavorite({ code: "A" });
        state().addFavorite({ code: "A", label: "again" });

        expect(state().favorites).toHaveLength(1);
    });

    it("removes a favorite by id or by key, and leaves the others", () => {
        state().addFavorite({ code: "A" });
        state().addFavorite({ code: "B" });
        state().addFavorite({ code: "C" });

        state().removeFavorite(state().favorites[0].id);
        state().removeFavoriteByKey("C");

        expect(codes(state().favorites)).toEqual(["B"]);
    });
});

describe("recents", () => {
    it("puts the newest first and moves a repeated key to the front", () => {
        state().addRecent({ code: "A" });
        state().addRecent({ code: "B" });
        state().addRecent({ code: "A" });

        expect(codes(state().recents)).toEqual(["A", "B"]);
    });

    it("keeps the label of the recent it replaces, or else of the favorite", () => {
        state().addRecent({ code: "A", label: "Alpha" });
        state().addRecent({ code: "A" });
        state().addFavorite({ code: "B", label: "Bravo" });
        state().addRecent({ code: "B" });

        expect(state().recents.map((r) => r.label)).toEqual(["Bravo", "Alpha"]);
    });

    it("keeps only the newest maxRecents", () => {
        store = createStore(2);
        state().addRecent({ code: "A" });
        state().addRecent({ code: "B" });
        state().addRecent({ code: "C" });

        expect(codes(state().recents)).toEqual(["C", "B"]);
    });

    it("updates the label of the recent with the key, and no other", () => {
        state().addRecent({ code: "A", label: "Alpha" });
        state().addRecent({ code: "B", label: "Bravo" });

        state().updateRecentLabel("A", "Updated");

        expect(state().recents.map((r) => r.label)).toEqual(["Bravo", "Updated"]);
    });

    it("promotes a recent to a favorite, with an optional new label, only once", () => {
        state().addRecent({ code: "A", label: "Alpha" });
        const { id } = state().recents[0];

        state().promoteRecentToFavorite(id, "Renamed");
        state().promoteRecentToFavorite(id);

        expect(state().favorites).toEqual([{ id, code: "A", label: "Renamed" }]);
    });
});

describe("persistence", () => {
    it("loads the saved lists when it is created", () => {
        state().addFavorite({ code: "A" });
        state().addRecent({ code: "B" });

        const reloaded = createStore().getState();

        expect(codes(reloaded.favorites)).toEqual(["A"]);
        expect(codes(reloaded.recents)).toEqual(["B"]);
    });

    it("saves only the lists", () => {
        state().addRecent({ code: "A" });

        const saved = JSON.parse(localStorage.getItem(NAME) ?? "null") as { state: object };

        expect(Object.keys(saved.state).sort()).toEqual(["favorites", "recents"]);
    });

    it("drops a list that is not an array and an item that is not accepted", () => {
        localStorage.setItem(
            NAME,
            JSON.stringify({
                state: { favorites: "oops", recents: [{ id: "1", code: "A" }, { id: 2 }] },
                version: 0,
            }),
        );

        const loaded = createStore().getState();

        expect(loaded.favorites).toEqual([]);
        expect(codes(loaded.recents)).toEqual(["A"]);
    });

    it("starts empty from a value that is not JSON", () => {
        localStorage.setItem(NAME, "{not json");

        expect(createStore().getState().recents).toEqual([]);
    });
});
