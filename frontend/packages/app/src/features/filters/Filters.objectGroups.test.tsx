// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { MyDataSource } from "@opencop/api";
import { useObjectGroupActions } from "@opencop/ingest";
import { useEffect } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { act, render, screen, userEvent, within } from "~/test";
import { dataSourceQueries } from "~/features/data-sources/data-sources.queries";
import { layerGroupQueries } from "~/features/layer-groups/layer-groups.queries";
import { layerQueries } from "~/features/layers/layers.queries";
import { usePanelSectionsStore } from "~/features/mapbar/panel-sections.store";
import { Filters } from "./Filters";
import { useFilterPanelStore } from "./filter-panel.store";

// The panel-wide "Hide/Show all object groups" items act on the groups the listed data sources
// hold. These tests use the real ingest providers and a real ObjectGroupStore.

type Actions = ReturnType<typeof useObjectGroupActions>;
type Group = Parameters<Actions["replace"]>[1]["groups"][number];

const source = (serverId: string, serverName: string): MyDataSource => ({
    serverId,
    serverName,
    serverState: "CONNECTED",
    role: "OWNER",
    directRole: "OWNER",
    via: "DIRECT",
    access: "RW",
    transportType: "TCP",
    defaultVisible: true,
});

const group = (key: string, overrides: Partial<Group> = {}): Group => ({
    id: `id-${key}`,
    key,
    name: key,
    locked: false,
    retired: false,
    members: new Set(["a"]),
    ...overrides,
});

let actions: Actions;

function Writer() {
    const handle = useObjectGroupActions();
    useEffect(() => {
        actions = handle;
    }, [handle]);
    return null;
}

function renderFilters() {
    return render(
        <>
            <Writer />
            <Filters />
        </>,
        {
            queryData: {
                [JSON.stringify(layerQueries.myList().queryKey)]: [],
                [JSON.stringify(layerGroupQueries.myList().queryKey)]: [],
                [JSON.stringify(dataSourceQueries.myList().queryKey)]: [
                    source("s1", "Source One"),
                    source("s2", "Source Two"),
                ],
            },
        },
    );
}

function deliver() {
    act(() => {
        actions.replace("s1", { revision: 1, groups: [group("alpha"), group("bravo")] });
        actions.replace("s2", {
            revision: 1,
            groups: [group("alpha"), group("old", { retired: true })],
        });
    });
}

async function openMenu(section: "Layers" | "Data Sources") {
    const user = userEvent.setup();
    const toggle = screen.getByRole("button", {
        name: new RegExp(`toggle ${section} section`, "i"),
    });
    const header = toggle.closest<HTMLElement>("[data-section-header]")!;
    await user.click(within(header).getByRole("button", { name: "Visibility options" }));
    return user;
}

beforeEach(() => {
    useFilterPanelStore.setState(useFilterPanelStore.getInitialState(), true);
    usePanelSectionsStore.setState({ open: {} });
});

describe("Filters — hide and show all object groups", () => {
    it("hides every group the listed sources hold, except retired ones, and leaves other choices", async () => {
        useFilterPanelStore.setState({ hiddenObjectGroups: [["elsewhere", "id-kept"]] });
        renderFilters();
        deliver();

        const user = await openMenu("Data Sources");
        await user.click(await screen.findByRole("menuitem", { name: "Hide all object groups" }));

        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([
            ["elsewhere", "id-kept"],
            ["s1", "id-alpha"],
            ["s1", "id-bravo"],
            ["s2", "id-alpha"],
        ]);
    });

    it("shows those groups again and leaves the choices it did not make", async () => {
        useFilterPanelStore.setState({
            hiddenObjectGroups: [
                ["elsewhere", "id-kept"],
                ["s1", "id-alpha"],
                ["s2", "id-alpha"],
            ],
        });
        renderFilters();
        deliver();

        const user = await openMenu("Data Sources");
        await user.click(await screen.findByRole("menuitem", { name: "Show all object groups" }));

        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([
            ["elsewhere", "id-kept"],
        ]);
    });

    it("shows a retired group hidden earlier, and does not hide it again", async () => {
        useFilterPanelStore.setState({ hiddenObjectGroups: [["s2", "id-old"]] });
        renderFilters();
        deliver();

        let user = await openMenu("Data Sources");
        await user.click(await screen.findByRole("menuitem", { name: "Show all object groups" }));
        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([]);

        user = await openMenu("Data Sources");
        expect(
            await screen.findByRole("menuitem", { name: "Show all object groups" }),
        ).toHaveAttribute("aria-disabled", "true");
        await user.click(screen.getByRole("menuitem", { name: "Hide all object groups" }));
        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([
            ["s1", "id-alpha"],
            ["s1", "id-bravo"],
            ["s2", "id-alpha"],
        ]);
    });

    it("disables Show all when nothing is hidden and Hide all when everything is", async () => {
        renderFilters();
        deliver();

        const user = await openMenu("Data Sources");
        expect(
            await screen.findByRole("menuitem", { name: "Show all object groups" }),
        ).toHaveAttribute("aria-disabled", "true");
        expect(
            screen.getByRole("menuitem", { name: "Hide all object groups" }),
        ).not.toHaveAttribute("aria-disabled", "true");

        await user.click(screen.getByRole("menuitem", { name: "Hide all object groups" }));
        await openMenu("Data Sources");

        expect(
            await screen.findByRole("menuitem", { name: "Hide all object groups" }),
        ).toHaveAttribute("aria-disabled", "true");
        expect(
            screen.getByRole("menuitem", { name: "Show all object groups" }),
        ).not.toHaveAttribute("aria-disabled", "true");
    });

    it("has no such items in the Layers menu", async () => {
        renderFilters();
        deliver();
        await openMenu("Layers");

        expect(await screen.findByRole("menuitem", { name: "Hide all text" })).toBeVisible();
        expect(screen.queryByRole("menuitem", { name: /object groups/i })).not.toBeInTheDocument();
    });
});
