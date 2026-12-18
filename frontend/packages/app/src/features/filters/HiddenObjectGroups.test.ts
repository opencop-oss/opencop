// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from "vitest";
import type { ObjectGroup, ObjectGroupsStatus } from "@opencop/ingest";
import { useFilterPanelStore } from "./filter-panel.store";
import { HiddenObjectGroups, isHiddenByGroup, type ObjectGroupSource } from "./HiddenObjectGroups";

afterEach(() => {
    useFilterPanelStore.setState(useFilterPanelStore.getInitialState(), true);
});

/** A stand-in for the group store whose groups change on demand. */
function fakeObjectGroups(initial: Record<string, readonly ObjectGroup[]>) {
    const bySource = new Map(Object.entries(initial));
    const listeners = new Set<() => void>();
    const status = new Map<string, ObjectGroupsStatus>();
    const source: ObjectGroupSource = {
        get: (sourceId) => {
            const groups = bySource.get(sourceId);
            return groups && { groups };
        },
        getStatus: (sourceId) => status.get(sourceId) ?? "live",
        subscribe: (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
    const set = (sourceId: string, groups: readonly ObjectGroup[]) => {
        bySource.set(sourceId, groups);
        for (const listener of listeners) listener();
    };
    return {
        source,
        set,
        setStatus: (sourceId: string, next: ObjectGroupsStatus) => status.set(sourceId, next),
    };
}

const group = (key: string, ...members: string[]): ObjectGroup => ({
    id: `id-${key}`,
    key,
    name: key,
    locked: false,
    retired: false,
    members: new Set(members),
});

describe("HiddenObjectGroups", () => {
    const hiddenOf = (hidden: HiddenObjectGroups) => hidden.get();

    function hiddenWith(groups: Record<string, readonly ObjectGroup[]>) {
        const store = fakeObjectGroups(groups);
        return { store, hidden: new HiddenObjectGroups(store.source) };
    }

    it("lists the members of each hidden group, per source, and nothing else", () => {
        const { hidden } = hiddenWith({
            s1: [group("alpha", "a", "b"), group("bravo", "c")],
            s2: [group("alpha", "x")],
        });
        useFilterPanelStore.getState().toggleHiddenObjectGroup("s1", "id-alpha");

        expect(hiddenOf(hidden)).toEqual(new Map([["s1", new Set(["a", "b"])]]));
    });

    it("unions two hidden groups of one source", () => {
        const { hidden } = hiddenWith({ s1: [group("alpha", "a"), group("bravo", "a", "c")] });
        useFilterPanelStore.getState().setHiddenObjectGroups(
            [
                ["s1", "id-alpha"],
                ["s1", "id-bravo"],
            ],
            true,
        );

        expect(hiddenOf(hidden)).toEqual(new Map([["s1", new Set(["a", "c"])]]));
    });

    it("hides nothing without a group store", () => {
        useFilterPanelStore.getState().toggleHiddenObjectGroup("s1", "id-alpha");

        expect(hiddenOf(new HiddenObjectGroups()).size).toBe(0);
    });

    it("hides nothing for a hidden key the source no longer holds, and for a retired group", () => {
        const retired = { ...group("old"), members: new Set<string>() };
        const { hidden } = hiddenWith({ s1: [retired] });
        useFilterPanelStore.getState().setHiddenObjectGroups(
            [
                ["s1", "id-old"],
                ["s1", "id-gone"],
                ["s9", "id-alpha"],
            ],
            true,
        );

        expect(hiddenOf(hidden).size).toBe(0);
    });

    it("forgets a hidden choice once the source's live groups no longer include it", () => {
        const { hidden, store } = hiddenWith({ s1: [group("alpha", "a"), group("bravo", "b")] });
        useFilterPanelStore.getState().setHiddenObjectGroups(
            [
                ["s1", "id-alpha"],
                ["s1", "id-bravo"],
            ],
            true,
        );
        const stop = hidden.subscribe(vi.fn());

        store.set("s1", [group("bravo", "b")]);
        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([["s1", "id-bravo"]]);

        // A group created later under the same key is not hidden.
        store.set("s1", [group("alpha", "z"), group("bravo", "b")]);
        expect(hiddenOf(hidden)).toEqual(new Map([["s1", new Set(["b"])]]));
        stop();
    });

    it("does not hide a group deleted and created again under its key in one change", () => {
        const { hidden, store } = hiddenWith({ s1: [group("alpha", "a")] });
        useFilterPanelStore.getState().toggleHiddenObjectGroup("s1", "id-alpha");
        const stop = hidden.subscribe(vi.fn());

        store.set("s1", [{ ...group("alpha", "a"), id: "id-alpha-2" }]);

        expect(hiddenOf(hidden).size).toBe(0);
        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([]);
        stop();
    });

    it("does not hide a group created again under its key while the client was away", () => {
        const { hidden } = hiddenWith({ s1: [{ ...group("alpha", "a"), id: "id-alpha-2" }] });
        useFilterPanelStore.setState({ hiddenObjectGroups: [["s1", "id-alpha"]] });

        expect(hiddenOf(hidden).size).toBe(0);
    });

    it("keeps a group hidden while it is retired and once it is active again", () => {
        const { hidden, store } = hiddenWith({ s1: [group("alpha", "a")] });
        useFilterPanelStore.getState().toggleHiddenObjectGroup("s1", "id-alpha");
        const stop = hidden.subscribe(vi.fn());

        store.set("s1", [{ ...group("alpha"), name: "Renamed", retired: true }]);
        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([["s1", "id-alpha"]]);

        store.set("s1", [{ ...group("alpha", "b"), name: "Renamed" }]);
        expect(hiddenOf(hidden)).toEqual(new Map([["s1", new Set(["b"])]]));
        stop();
    });

    it("keeps a hidden choice while the source's groups may not be current", () => {
        const { hidden, store } = hiddenWith({ s1: [group("alpha", "a")] });
        useFilterPanelStore.getState().toggleHiddenObjectGroup("s1", "id-alpha");
        const stop = hidden.subscribe(vi.fn());

        store.setStatus("s1", "refreshing");
        store.set("s1", []);
        store.setStatus("s1", "failed");
        store.set("s1", []);
        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([["s1", "id-alpha"]]);

        store.set("s9", [group("other")]);
        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([["s1", "id-alpha"]]);
        stop();
    });

    it("returns the same instance until something that matters changes", () => {
        const { hidden, store } = hiddenWith({
            s1: [group("alpha", "a")],
            s2: [group("alpha", "x")],
        });
        useFilterPanelStore.getState().toggleHiddenObjectGroup("s1", "id-alpha");
        const first = hiddenOf(hidden);

        expect(hiddenOf(hidden)).toBe(first);
        store.set("s2", [group("alpha", "x", "y")]);
        expect(hiddenOf(hidden)).toBe(first);

        store.set("s1", [group("alpha", "a", "b")]);
        expect(hiddenOf(hidden)).not.toBe(first);
        expect(hiddenOf(hidden)).toEqual(new Map([["s1", new Set(["a", "b"])]]));
    });

    it("notifies a subscriber when a hide or a member change changes the hidden set, and not otherwise", () => {
        const { hidden, store } = hiddenWith({
            s1: [group("alpha", "a")],
            s2: [group("alpha", "x")],
        });
        const listener = vi.fn();
        const stop = hidden.subscribe(listener);

        useFilterPanelStore.getState().toggleHiddenObjectGroup("s1", "id-alpha");
        expect(listener).toHaveBeenCalledTimes(1);

        store.set("s2", [group("alpha", "x", "y")]);
        expect(listener).toHaveBeenCalledTimes(1);

        store.set("s1", [group("alpha", "a", "b")]);
        expect(listener).toHaveBeenCalledTimes(2);

        stop();
    });
});

describe("HiddenObjectGroups.getFilter", () => {
    function filterSetup() {
        const store = fakeObjectGroups({ s1: [group("alpha", "a")] });
        return new HiddenObjectGroups(store.source);
    }
    const ctx = (objectId: string, source = "s1") => ({ element: { objectId, source } as never });

    it("is null while nothing is hidden, and rejects exactly the hidden objects once something is", () => {
        const hidden = filterSetup();
        expect(hidden.getFilter()).toBeNull();

        useFilterPanelStore.getState().toggleHiddenObjectGroup("s1", "id-alpha");

        const filter = hidden.getFilter();
        expect(filter?.execute(ctx("a"))).toBe(false);
        expect(filter?.execute(ctx("b"))).toBe(true);
        expect(filter?.execute(ctx("a", "s2"))).toBe(true);
    });

    it("returns the same filter until the hidden objects change", () => {
        const hidden = filterSetup();
        useFilterPanelStore.getState().toggleHiddenObjectGroup("s1", "id-alpha");
        const first = hidden.getFilter();

        expect(hidden.getFilter()).toBe(first);

        useFilterPanelStore.getState().toggleHiddenObjectGroup("s1", "id-alpha");
        expect(hidden.getFilter()).toBeNull();
    });
});

describe("isHiddenByGroup", () => {
    const hidden = new Map([["s1", new Set(["a"])]]);

    it("is true only for a listed object of that source", () => {
        expect(isHiddenByGroup({ source: "s1", objectId: "a" }, hidden)).toBe(true);
        expect(isHiddenByGroup({ source: "s1", objectId: "b" }, hidden)).toBe(false);
        expect(isHiddenByGroup({ source: "s2", objectId: "a" }, hidden)).toBe(false);
    });
});
