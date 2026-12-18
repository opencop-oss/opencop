// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { noop } from "lodash";
import type { QueryClient } from "@tanstack/react-query";
import { AUTH_QUERY_KEY, type AuthUser, type UserPreferences } from "@opencop/api";
import { getElementKey, type Element } from "@opencop/elements";
import type { OCMPClient } from "@opencop/websocket";
import {
    createPort,
    createPortCell,
    readPort,
    subscribePort,
    type HostServiceSource,
    type HostToast,
} from "@opencop/contributions";
import { dataSourceQueries } from "~/features/data-sources/data-sources.queries";
import { useFilterPanelStore } from "~/features/filters/filter-panel.store";
import { layerQueries } from "~/features/layers/layers.queries";
import { useMapStore } from "~/features/map/core/map.store";
import { focusOnElement } from "~/features/map/element-focus.util";
import { getInteractionState } from "~/features/map/interaction-runtime/session/selectors";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";
import { preferencesQueries } from "~/features/preferences/preferences.queries";
import { detectTimezone } from "~/features/preferences/timezone.util";
import type { ElementStore } from "@opencop/ingest";

/*
 * The app's host services. Some of what they read lives in React contexts (the toast
 * stack, the query client, the element store, the shared websocket client), so
 * `HostServicesBridge`, mounted inside those providers, pushes each into a cell here.
 * The map's own stores are read directly, and the user's id and time zone from the
 * query cache.
 */

/** The cells `HostServicesBridge` fills from the app's React contexts. */
export const hostServiceCells = {
    showToast: createPortCell<(toast: HostToast) => void>(noop),
    queryClient: createPortCell<QueryClient | null>(null),
    realtimeClient: createPortCell<OCMPClient | null>(null),
    elementStore: createPortCell<ElementStore | null>(null),
};
const { showToast, queryClient, realtimeClient, elementStore } = hostServiceCells;

/**
 * A value read from the query cache, following the cache as it changes. Reads only: the
 * queries it reads are the app shell's (auth, user preferences), already fetched and
 * kept by the components that need them. `select` must return a primitive, or the same
 * reference until the value changes.
 */
function cachePort<T>(select: (client: QueryClient | null) => T) {
    return createPort(
        () => select(readPort(queryClient.port)),
        (listener) => {
            let stop = readPort(queryClient.port)?.getQueryCache().subscribe(listener) ?? noop;
            const stopFollowing = subscribePort(queryClient.port, () => {
                stop();
                stop = readPort(queryClient.port)?.getQueryCache().subscribe(listener) ?? noop;
                listener();
            });
            return () => {
                stopFollowing();
                stop();
            };
        },
    );
}

const userId = cachePort((client) => client?.getQueryData<AuthUser>(AUTH_QUERY_KEY)?.user.id ?? "");
const timezone = cachePort(
    (client) =>
        client?.getQueryData<UserPreferences>(preferencesQueries.current().queryKey)?.timezone ??
        detectTimezone(),
);

let excludedSource: readonly string[] | undefined;
let excludedSet: ReadonlySet<string> = new Set();
const panelExcludedIds = createPort<ReadonlySet<string>>(
    () => {
        const ids = useFilterPanelStore.getState().excludedIds;
        if (ids !== excludedSource) {
            excludedSource = ids;
            excludedSet = new Set(ids);
        }
        return excludedSet;
    },
    (listener) => useFilterPanelStore.subscribe(listener),
);

const STORE_EVENTS = ["add", "remove", "update"] as const;

/** Hear `store`'s changes to `key`; returns the unsubscribe. */
function onElementChange(store: ElementStore | null, key: string, listener: () => void) {
    if (!store) return noop;
    const onChange = (elements: Element[]) => {
        if (elements.some((element) => element.key === key)) listener();
    };
    for (const event of STORE_EVENTS) store.on(event, onChange);
    return () => {
        for (const event of STORE_EVENTS) store.off(event, onChange);
    };
}

/** The element `identity` names, following the store as the ingest provider replaces it. */
function elementPort(identity: { sourceId: string; objectId: string }) {
    const key = getElementKey(identity);
    return createPort<Element | undefined>(
        () => readPort(elementStore.port)?.get(key),
        (listener) => {
            let stop = onElementChange(readPort(elementStore.port), key, listener);
            const stopFollowing = subscribePort(elementStore.port, () => {
                stop();
                stop = onElementChange(readPort(elementStore.port), key, listener);
                listener();
            });
            return () => {
                stopFollowing();
                stop();
            };
        },
    );
}

/**
 * The app's {@link HostServiceSource}, handed to `createHost`: over `interaction`, the
 * interaction runtime the host's map runs, which `selectAndFocus` defers to.
 */
export function createAppHostServices(interaction: InteractionRuntime): HostServiceSource {
    return {
        notifications: { show: (toast) => readPort(showToast.port)(toast) },
        user: { id: userId, timezone },
        map: {
            element: elementPort,
            selectAndFocus(identity) {
                const key = getElementKey(identity);
                const element = readPort(elementStore.port)?.get(key);
                if (!element || getInteractionState(interaction).session.kind !== "idle") return;
                const { select, flyTo, fitBounds } = useMapStore.getState();
                select(key);
                focusOnElement(element, { flyTo, fitBounds });
            },
            panelExcludedIds,
        },
        realtime: {
            // Follows the shared client: subscribed while one exists, moved when it is replaced.
            subscribe(destination, handler) {
                let client = readPort(realtimeClient.port);
                client?.subscribe(destination, handler);
                const stopFollowing = subscribePort(realtimeClient.port, () => {
                    client?.unsubscribe(destination, handler);
                    client = readPort(realtimeClient.port);
                    client?.subscribe(destination, handler);
                });
                return () => {
                    stopFollowing();
                    client?.unsubscribe(destination, handler);
                };
            },
        },
        queries: {
            myLayers: () => layerQueries.myList(),
            layerDataSources: (layerId) => layerQueries.dataSources(layerId),
            myDataSources: () => dataSourceQueries.myList(),
        },
    };
}
