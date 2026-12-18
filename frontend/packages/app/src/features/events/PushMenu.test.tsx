// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { MyDataSource } from "@opencop/api";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, userEvent } from "~/test";
import { dataSourceQueries } from "~/features/data-sources/data-sources.queries";
import { useFilterPanelStore } from "~/features/filters/filter-panel.store";
import { PushMenu } from "./PushMenu";

vi.mock("./use-event-details.hook", () => ({
    useEventDetails: () => ({ details: { source: "s-kept", displayName: "Event" } }),
}));
vi.mock("~/features/notifications/use-toast.hook", () => ({
    useToast: () => ({ showToast: vi.fn() }),
}));
vi.mock("./use-event-push.hook", () => ({ useEventPush: () => vi.fn() }));

function writableSource(id: string, name: string): MyDataSource {
    return {
        serverId: id,
        serverName: name,
        serverState: "CONNECTED",
        role: "OWNER",
        directRole: "OWNER",
        via: "DIRECT",
        access: "RW",
        transportType: "TCP",
        defaultVisible: true,
    };
}

function renderMenu(
    sources: MyDataSource[] = [
        writableSource("s-kept", "Kept Source"),
        writableSource("s-removed", "Removed Source"),
    ],
) {
    return render(<PushMenu />, {
        queryData: { [JSON.stringify(dataSourceQueries.myList().queryKey)]: sources },
    });
}

afterEach(() => useFilterPanelStore.setState({ excludedIds: [] }));

describe("PushMenu — panel exclusion", () => {
    it("lists every writable data source when nothing is removed", async () => {
        renderMenu();
        await userEvent.click(screen.getByRole("button", { name: "Push to data source" }));

        expect(await screen.findByRole("menuitem", { name: "Removed Source" })).toBeInTheDocument();
    });

    it("does not offer a data source the user removed from the map panel", async () => {
        useFilterPanelStore.setState({ excludedIds: ["s-removed"] });
        renderMenu();
        await userEvent.click(screen.getByRole("button", { name: "Push to data source" }));

        expect(await screen.findByRole("menuitem", { name: "Kept Source" })).toBeInTheDocument();
        expect(screen.queryByRole("menuitem", { name: "Removed Source" })).not.toBeInTheDocument();
    });
});

describe("PushMenu — transport", () => {
    // The TCP source is offered alongside as proof that the menu rendered at all.
    it.each(["UDP", "RTSP", "KAFKA"] as const)(
        "does not offer a %s source that still holds RW access",
        async (transportType) => {
            renderMenu([
                writableSource("s-tcp", "Tcp Source"),
                { ...writableSource("s-other", "Other Source"), transportType },
            ]);
            await userEvent.click(screen.getByRole("button", { name: "Push to data source" }));

            expect(await screen.findByRole("menuitem", { name: "Tcp Source" })).toBeInTheDocument();
            expect(
                screen.queryByRole("menuitem", { name: "Other Source" }),
            ).not.toBeInTheDocument();
        },
    );

    it("renders no Push button when every writable source has a transport that can't carry a push", () => {
        renderMenu([{ ...writableSource("s-udp", "Udp Source"), transportType: "UDP" }]);

        expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });
});
