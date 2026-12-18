// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useFilterPanelStore } from "./filter-panel.store";

const STORAGE_KEY = "opencop:filter-panel";

function resetStore() {
    useFilterPanelStore.setState(useFilterPanelStore.getInitialState(), true);
    localStorage.removeItem(STORAGE_KEY);
}

beforeEach(resetStore);
afterEach(resetStore);

describe("filter panel persistence", () => {
    it("starts with no sources opted in to text", () => {
        expect(useFilterPanelStore.getState().textVisibleSources).toEqual([]);
    });

    it("records discovered sources without opting their text in", () => {
        useFilterPanelStore.getState().initNewSources([
            { id: "default-visible", defaultVisible: true },
            { id: "default-hidden", defaultVisible: false },
        ]);

        expect(useFilterPanelStore.getState().knownSources).toEqual([
            "default-visible",
            "default-hidden",
        ]);
        expect(useFilterPanelStore.getState().textVisibleSources).toEqual([]);
    });

    it("forgets a stale source's text choice before rediscovery", () => {
        useFilterPanelStore.setState({
            knownSources: ["stale", "kept"],
            textVisibleSources: ["stale", "kept"],
        });

        useFilterPanelStore.getState().removeKnownSources(["stale"]);
        useFilterPanelStore.getState().initNewSources([{ id: "stale", defaultVisible: true }]);

        expect(useFilterPanelStore.getState().knownSources).toEqual(["kept", "stale"]);
        expect(useFilterPanelStore.getState().textVisibleSources).toEqual(["kept"]);
    });
});

describe("panel exclusion list", () => {
    it("adds ids once and removes them on restore", () => {
        const { setExcludedIds } = useFilterPanelStore.getState();
        setExcludedIds(["a", "b"], true);
        setExcludedIds(["b", "c"], true);
        expect(useFilterPanelStore.getState().excludedIds).toEqual(["a", "b", "c"]);

        setExcludedIds(["b"], false);
        expect(useFilterPanelStore.getState().excludedIds).toEqual(["a", "c"]);
    });

    it("keeps state identity when nothing changes", () => {
        const { setExcludedIds } = useFilterPanelStore.getState();
        setExcludedIds(["a"], true);
        const before = useFilterPanelStore.getState();

        setExcludedIds(["a"], true);
        setExcludedIds(["zzz"], false);

        expect(useFilterPanelStore.getState()).toBe(before);
    });

    it("drops a stale id from the exclusion list along with the other per-source state", () => {
        useFilterPanelStore.setState({ knownSources: ["a", "b"], excludedIds: ["a", "b"] });

        useFilterPanelStore.getState().removeKnownSources(["a"]);

        expect(useFilterPanelStore.getState().excludedIds).toEqual(["b"]);
    });

    it("persists the exclusion list", () => {
        useFilterPanelStore.getState().setExcludedIds(["a"], true);

        const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
        expect(stored.state.excludedIds).toEqual(["a"]);
    });
});

describe("pinned sources", () => {
    it("toggles a pin on and off, keeping the others in order", () => {
        const { togglePinnedSource } = useFilterPanelStore.getState();
        togglePinnedSource("a");
        togglePinnedSource("b");
        togglePinnedSource("a");

        expect(useFilterPanelStore.getState().pinnedSources).toEqual(["b"]);
    });

    it("drops a pin when its source is forgotten", () => {
        useFilterPanelStore.setState({ knownSources: ["a", "b"], pinnedSources: ["a", "b"] });

        useFilterPanelStore.getState().removeKnownSources(["a"]);

        expect(useFilterPanelStore.getState().pinnedSources).toEqual(["b"]);
    });

    it("persists pins", () => {
        useFilterPanelStore.getState().togglePinnedSource("a");

        const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
        expect(stored.state.pinnedSources).toEqual(["a"]);
    });
});

describe("hidden object groups", () => {
    it("starts with none hidden", () => {
        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([]);
    });

    it("toggles a group on and off by source and key, keeping the others in order", () => {
        const { toggleHiddenObjectGroup } = useFilterPanelStore.getState();
        toggleHiddenObjectGroup("s1", "alpha");
        toggleHiddenObjectGroup("s1", "bravo");
        toggleHiddenObjectGroup("s2", "alpha");
        toggleHiddenObjectGroup("s1", "alpha");

        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([
            ["s1", "bravo"],
            ["s2", "alpha"],
        ]);
    });

    it("keeps a key that contains a colon or a space intact", () => {
        useFilterPanelStore.getState().toggleHiddenObjectGroup("s1", "team: a b");

        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([["s1", "team: a b"]]);
    });

    it("hides and shows many at once, and leaves a group already in that state alone", () => {
        const { setHiddenObjectGroups } = useFilterPanelStore.getState();
        setHiddenObjectGroups(
            [
                ["s1", "a"],
                ["s1", "b"],
                ["s1", "a"],
            ],
            true,
        );
        setHiddenObjectGroups(
            [
                ["s1", "b"],
                ["s2", "c"],
            ],
            true,
        );
        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([
            ["s1", "a"],
            ["s1", "b"],
            ["s2", "c"],
        ]);

        setHiddenObjectGroups(
            [
                ["s1", "a"],
                ["s9", "zzz"],
            ],
            false,
        );
        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([
            ["s1", "b"],
            ["s2", "c"],
        ]);
    });

    it("keeps state identity when nothing changes", () => {
        const { setHiddenObjectGroups } = useFilterPanelStore.getState();
        setHiddenObjectGroups([["s1", "a"]], true);
        const before = useFilterPanelStore.getState();

        setHiddenObjectGroups([["s1", "a"]], true);
        setHiddenObjectGroups([["s1", "zzz"]], false);

        expect(useFilterPanelStore.getState()).toBe(before);
    });

    it("drops a forgotten source's groups and keeps the others", () => {
        useFilterPanelStore.setState({
            knownSources: ["s1", "s2"],
            hiddenObjectGroups: [
                ["s1", "a"],
                ["s2", "a"],
            ],
        });

        useFilterPanelStore.getState().removeKnownSources(["s1"]);

        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([["s2", "a"]]);
    });

    it("persists the hidden groups as pairs", () => {
        useFilterPanelStore.getState().toggleHiddenObjectGroup("s1", "a");

        const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
        expect(stored.state.hiddenObjectGroups).toEqual([["s1", "a"]]);
    });

    it("reads a store saved before this field existed as none hidden", async () => {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({ state: { hiddenSources: ["x"] }, version: 0 }),
        );

        await useFilterPanelStore.persist.rehydrate();

        expect(useFilterPanelStore.getState().hiddenSources).toEqual(["x"]);
        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([]);
    });
});
