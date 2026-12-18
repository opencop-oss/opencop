// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ReactElement } from "react";
import type { QueryFunctionContext, QueryKey } from "@tanstack/react-query";
import type { getLayerDataSources, getMyDataSources, getMyLayers } from "@opencop/api";
import type { Element, ElementRef } from "@opencop/elements";
import type { Port } from "./port.ts";

/** A toast in the host's notification stack. */
export interface HostToast {
    readonly title: string;
    readonly type: "info" | "warning" | "success" | "error" | "important";
    readonly description?: string;
    /** A rich body under `description`; mounted outside the map, gone after a few seconds. */
    readonly content?: ReactElement;
}

/** Receives one realtime frame's payload. */
export type RealtimeHandler = (payload: Readonly<Uint8Array>) => void;

type ListOf<F extends (...args: never[]) => Promise<unknown>> = Awaited<ReturnType<F>>;

/**
 * Query options the host owns, for a subject to read with `useQuery` or a query client.
 * Only what a reader needs: the key that shares the host's cache, and how to fetch.
 */
export interface HostQuery<T> {
    readonly queryKey: QueryKey;
    // A method, so the host's own options — typed by their exact key — are assignable.
    queryFn?(context: QueryFunctionContext): T | Promise<T>;
}

/**
 * The host state and actions a native subject reads, built by the host for one owner.
 *
 * Plain TypeScript, so install code, pipelines and listeners use it as easily as a
 * component. A value is a {@link Port}: a component reads it with `usePort`, other code
 * with `readPort` and `subscribePort`. An action is a method. Each owner gets its own
 * object, so the host knows who calls: what an owner opens through it (a realtime
 * subscription) is closed when the host releases that owner.
 *
 * Reached as `ctx.host` at install and with `useHost()` in a contributed component, by a
 * native subject and a plugin alike. Per owner for attribution and release: the browser is not
 * a sandbox between the code it runs, so it is no boundary between owners.
 */
export interface HostServices {
    readonly notifications: {
        /** Show a toast in the host's notification stack. */
        show(toast: HostToast): void;
    };
    readonly user: {
        /** The signed-in user's id; the empty string while signed out. */
        readonly id: Port<string>;
        /** The user's preferred time zone (an IANA name). */
        readonly timezone: Port<string>;
    };
    readonly map: {
        /** The element `identity` names, while the host holds it locally. */
        element(identity: ElementRef): Port<Element | undefined>;
        /**
         * Select the element and frame the camera on it. Does nothing while a tool's session
         * runs, or when the host does not hold the element.
         */
        selectAndFocus(identity: ElementRef): void;
        /** The ids the user removed from the map's Layers & Sources panel. */
        readonly panelExcludedIds: Port<ReadonlySet<string>>;
    };
    readonly realtime: {
        /**
         * Hear every frame on `destination` until the returned disposer runs or the host
         * releases the owner. Subscribe only: no publishing, no connection control. Not a
         * registration, so a gate turning off does not close it: subscribe in a component's
         * effect and close in its cleanup.
         */
        subscribe(destination: string, handler: RealtimeHandler): () => void;
    };
    /**
     * The host's own queries, so a subject shares the host's cache and its invalidation.
     * Each call returns options with a stable key. A query joins this list only when a
     * native subject needs the host's own entry; a subject's own data is its own query
     * options over `ctx.queryClient`.
     */
    readonly queries: {
        /** The caller's active layers. */
        myLayers(): HostQuery<ListOf<typeof getMyLayers>>;
        /** The data sources linked to one layer. */
        layerDataSources(layerId: string): HostQuery<ListOf<typeof getLayerDataSources>>;
        /** The caller's active data sources. */
        myDataSources(): HostQuery<ListOf<typeof getMyDataSources>>;
    };
}

/**
 * What a host supplies to build {@link HostServices}: the same members, with no owner.
 * The host adds the owner — it contains realtime handlers under it and closes its
 * subscriptions on release — and caches each element port by identity, so a port
 * asked for again is the same object.
 */
export type HostServiceSource = HostServices;
