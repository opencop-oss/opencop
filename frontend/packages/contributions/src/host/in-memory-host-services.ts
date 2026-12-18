// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { Element, ElementRef } from "@opencop/elements";
import type { HostServiceSource, HostToast, RealtimeHandler } from "../host-services.ts";
import { createPortCell, type PortCell } from "../port.ts";
import { identityKey } from "./host-services.ts";

/** In-memory host services, for a test host: every value settable, every action recorded. */
export interface InMemoryHostServices extends HostServiceSource {
    /** Every toast shown, in order. */
    readonly toasts: readonly HostToast[];
    readonly userId: PortCell<string>;
    readonly timezone: PortCell<string>;
    readonly panelExcludedIds: PortCell<ReadonlySet<string>>;
    /** Put an element where `map.element` finds it; `undefined` removes it. */
    setElement(identity: ElementRef, element: Element | undefined): void;
    /** Every `map.selectAndFocus` call, in order. */
    readonly focused: readonly ElementRef[];
    /** Deliver `payload` to every handler subscribed on `destination`. */
    publish(destination: string, payload: Uint8Array): void;
    /** The destinations with at least one open subscription. */
    subscribedDestinations(): readonly string[];
}

/**
 * Host services held in memory. Queries resolve to empty lists under `["test", …]` keys;
 * a test that needs data seeds the query client under the key a query returns.
 */
export function createInMemoryHostServices(): InMemoryHostServices {
    const toasts: HostToast[] = [];
    const focused: ElementRef[] = [];
    const elements = new Map<string, PortCell<Element | undefined>>();
    const handlers = new Map<string, Set<RealtimeHandler>>();
    const userId = createPortCell("test-user");
    const timezone = createPortCell("UTC");
    const panelExcludedIds = createPortCell<ReadonlySet<string>>(new Set());

    const elementCell = (identity: ElementRef) => {
        const key = identityKey(identity);
        let cell = elements.get(key);
        if (!cell) {
            cell = createPortCell<Element | undefined>(undefined);
            elements.set(key, cell);
        }
        return cell;
    };

    return {
        toasts,
        userId,
        timezone,
        panelExcludedIds,
        focused,
        notifications: { show: (toast) => void toasts.push(toast) },
        user: { id: userId.port, timezone: timezone.port },
        map: {
            element: (identity) => elementCell(identity).port,
            selectAndFocus: (identity) => void focused.push(identity),
            panelExcludedIds: panelExcludedIds.port,
        },
        realtime: {
            subscribe(destination, handler) {
                const set = handlers.get(destination) ?? new Set<RealtimeHandler>();
                handlers.set(destination, set);
                set.add(handler);
                return () => {
                    set.delete(handler);
                    if (set.size === 0) handlers.delete(destination);
                };
            },
        },
        queries: {
            myLayers: () => ({ queryKey: ["test", "myLayers"], queryFn: async () => [] }),
            layerDataSources: (layerId) => ({
                queryKey: ["test", "layerDataSources", layerId],
                queryFn: async () => [],
            }),
            myDataSources: () => ({ queryKey: ["test", "myDataSources"], queryFn: async () => [] }),
        },
        setElement: (identity, element) => elementCell(identity).set(element),
        publish(destination, payload) {
            for (const handler of [...(handlers.get(destination) ?? [])]) handler(payload);
        },
        subscribedDestinations: () => [...handlers.keys()],
    };
}
