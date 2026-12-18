// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import { render } from "~/test";
import { useMapStore } from "./core/map.store";
import { MapStoreSync } from "./MapStoreSync";

const map = vi.hoisted(() => ({ flyTo: vi.fn(), jumpTo: vi.fn(), fitBounds: vi.fn() }));

vi.mock("react-map-gl/maplibre", async (importOriginal) => ({
    ...(await importOriginal<typeof import("react-map-gl/maplibre")>()),
    useMap: () => ({ current: { getMap: () => map } }),
}));

vi.mock("./MapManagerContext", () => ({
    useMapManager: () => ({ restoreSelection: vi.fn(), clearSelection: vi.fn() }),
}));

describe("MapStoreSync", () => {
    it("records a selection act when Back rehydrates a different selection", async () => {
        window.history.replaceState({}, "", "/map?selected=src:b");
        useMapStore.setState({ selected: "src:a", selectionAct: null });
        render(<MapStoreSync />);

        window.dispatchEvent(new PopStateEvent("popstate"));

        await vi.waitFor(() =>
            expect(useMapStore.getState().selectionAct).toEqual({ kind: "selected" }),
        );
        window.history.replaceState({}, "", "/");
    });
});
