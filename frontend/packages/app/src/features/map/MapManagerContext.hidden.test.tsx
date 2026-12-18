// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it } from "vitest";
import { Point, Polygon } from "@opencop/elements";
import { _useIngestContext, type ObjectGroup } from "@opencop/ingest";
import { act, render } from "~/test";
import { useFilterPanelStore } from "~/features/filters/filter-panel.store";
import { MapManager } from "./MapManager";
import { MapManagerProvider, useMapManager } from "./MapManagerContext";

// The pickers that walk the element store skip a hidden Object Group's objects only through the
// `HiddenObjectGroups` the provider hands the manager it builds. `MapManager.hidden.test.ts`
// builds its own manager, so this file checks that hand-off through the provider.

const group = (key: string, ...members: string[]): ObjectGroup => ({
    id: `id-${key}`,
    key,
    name: key,
    locked: false,
    retired: false,
    members: new Set(members),
});

const stale = () => Date.now() + 60_000;

const point = (objectId: string) =>
    Point.create({ position: [5, 5], meta: { objectId, source: "feed", stale: stale() } });

const area = (objectId: string) =>
    Polygon.create({
        positions: [0, 0, 10, 0, 10, 10, 0, 10],
        meta: { objectId, source: "feed", stale: stale() },
    });

const square: [number, number][] = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
];

type Seen = { manager: MapManager; ingest: ReturnType<typeof _useIngestContext> };

function Probe({ onRender }: { onRender: (seen: Seen) => void }) {
    onRender({ manager: useMapManager(), ingest: _useIngestContext() });
    return null;
}

function renderProvider() {
    let seen: Seen | undefined;
    // No react-map-gl <Map> is mounted, so the provider builds its manager and binds no map.
    const view = render(
        <MapManagerProvider>
            <Probe onRender={(s) => (seen = s)} />
        </MapManagerProvider>,
    );
    if (!seen) throw new Error("The provider rendered no manager.");
    const { manager, ingest } = seen;
    ingest.objectGroups.replace("feed", {
        revision: 1,
        groups: [group("squad", "hidden-one", "hidden-area")],
    });
    return { manager, store: ingest.store, view };
}

afterEach(() => {
    useFilterPanelStore.setState(useFilterPanelStore.getInitialState(), true);
});

describe("MapManagerProvider with a hidden Object Group", () => {
    it("hands the hidden groups to its manager, so the point fallback pick skips a hidden polygon", () => {
        const { manager, store, view } = renderProvider();
        act(() => store.add([area("hidden-area")]));
        expect(manager.pickAtLngLat(5, 5)?.objectId).toBe("hidden-area");

        act(() => useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-squad"));

        expect(manager.pickAtLngLat(5, 5)).toBeUndefined();
        view.unmount();
    });

    it("hands the hidden groups to its manager, so the polygon pick skips a hidden object", () => {
        const { manager, store, view } = renderProvider();
        act(() => store.add([point("hidden-one"), point("shown")]));
        act(() => useFilterPanelStore.getState().toggleHiddenObjectGroup("feed", "id-squad"));

        expect(manager.pickInsidePolygon(square).map((e) => e.objectId)).toEqual(["shown"]);
        view.unmount();
    });
});
