// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { createContext, use, useEffect, useState, type ReactNode } from "react";
import { useMap } from "react-map-gl/maplibre";
import { MapManager } from "./MapManager";
import {
    _useIngestContext,
    createActions,
    type ElementStore,
    type LocalSource,
} from "@opencop/ingest";
import { registerPerfBridge } from "./perf-bridge";
import type { HiddenObjectGroups } from "~/features/filters/HiddenObjectGroups";
import { useHiddenObjectGroups } from "~/features/filters/HiddenObjectGroupsContext";
import { useInteractionRuntime } from "./interaction-runtime/RuntimeContext";
import type { InteractionRuntime } from "./interaction-runtime/contract";
import { createInteractionEnvironment } from "./interaction-environment";
import { useAppHost } from "~/features/contributions/HostContext";
import { installInteractionDebugBridge } from "./interaction-debug-bridge";
import {
    attachHiddenObjectsPolicy,
    attachMapSelectionEscape,
    attachSelectionPolicy,
} from "./selection.policy";
import { attachHistoricalModePolicy } from "./historical-mode.policy";
import { attachStackedObjectSelectionSurface } from "./stacked-object-selection.store";

/**
 * Construct the map manager once, and in DEV the debug bridge over it and `interaction`.
 * Construction only — nothing binds here. The manager
 * needs element actions for the interaction runtime's custody sink, and those route local
 * elements through `LocalSource`, so the ingest context's source comes along.
 */
function initMapManager(
    elementStore: ElementStore,
    localSource: LocalSource,
    interaction: InteractionRuntime,
    hidden: HiddenObjectGroups | null,
): MapManager {
    const actions = createActions(elementStore, localSource);
    const manager = new MapManager(elementStore, actions, hidden ?? undefined);

    if (import.meta.env.DEV) {
        registerPerfBridge(elementStore);
        installInteractionDebugBridge(manager, interaction);
    }

    return manager;
}

const MapManagerContext = createContext<MapManager | null>(null);

export function useMapManager(): MapManager {
    const ctx = use(MapManagerContext);
    if (!ctx) throw new Error("useMapManager must be used within a MapManagerProvider.");
    return ctx;
}

export function MapManagerProvider({ children }: { children: ReactNode }) {
    // TODO: REMOVE USE OF HOOK.
    const { store, localSource } = _useIngestContext();
    const host = useAppHost();
    const interaction = useInteractionRuntime();
    const hidden = useHiddenObjectGroups();
    const [manager] = useState(() => initMapManager(store, localSource, interaction, hidden));
    const { current: mapRef } = useMap();

    useEffect(() => {
        if (!mapRef) return;
        const map = mapRef.getMap();
        // The runtime binds before the map: its `onMap` subscriptions queue in
        // the manager until `bindMap` flushes them, and a session can never
        // see a manager without a runtime.
        manager.bindInteraction(interaction, createInteractionEnvironment(host));
        manager.bindMap(map);
        manager.init();
        // The map feature's own reactions — the selection following a custody
        // session, the disambiguation popover declaring itself a map surface,
        // the live↔historical flip dropping the interaction state — and its
        // claim on Escape for the map selection. Attached by the feature that
        // owns them, not by the runtime; detached after `dispose()`, so they
        // still hear the session that teardown ends.
        const detachPolicies = [
            attachSelectionPolicy(interaction, manager),
            attachStackedObjectSelectionSurface(interaction),
            attachMapSelectionEscape(interaction, manager),
            attachHistoricalModePolicy(interaction, manager),
            ...(hidden ? [attachHiddenObjectsPolicy(manager, hidden)] : []),
        ];
        if (import.meta.env.DEV && window.__opencop_perf) {
            window.__opencop_perf._map = map;
        }
        return () => {
            manager.dispose();
            for (const detach of detachPolicies) detach();
        };
    }, [hidden, host, interaction, manager, mapRef]);

    return <MapManagerContext value={manager}>{children}</MapManagerContext>;
}
