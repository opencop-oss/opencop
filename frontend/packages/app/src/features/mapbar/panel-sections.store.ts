// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { create } from "zustand";
import { persist } from "zustand/middleware";

interface PanelSectionsState {
    /** Open state per `<panel>:<section>` key; a section the user never toggled is absent. */
    open: Record<string, boolean>;
    /** Dragged section heights in px, per panel then section id. */
    heights: Record<string, Record<string, number>>;
    actions: {
        setSectionOpen: (key: string, open: boolean) => void;
        setPanelHeights: (panel: string, heights: Record<string, number>) => void;
    };
}

const PANEL_SECTIONS_KEY = "opencop:panel-sections";
const NO_HEIGHTS: Record<string, number> = {};

/** Reads a persisted zustand blob's state, or nothing when absent or unreadable. */
function readPersisted<T>(key: string): Partial<T> {
    try {
        const raw = localStorage.getItem(key);
        return raw ? ((JSON.parse(raw) as { state?: Partial<T> }).state ?? {}) : {};
    } catch {
        return {};
    }
}

/** Open state the Layers & Sources and Settings panels kept in their own stores before this one. */
function loadLegacySections(): Record<string, boolean> {
    const filters =
        readPersisted<{ expandedSections: Record<string, boolean> }>("opencop:filter-panel")
            .expandedSections ?? {};
    const settings = readPersisted<{ accordion: string[] }>("opencop:map-settings").accordion ?? [];
    return {
        ...Object.fromEntries(
            Object.entries(filters).map(([id, open]) => [panelSectionKey("filters", id), open]),
        ),
        ...Object.fromEntries(settings.map((id) => [panelSectionKey("settings", id), true])),
    };
}

function panelSectionKey(panel: string, section: string): string {
    return `${panel}:${section}`;
}

export const usePanelSectionsStore = create<PanelSectionsState>()(
    persist(
        (set) => ({
            open: {},
            heights: {},
            actions: {
                setSectionOpen: (key, open) =>
                    set((state) => ({ open: { ...state.open, [key]: open } })),
                setPanelHeights: (panel, heights) =>
                    set((state) => ({
                        // Merged, so a section absent from this render keeps its height.
                        heights: {
                            ...state.heights,
                            [panel]: { ...state.heights[panel], ...heights },
                        },
                    })),
            },
        }),
        {
            name: PANEL_SECTIONS_KEY,
            version: 1,
            partialize: (state) => ({ open: state.open, heights: state.heights }),
            merge: (persisted, current) => {
                const saved = persisted as Partial<PanelSectionsState> | undefined;
                return {
                    ...current,
                    open: saved?.open ?? loadLegacySections(),
                    heights: saved?.heights ?? {},
                };
            },
            // Zustand writes after hydration only when a migration ran, so a first-run seed from
            // the legacy stores is saved here; otherwise it is lost once those stores rewrite.
            onRehydrateStorage: () => (state) => {
                if (state && localStorage.getItem(PANEL_SECTIONS_KEY) === null) {
                    queueMicrotask(() => usePanelSectionsStore.setState({}));
                }
            },
        },
    ),
);

/** A mapbar panel section's persisted open state, defaulting to `defaultOpen` until toggled. */
export function usePanelSectionOpen(
    panel: string,
    section: string,
    defaultOpen = true,
): [open: boolean, setOpen: (open: boolean) => void] {
    const key = panelSectionKey(panel, section);
    const open = usePanelSectionsStore((s) => s.open[key] ?? defaultOpen);
    const { setSectionOpen } = usePanelSectionsStore((s) => s.actions);
    return [open, (next) => setSectionOpen(key, next)];
}

/** Every section of one mapbar panel: open state by section id, and a setter. */
export function usePanelSections(panel: string): {
    isOpen: (section: string, defaultOpen?: boolean) => boolean;
    setOpen: (section: string, open: boolean) => void;
} {
    const open = usePanelSectionsStore((s) => s.open);
    const { setSectionOpen } = usePanelSectionsStore((s) => s.actions);
    return {
        isOpen: (section, defaultOpen = true) =>
            open[panelSectionKey(panel, section)] ?? defaultOpen,
        setOpen: (section, next) => setSectionOpen(panelSectionKey(panel, section), next),
    };
}

/** One mapbar panel's dragged section heights, as `PanelSections` props. */
export function usePanelHeights(panel: string): {
    heights: Record<string, number>;
    onHeightsChange: (heights: Record<string, number>) => void;
} {
    const heights = usePanelSectionsStore((s) => s.heights[panel] ?? NO_HEIGHTS);
    const { setPanelHeights } = usePanelSectionsStore((s) => s.actions);
    return { heights, onHeightsChange: (next) => setPanelHeights(panel, next) };
}
