// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it } from "vitest";
import { createSymbolHistoryStore } from "./symbol-history.store";

beforeEach(() => {
    localStorage.clear();
});

describe("createSymbolHistoryStore", () => {
    it("makes a new store each call", () => {
        expect(createSymbolHistoryStore()).not.toBe(createSymbolHistoryStore());
    });

    it("loads, in a store made after another, the recents and favorites that one saved", () => {
        const first = createSymbolHistoryStore();
        first.getState().addRecent({ sidc: "10031000001211000000", modifiers: {} });
        first.getState().addFavorite({ sidc: "10061000141211000000", modifiers: {}, label: "Fav" });

        const next = createSymbolHistoryStore().getState();

        expect(next.recents.map((r) => r.sidc)).toEqual(["10031000001211000000"]);
        expect(next.favorites.map((f) => f.label)).toEqual(["Fav"]);
    });
});
