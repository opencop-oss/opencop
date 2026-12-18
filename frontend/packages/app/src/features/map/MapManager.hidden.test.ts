// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it } from "vitest";
import { getElementKey, Point, Polygon } from "@opencop/elements";
import { createActions, ElementStore, type ObjectGroup } from "@opencop/ingest";
import { useFilterPanelStore } from "~/features/filters/filter-panel.store";
import { HiddenObjectGroups } from "~/features/filters/HiddenObjectGroups";
import { useAreaSelectionStore } from "~/features/selection/area-selection.store";
import { createInteractionEnvironment } from "~/features/map/interaction-environment";
import { testHost, testRuntime } from "~/test/host";
import { MapManager } from "./MapManager";
import type { InteractionHost } from "./interaction-runtime/contract";
import { useMapStore } from "./core/map.store";
import { useStackedObjectSelectionStore } from "./stacked-object-selection.store";

// A picker that walks the element store, rather than asking the drawn scene, is not reached by the
// map's GPU filter, so it has to skip what a hidden Object Group holds itself.

const square: [number, number][] = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
];

const group = (key: string, ...members: string[]): ObjectGroup => ({
    id: `id-${key}`,
    key,
    name: key,
    locked: false,
    retired: false,
    members: new Set(members),
});

function setup() {
    const hidden = new HiddenObjectGroups({
        get: () => ({ groups: [group("squad", "hidden-one", "hidden-area")] }),
        getStatus: () => "live",
        subscribe: () => () => undefined,
    });
    const store = new ElementStore();
    const manager = new MapManager(store, createActions(store), hidden);
    managers.push(manager);
    return { manager, store };
}

/** The host actions as the interaction runtime receives them, through a runtime that keeps them. */
function hostActions(manager: MapManager): InteractionHost["actions"] {
    let host: InteractionHost | undefined;
    manager.bindInteraction(
        { ...testRuntime(), attach: (h) => (host = h), detach: () => {} },
        createInteractionEnvironment(testHost()),
    );
    if (!host) throw new Error("bindInteraction did not attach the runtime");
    return host.actions;
}

const managers: MapManager[] = [];

afterEach(() => {
    managers.splice(0).forEach((manager) => manager.dispose());
    useFilterPanelStore.setState(useFilterPanelStore.getInitialState(), true);
});

const point = (objectId: string) =>
    Point.create({
        position: [5, 5],
        meta: { objectId, source: "feed", stale: Date.now() + 60_000 },
    });

const area = (objectId: string) =>
    Polygon.create({
        positions: [0, 0, 10, 0, 10, 10, 0, 10],
        meta: { objectId, source: "feed", stale: Date.now() + 60_000 },
    });

describe("MapManager with a hidden Object Group", () => {
    it("does not return a hidden group's object from a polygon pick, and returns it once shown", () => {
        const { manager, store } = setup();
        store.add([point("hidden-one"), point("shown")]);

        expect(
            manager
                .pickInsidePolygon(square)
                .map((e) => e.objectId)
                .sort(),
        ).toEqual(["hidden-one", "shown"]);

        useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-squad");
        expect(manager.pickInsidePolygon(square).map((e) => e.objectId)).toEqual(["shown"]);

        useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-squad");
        expect(manager.pickInsidePolygon(square)).toHaveLength(2);
    });

    it("does not return a hidden group's polygon from the point fallback pick", () => {
        const { manager, store } = setup();
        store.add([area("hidden-area")]);
        expect(manager.pickAtLngLat(5, 5)?.objectId).toBe("hidden-area");

        useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-squad");

        expect(manager.pickAtLngLat(5, 5)).toBeUndefined();
    });

    it("skips only the hidden group's objects in the same source", () => {
        const { manager, store } = setup();
        store.add([area("hidden-area"), area("other-area")]);
        useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-squad");

        expect(manager.pickAtLngLat(5, 5)?.objectId).toBe("other-area");
    });
});

describe("MapManager.dropHiddenObjects", () => {
    const boundary = square;

    afterEach(() => {
        useAreaSelectionStore.getState().clear();
        useStackedObjectSelectionStore.getState().dismiss();
        useMapStore.getState().resetSelection();
        useMapStore.getState().resetHover();
    });

    it("takes a hidden group's objects out of an area selection already made, and keeps the rest", () => {
        const { manager } = setup();
        const hiddenOne = point("hidden-one");
        const shown = point("shown");
        useAreaSelectionStore.getState().select([hiddenOne, shown], boundary);

        useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-squad");
        manager.dropHiddenObjects();

        const { elements, checkedKeys } = useAreaSelectionStore.getState();
        expect(elements?.map((e) => e.objectId)).toEqual(["shown"]);
        expect([...checkedKeys]).toEqual([getElementKey(shown)]);
    });

    it("ends an area selection that held only hidden objects", () => {
        const { manager } = setup();
        useAreaSelectionStore.getState().select([point("hidden-one")], boundary);

        useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-squad");
        manager.dropHiddenObjects();

        expect(useAreaSelectionStore.getState().elements).toBeNull();
    });

    it("takes a hidden group's objects out of the open stacked-object picker", () => {
        const { manager } = setup();
        useStackedObjectSelectionStore
            .getState()
            .open([point("hidden-one"), point("shown")], { x: 0, y: 0 } as never, false);

        useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-squad");
        manager.dropHiddenObjects();

        expect(useStackedObjectSelectionStore.getState().elements?.map((e) => e.objectId)).toEqual([
            "shown",
        ]);
    });

    it("clears the selected object when its group is hidden, and leaves another selection alone", () => {
        const { manager, store } = setup();
        const hiddenOne = point("hidden-one");
        const shown = point("shown");
        store.add([hiddenOne, shown]);
        useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-squad");

        manager.selectElement(shown);
        manager.dropHiddenObjects();
        expect(useMapStore.getState().selected).toBe(shown.key);

        manager.selectElement(hiddenOne);
        manager.dropHiddenObjects();
        expect(useMapStore.getState().selected).toBeNull();
    });

    it("clears the hover on a hidden group's object, and leaves another hover alone", () => {
        const { manager, store } = setup();
        const hiddenOne = point("hidden-one");
        const shown = point("shown");
        store.add([hiddenOne, shown]);
        useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-squad");

        manager.setHover(shown);
        manager.dropHiddenObjects();
        expect(useMapStore.getState().hovered).toBe(shown.key);

        manager.setHover(hiddenOne);
        manager.dropHiddenObjects();
        expect(useMapStore.getState().hovered).toBeNull();
    });

    it("changes nothing while no group is hidden", () => {
        const { manager } = setup();
        const hiddenOne = point("hidden-one");
        useAreaSelectionStore.getState().select([hiddenOne], boundary);

        manager.dropHiddenObjects();

        expect(useAreaSelectionStore.getState().elements).toHaveLength(1);
    });
});

describe("MapManager's area hand-over with a hidden Object Group", () => {
    afterEach(() => {
        useAreaSelectionStore.getState().clear();
    });

    it("leaves a hidden group's object out of the area selection a tool hands over", () => {
        const { manager } = setup();
        const actions = hostActions(manager);
        useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-squad");

        actions.selectArea([point("hidden-one"), point("shown")], square);

        const { elements, boundary } = useAreaSelectionStore.getState();
        expect(elements?.map((e) => e.objectId)).toEqual(["shown"]);
        expect(boundary).toEqual(square);
    });

    it("clears the area selection when every object handed over is hidden", () => {
        const { manager } = setup();
        const actions = hostActions(manager);
        useAreaSelectionStore.getState().select([point("shown")], square);
        useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-squad");

        actions.selectArea([point("hidden-one")], square);

        expect(useAreaSelectionStore.getState().elements).toBeNull();
        expect(useAreaSelectionStore.getState().boundary).toBeNull();
    });

    it("stores the whole hand-over while no group is hidden", () => {
        const { manager } = setup();
        const actions = hostActions(manager);

        actions.selectArea([point("hidden-one"), point("shown")], square);

        expect(useAreaSelectionStore.getState().elements?.map((e) => e.objectId)).toEqual([
            "hidden-one",
            "shown",
        ]);
    });
});
