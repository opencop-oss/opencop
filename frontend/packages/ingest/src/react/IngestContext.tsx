// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { createContext, use, useState, type PropsWithChildren } from "react";
import { localEventSource, type ElementTypeSource } from "@opencop/elements";
import { MessageProcessor } from "../MessageProcessor";
import { ElementStore } from "../ElementStore";
import { ObjectGroupStore } from "../ObjectGroupStore";
import {
    createSourceControllerStore,
    type SourceControllerStore,
} from "../source-controller.store";
import { LocalSource } from "../sources/LocalSource";

export interface IngestContextValue {
    store: ElementStore;
    /** Each source's Object Groups. Written by the source that owns the topic, read by views. */
    objectGroups: ObjectGroupStore;
    controller: SourceControllerStore;
    /**
     * The locally-drawn-element source. Exposed because it *owns* local data
     * (IndexedDB): local mutations are routed to it rather than written straight
     * to the store, so the store stays a pure projection of its sources.
     */
    localSource: LocalSource;
    /** Decodes a source's wire messages with the decoders each element type's owner registered. */
    processor: MessageProcessor;
    policy?: {
        shouldEnableOnRegister?: (sourceId: string) => boolean;
    };
}
const IngestContext = createContext<IngestContextValue | null>(null);

export interface IngestProviderProps extends PropsWithChildren {
    policy?: IngestContextValue["policy"];
    /**
     * Each element type's decoders, by type: the host's element-type registry, read at each
     * decode. Captured when the provider mounts; a different source passed later is ignored.
     */
    elementTypes: ElementTypeSource;
}

export function IngestProvider({ children, policy, elementTypes }: IngestProviderProps) {
    const [types] = useState(() => elementTypes);
    const [value] = useState<IngestContextValue>(() => {
        const store = new ElementStore();
        const objectGroups = new ObjectGroupStore();
        const controller = createSourceControllerStore({
            // A source that stops, by being hidden or leaving the source set, takes its groups
            // with its elements: its next snapshot starts from nothing.
            purgeSource: (sourceId) => {
                store.deleteBySource(sourceId);
                objectGroups.clear(sourceId);
            },
        });
        const processor = new MessageProcessor(types);
        const localSource = new LocalSource(localEventSource, types).bind(store.add.bind(store));

        // `localSource` is NOT registered here. Like every other source it is
        // supplied to the controller's `reconcile` as part of the desired source
        // set for the current mode (see `RegisterMySources`), so entering
        // historical mode evicts it — clearing its rows from the store while its
        // IndexedDB rows survive — and leaving re-admits it, re-hydrating them.

        // NOTE: persistence is deliberately NOT a mirror of the store.
        //
        // It used to be: `store.on("remove") -> localSource.remove(key)`. That made
        // IndexedDB follow the store, so *any* store removal deleted user data —
        // including `deleteBySource`, which is how a source is purged when it is
        // merely disabled. Evicting the local source would therefore erase the
        // user's drawings. Ownership is now inverted: `LocalSource` owns IndexedDB
        // and projects into the store (see `LocalSource.add`/`delete`), so eviction
        // ("the source went away") and deletion ("the user removed this") are
        // distinct operations.
        //
        // The ONE store-driven removal we DO mirror is genuine stale expiry: when
        // the sweep evicts a local element because its user-set `stale` time
        // passed (the `expire` event, NOT the `remove` event), its persisted row
        // must go too — otherwise it lingers in IndexedDB forever, rehydrated as a
        // stale no-op on every load. This is safe precisely because `expire` fires
        // only on expiry, never on source eviction.
        store.on("expire", (elements) => {
            for (const element of elements) {
                if (element.source === localEventSource) localSource.remove(element.key);
            }
        });

        return { store, objectGroups, controller, localSource, processor, policy };
    });

    return <IngestContext value={value}>{children}</IngestContext>;
}

/** @internal DO NOT USE OUTSIDE OF `@opencop/ingest`. Exported for current coupling in the map/historical data planes (`MapManagerContext`, `HistoricalDataContext`). */
export function useIngestContext(): IngestContextValue {
    const ctx = use(IngestContext);
    if (!ctx) throw new Error("useIngestContext must be used within an IngestProvider");
    return ctx;
}
