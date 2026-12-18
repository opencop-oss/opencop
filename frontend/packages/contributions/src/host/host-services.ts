// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ElementRef } from "@opencop/elements";
import { noop } from "lodash";
import { createElement } from "react";
import type { Containment, ContributionOwner } from "../containment/index.ts";
import type { HostServiceSource, HostServices } from "../host-services.ts";
import type { HostServicesResolver } from "../HostServicesContext.tsx";
import { createPort, readPort, subscribePort, type Port } from "../port.ts";

/** The host's per-owner {@link HostServices}. One per host. */
export interface HostServiceBroker {
    /** `owner`'s services: the same object on every call. */
    servicesFor(owner: ContributionOwner): HostServices;
    /**
     * Close every realtime subscription `owner` opened, including those a still-mounted
     * component holds; such a component subscribes again only when it remounts. Every one is
     * closed even when one throws; the errors then throw together. Its services stay the same
     * object and stay usable, because a contribution context holds them from its creation.
     */
    releaseOwner(owner: ContributionOwner): void;
}

const ownerKey = ({ ownerKind, ownerId }: ContributionOwner) => `${ownerKind}:${ownerId}`;

/**
 * Ports from `factory`, one per key: asking again for a key returns the same port, so a
 * component that asks on every render subscribes once. A port leaves the cache when its
 * last subscriber goes; one asked for and never followed stays until it is followed and
 * let go.
 */
function cachedPorts<A, T>(
    keyOf: (arg: A) => string,
    factory: (arg: A) => Port<T>,
): (arg: A) => Port<T> {
    const cache = new Map<string, { readonly port: Port<T>; subscribers: number }>();
    return (arg) => {
        const key = keyOf(arg);
        const cached = cache.get(key);
        if (cached) return cached.port;
        const inner = factory(arg);
        const entry = {
            port: createPort(
                () => readPort(inner),
                (listener) => {
                    entry.subscribers += 1;
                    const unsubscribe = subscribePort(inner, listener);
                    return () => {
                        unsubscribe();
                        entry.subscribers -= 1;
                        if (entry.subscribers === 0 && cache.get(key) === entry) cache.delete(key);
                    };
                },
            ),
            subscribers: 0,
        };
        cache.set(key, entry);
        return entry.port;
    };
}

/** The cache key of an element's identity. */
export const identityKey = ({ sourceId, objectId }: ElementRef) =>
    JSON.stringify([sourceId, objectId]);

/**
 * Resolves `broker`'s services for any owner, native or plugin: the same per-owner object its
 * `ctx.host` is. Per owner is for attribution and release, not a boundary between owners —
 * the browser is not a sandbox between the code it runs.
 */
export function ownerServices(broker: HostServiceBroker): HostServicesResolver {
    return (owner) => broker.servicesFor(owner);
}

/**
 * Build per-owner services over `source`. Each owner's realtime handlers run contained
 * under that owner, and its subscriptions are journaled so {@link
 * HostServiceBroker.releaseOwner} can close them. A toast body it shows renders in a
 * contribution boundary under that owner, so a body that throws costs only itself, not the
 * host's toast stack. Element ports are shared by every owner and cached by identity.
 */
export function createHostServiceBroker(
    source: HostServiceSource,
    containment: Pick<Containment, "guard" | "ContributionBoundary">,
): HostServiceBroker {
    const element = cachedPorts(identityKey, source.map.element);
    const owners = new Map<
        string,
        { readonly services: HostServices; readonly open: Set<() => void> }
    >();

    function build(owner: ContributionOwner) {
        const open = new Set<() => void>();
        const services: HostServices = {
            notifications: {
                show: (toast) =>
                    source.notifications.show(
                        toast.content
                            ? {
                                  ...toast,
                                  content: createElement(containment.ContributionBoundary, {
                                      origin: {
                                          owner,
                                          contribution: "notification",
                                          phase: "content",
                                      },
                                      children: toast.content,
                                  }),
                              }
                            : toast,
                    ),
            },
            user: source.user,
            map: {
                element,
                selectAndFocus: source.map.selectAndFocus,
                panelExcludedIds: source.map.panelExcludedIds,
            },
            realtime: {
                subscribe(destination, handler) {
                    const close = source.realtime.subscribe(
                        destination,
                        containment.guard(
                            { owner, contribution: `realtime/${destination}`, phase: "handler" },
                            handler,
                            noop,
                        ),
                    );
                    let closed = false;
                    const dispose = () => {
                        if (closed) return;
                        closed = true;
                        open.delete(dispose);
                        close();
                    };
                    open.add(dispose);
                    return dispose;
                },
            },
            queries: source.queries,
        };
        return { services, open };
    }

    return {
        servicesFor(owner) {
            const key = ownerKey(owner);
            let entry = owners.get(key);
            if (!entry) {
                entry = build(owner);
                owners.set(key, entry);
            }
            return entry.services;
        },
        releaseOwner(owner) {
            const key = ownerKey(owner);
            const entry = owners.get(key);
            if (!entry) return;
            const errors: unknown[] = [];
            for (const dispose of [...entry.open]) {
                try {
                    dispose();
                } catch (error) {
                    errors.push(error);
                }
            }
            if (errors.length)
                throw new AggregateError(errors, `[host-services]: release of ${key}`);
        },
    };
}
