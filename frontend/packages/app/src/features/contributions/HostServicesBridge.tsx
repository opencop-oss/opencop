// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useLayoutEffect, type ReactElement, type ReactNode } from "react";
import { noop } from "lodash";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "~/features/notifications/use-toast.hook";
import { useOCMPClient } from "~/features/websocket/use-ocmp-client.hook";
// The `/provider` subpath, not the barrel's `_useIngestContext`: app tests that mock
// `@opencop/ingest` whole render this bridge, and a wholesale mock of the barrel does not touch a subpath.
import { useIngestContext } from "@opencop/ingest/provider";
import { hostServiceCells } from "./app-host-services";

/**
 * Pushes the context-held handles the app's host services read into their cells. Mount it
 * inside the query, websocket, ingest and drop-notification providers. It reads handles
 * only, never a query, so it fetches nothing itself.
 */
export function HostServicesBridge({ children }: { readonly children?: ReactNode }): ReactElement {
    const { showToast } = useToast();
    const queryClient = useQueryClient();
    const [client] = useOCMPClient();
    const { store } = useIngestContext();

    // Layout effects run before every passive effect in the tree, so a sibling's mount
    // effect never reads an unfilled cell; unmount puts each cell back to empty.
    useLayoutEffect(() => fill(hostServiceCells.showToast, showToast, noop), [showToast]);
    useLayoutEffect(() => fill(hostServiceCells.queryClient, queryClient, null), [queryClient]);
    useLayoutEffect(() => fill(hostServiceCells.realtimeClient, client, null), [client]);
    useLayoutEffect(() => fill(hostServiceCells.elementStore, store, null), [store]);

    return <>{children}</>;
}

function fill<T>(cell: { set(value: T): void }, value: T, empty: T): () => void {
    cell.set(value);
    return () => cell.set(empty);
}
