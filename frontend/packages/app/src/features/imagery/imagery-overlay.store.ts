// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface ImageryOverlayEntry {
    id: string;
    opacity: number;
    /** ISO 8601 UTC timestamp for WMS TIME parameter. null = no time filter. */
    time: string | null;
    visible: boolean;
}

interface ImageryOverlayState {
    /** Ordered list of active overlay tile IDs + opacity. Index 0 = visually on top. Persisted;
     *  `reconcile` drops tiles the server no longer has once the tile list loads. */
    overlays: ImageryOverlayEntry[];
    /** The Overlays tab's row order as last dragged, active or not. Empty until the first drag. */
    listOrder: string[];
}

interface ImageryOverlayActions {
    toggleOverlay(id: string): void;
    setOverlayOpacity(id: string, opacity: number): void;
    setOverlayTime(id: string, time: string | null): void;
    setOverlayVisible(id: string, visible: boolean): void;
    /** Remove entries for tile IDs that no longer exist on the server. */
    reconcile(tileIds: string[]): void;
    /** Records the row order and reorders active overlays to match it (inactive IDs are ignored). */
    reorderOverlays(ids: string[]): void;
}

type ImageryOverlayStore = ImageryOverlayState & { actions: ImageryOverlayActions };

const DEFAULT_OVERLAY_OPACITY = 50;
const STORAGE_KEY = "opencop:imagery-overlays";

export const useImageryOverlayStore = create<ImageryOverlayStore>()(
    persist(
        (set) => ({
            overlays: [],
            listOrder: [],
            actions: {
                toggleOverlay(id) {
                    set((prev) => {
                        const isActive = prev.overlays.some((o) => o.id === id);
                        if (isActive) {
                            return { overlays: prev.overlays.filter((o) => o.id !== id) };
                        }
                        return {
                            overlays: [
                                ...prev.overlays,
                                { id, opacity: DEFAULT_OVERLAY_OPACITY, time: null, visible: true },
                            ],
                        };
                    });
                },
                setOverlayVisible(id, visible) {
                    set((prev) => ({
                        overlays: prev.overlays.map((o) => (o.id === id ? { ...o, visible } : o)),
                    }));
                },
                setOverlayOpacity(id, opacity) {
                    set((prev) => ({
                        overlays: prev.overlays.map((o) => (o.id === id ? { ...o, opacity } : o)),
                    }));
                },
                setOverlayTime(id, time) {
                    set((prev) => ({
                        overlays: prev.overlays.map((o) => (o.id === id ? { ...o, time } : o)),
                    }));
                },
                reconcile(tileIds) {
                    set((prev) => {
                        const validIds = new Set(tileIds);
                        const next = prev.overlays.filter((o) => validIds.has(o.id));
                        const listOrder = prev.listOrder.filter((id) => validIds.has(id));
                        if (
                            next.length === prev.overlays.length &&
                            listOrder.length === prev.listOrder.length
                        )
                            return {};
                        return { overlays: next, listOrder };
                    });
                },
                reorderOverlays(ids) {
                    set((prev) => {
                        const overlayById = new Map(prev.overlays.map((o) => [o.id, o]));
                        const next = ids.flatMap((id) => {
                            const o = overlayById.get(id);
                            return o ? [o] : [];
                        });
                        if (next.every((o, i) => o.id === prev.overlays[i]?.id))
                            return { listOrder: ids };
                        return { overlays: next, listOrder: ids };
                    });
                },
            },
        }),
        {
            name: STORAGE_KEY,
            version: 1,
            partialize: ({ overlays, listOrder }) => ({ overlays, listOrder }),
        },
    ),
);

export function useImageryOverlayActions(): ImageryOverlayActions {
    return useImageryOverlayStore((s) => s.actions);
}
