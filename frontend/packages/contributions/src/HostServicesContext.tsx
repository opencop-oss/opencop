// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    createContext,
    use,
    useCallback,
    useSyncExternalStore,
    type ReactElement,
    type ReactNode,
} from "react";
import type { ContributionOwner } from "./containment/origin.ts";
import { useContributionOwner } from "./containment/owner-context.ts";
import type { HostServices } from "./host-services.ts";
import { readPort, subscribePort, type Port } from "./port.ts";

/** Resolves an owner to its services; `undefined` for an owner the host gives none. */
export type HostServicesResolver = (owner: ContributionOwner) => HostServices | undefined;

const ResolverContext = createContext<HostServicesResolver | null>(null);

/**
 * Provides the host's per-owner services to every contributed component below. The host
 * renders it once, at its root; which owner a component belongs to comes from the
 * contribution boundary around it.
 */
export function HostServicesProvider({
    resolve,
    children,
}: {
    readonly resolve: HostServicesResolver;
    readonly children: ReactNode;
}): ReactElement {
    return <ResolverContext value={resolve}>{children}</ResolverContext>;
}

/**
 * The services the host built for the owner of the contributed component this renders
 * in. Throws when there is no owner (the component is not contained by the host), no
 * provider, or the host's resolver gives the owner no services.
 */
export function useHost(): HostServices {
    const resolve = use(ResolverContext);
    const owner = useContributionOwner();
    if (!resolve) throw new Error("useHost must be used within a HostServicesProvider");
    if (!owner)
        throw new Error(
            "useHost must be used inside a contributed component the host contains (no owner here)",
        );
    const services = resolve(owner);
    if (!services) throw new Error(`useHost: the host gives "${owner.ownerId}" no services`);
    return services;
}

/**
 * Read a {@link Port} in a component, re-rendering when its value changes. The port must
 * be the same object across renders — the host's ports are — or this resubscribes on
 * every render.
 */
export function usePort<T>(port: Port<T>): T {
    const subscribe = useCallback((listener: () => void) => subscribePort(port, listener), [port]);
    const get = useCallback(() => readPort(port), [port]);
    return useSyncExternalStore(subscribe, get, get);
}
