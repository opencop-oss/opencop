// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { createContext, use, type ReactElement, type ReactNode } from "react";
import type { Host } from "@opencop/contributions/host";

const HostContext = createContext<Host | null>(null);

/**
 * Hands `host` to the tree below: the host the composition root built. A thin wrapper over
 * the plain object — it holds no state and no logic — so React code reads the same host that
 * non-React code is given as an argument.
 */
export function HostProvider({
    host,
    children,
}: {
    readonly host: Host;
    readonly children?: ReactNode;
}): ReactElement {
    return <HostContext value={host}>{children}</HostContext>;
}

/** The host the tree runs on: the object {@link HostProvider} was handed. */
export function useAppHost(): Host {
    const host = use(HostContext);
    if (!host)
        throw new Error("useAppHost: render inside a HostProvider (HostProviders provides one)");
    return host;
}
