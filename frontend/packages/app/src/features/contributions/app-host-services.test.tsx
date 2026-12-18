// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { QueryClient } from "@tanstack/react-query";
import { noop } from "lodash";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTH_QUERY_KEY } from "@opencop/api";
import { readPort, subscribePort } from "@opencop/contributions";
import type { OCMPClient } from "@opencop/websocket";
import { createTestUser, render } from "~/test";
import { testRuntime } from "~/test/host";
import { createAppHostServices, hostServiceCells } from "./app-host-services";

/** The app's host services over the test's own runtime. */
const services = () => createAppHostServices(testRuntime());

const mockShowToast = vi.fn();
vi.mock("~/features/notifications/use-toast.hook", () => ({
    useToast: () => ({ showToast: mockShowToast }),
}));

/** A client with only the calls the realtime service makes. */
function fakeClient(): OCMPClient {
    const calls: Partial<OCMPClient> = { subscribe: vi.fn(), unsubscribe: vi.fn() };
    return calls as OCMPClient;
}

afterEach(() => {
    hostServiceCells.showToast.set(noop);
    hostServiceCells.queryClient.set(null);
    hostServiceCells.realtimeClient.set(null);
    hostServiceCells.elementStore.set(null);
});

describe("realtime.subscribe", () => {
    it("subscribes on the current client and moves the subscription when the client is replaced", () => {
        const first = fakeClient();
        const second = fakeClient();
        const handler = vi.fn();
        hostServiceCells.realtimeClient.set(first);

        const stop = services().realtime.subscribe("/topic/a", handler);
        expect(first.subscribe).toHaveBeenCalledWith("/topic/a", handler);

        hostServiceCells.realtimeClient.set(second);
        expect(first.unsubscribe).toHaveBeenCalledWith("/topic/a", handler);
        expect(second.subscribe).toHaveBeenCalledWith("/topic/a", handler);

        stop();
        expect(second.unsubscribe).toHaveBeenCalledWith("/topic/a", handler);
    });

    it("subscribes once a client arrives when none existed at subscribe time", () => {
        const client = fakeClient();
        const handler = vi.fn();

        const stop = services().realtime.subscribe("/topic/a", handler);
        hostServiceCells.realtimeClient.set(client);
        expect(client.subscribe).toHaveBeenCalledWith("/topic/a", handler);

        stop();
        expect(client.unsubscribe).toHaveBeenCalledWith("/topic/a", handler);
    });

    it("stops following the client after the disposer runs", () => {
        const first = fakeClient();
        const second = fakeClient();
        hostServiceCells.realtimeClient.set(first);

        services().realtime.subscribe("/topic/a", vi.fn())();
        hostServiceCells.realtimeClient.set(second);

        expect(second.subscribe).not.toHaveBeenCalled();
    });
});

describe("user.id", () => {
    it("follows the auth query in the current query client", () => {
        const client = new QueryClient();
        const listener = vi.fn();
        const stop = subscribePort(services().user.id, listener);

        hostServiceCells.queryClient.set(client);
        expect(readPort(services().user.id)).toBe("");

        const user = createTestUser();
        client.setQueryData(AUTH_QUERY_KEY, user);
        expect(readPort(services().user.id)).toBe(user.user.id);
        expect(listener).toHaveBeenCalled();

        stop();
    });
});

describe("HostServicesBridge", () => {
    it("fills the cells while mounted and empties them on unmount", () => {
        const { queryClient, unmount } = render(<div />);

        expect(readPort(hostServiceCells.queryClient.port)).toBe(queryClient);
        expect(readPort(hostServiceCells.elementStore.port)).not.toBeNull();
        services().notifications.show({ title: "Saved", type: "success" });
        expect(mockShowToast).toHaveBeenCalledWith({ title: "Saved", type: "success" });

        unmount();
        expect(readPort(hostServiceCells.queryClient.port)).toBeNull();
        expect(readPort(hostServiceCells.elementStore.port)).toBeNull();
        expect(readPort(hostServiceCells.realtimeClient.port)).toBeNull();
    });
});
