// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { HiddenObjectGroupsProvider } from "~/features/filters/HiddenObjectGroupsContext";
import type { ReactNode } from "react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { AuthProvider } from "./features/auth/AuthContext";
import { WebSocketProvider } from "./features/websocket/WebSocketContext";
import { DropNotificationProvider } from "./features/notifications/DropNotificationsContext";
import { HostFilterFieldsProvider } from "./features/filter-fields/HostFilterFieldsProvider";
import { HostServicesProvider } from "@opencop/contributions";
import { useMemo } from "react";
import type { Host } from "@opencop/contributions/host";
import { hostServicesResolver } from "./features/contributions/app-host-services-resolver";
import { HostProvider } from "./features/contributions/HostContext";
import { HostServicesBridge } from "./features/contributions/HostServicesBridge";
import { IngestProvider, type IngestProviderProps } from "@opencop/ingest/provider";
import type { InteractionRuntime } from "./features/map/interaction-runtime/contract";
import { InteractionRuntimeProvider } from "./features/map/interaction-runtime/RuntimeContext";

export interface HostProvidersProps {
    /** The host the tree runs on: the composition root's, or a test's own. */
    readonly host: Host;
    /** The interaction runtime the tree's map runs: the composition root's, or a test's own. */
    readonly interaction: InteractionRuntime;
    readonly queryClient: QueryClient;
    readonly ingestPolicy: IngestProviderProps["policy"];
    /**
     * App start-up side effects (source registration, native and plugin installation). Rendered
     * inside `IngestProvider` and before `HostFilterFieldsProvider`, so contributions register
     * their filter fields before that provider's subtree renders rather than during it.
     */
    readonly effects?: ReactNode;
    readonly children?: ReactNode;
}

/**
 * The contexts every authenticated surface of the host renders inside: data fetching, auth,
 * the WebSocket, ingest, filter fields and drop notifications. Contexts only — the router, the
 * theme and error boundaries belong to whoever mounts this, and mounting it runs none of
 * the app's start-up effects.
 */
export function HostProviders({
    host,
    interaction,
    queryClient,
    ingestPolicy,
    effects,
    children,
}: HostProvidersProps) {
    const resolveHostServices = useMemo(() => hostServicesResolver(host), [host]);
    return (
        <HostProvider host={host}>
            <InteractionRuntimeProvider runtime={interaction}>
                <QueryClientProvider client={queryClient}>
                    <AuthProvider>
                        <WebSocketProvider>
                            <IngestProvider
                                policy={ingestPolicy}
                                elementTypes={host.registries.elementTypes}
                            >
                                {effects}
                                <HiddenObjectGroupsProvider>
                                    <HostFilterFieldsProvider>
                                        <DropNotificationProvider>
                                            <HostServicesProvider resolve={resolveHostServices}>
                                                <HostServicesBridge>{children}</HostServicesBridge>
                                            </HostServicesProvider>
                                        </DropNotificationProvider>
                                    </HostFilterFieldsProvider>
                                </HiddenObjectGroupsProvider>
                            </IngestProvider>
                        </WebSocketProvider>
                    </AuthProvider>
                </QueryClientProvider>
            </InteractionRuntimeProvider>
        </HostProvider>
    );
}
