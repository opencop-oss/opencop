// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { usePanelSectionsStore } from "./panel-sections.store";

const KEY = "opencop:panel-sections";

// Loading the store saves its first state, so each case starts from empty storage.
beforeEach(() => localStorage.clear());
afterEach(() => {
    localStorage.clear();
    usePanelSectionsStore.setState({ open: {}, heights: {} });
});

describe("panel-sections store", () => {
    it("seeds open state from the filter and settings stores on first load", async () => {
        localStorage.setItem(
            "opencop:filter-panel",
            JSON.stringify({
                state: { expandedSections: { "data-sources": true, layers: false } },
            }),
        );
        localStorage.setItem(
            "opencop:map-settings",
            JSON.stringify({ state: { accordion: ["general", "text"] } }),
        );

        await usePanelSectionsStore.persist.rehydrate();

        expect(usePanelSectionsStore.getState().open).toEqual({
            "filters:data-sources": true,
            "filters:layers": false,
            "settings:general": true,
            "settings:text": true,
        });
        // Saved right away, so the seed survives the legacy stores rewriting their blobs.
        await Promise.resolve();
        expect(JSON.parse(localStorage.getItem(KEY) ?? "{}").state?.open).toEqual(
            usePanelSectionsStore.getState().open,
        );
    });

    it("keeps its own saved state over the legacy stores", async () => {
        localStorage.setItem(
            "opencop:filter-panel",
            JSON.stringify({ state: { expandedSections: { layers: true } } }),
        );
        localStorage.setItem(
            KEY,
            JSON.stringify({
                state: {
                    open: { "overlays:weather": false },
                    heights: { filters: { layers: 120 } },
                },
                version: 1,
            }),
        );

        await usePanelSectionsStore.persist.rehydrate();

        expect(usePanelSectionsStore.getState().open).toEqual({ "overlays:weather": false });
        expect(usePanelSectionsStore.getState().heights).toEqual({ filters: { layers: 120 } });
    });

    it("saves each panel's heights separately", () => {
        const { setPanelHeights } = usePanelSectionsStore.getState().actions;
        setPanelHeights("filters", { layers: 100, "data-sources": 200 });
        setPanelHeights("overlays", { imagery: 80 });

        expect(usePanelSectionsStore.getState().heights).toEqual({
            filters: { layers: 100, "data-sources": 200 },
            overlays: { imagery: 80 },
        });
    });
});
