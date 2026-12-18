// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useObjectGroupActions } from "@opencop/ingest";
import { useEffect } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import {
    API_BASE,
    HttpResponse,
    act,
    http,
    render,
    screen,
    server,
    userEvent,
    within,
} from "~/test";
import { dataSourceQueries } from "~/features/data-sources/data-sources.queries";
import { useFilterPanelStore } from "./filter-panel.store";
import { SourceFilter } from "./SourceFilter";

// These tests use the real ingest providers and a real ObjectGroupStore, so the row follows what
// the store holds, as it does in the app.

type Actions = ReturnType<typeof useObjectGroupActions>;
type Snapshot = Parameters<Actions["replace"]>[1];
type Group = Snapshot["groups"][number];
type Operation = Extract<
    Parameters<Actions["apply"]>[1],
    { kind: "changes" }
>["operations"][number];

const SOURCE_ID = "test-source";
const OVERRIDE = "‮";

function group(name: string, overrides: Partial<Group> = {}): Group {
    return {
        id: `id-${name}`,
        key: name,
        name,
        locked: false,
        retired: false,
        members: new Set<string>(),
        ...overrides,
    };
}

const info = (name: string, overrides: Partial<Group> = {}) => {
    const { id, key, name: shown, locked, retired } = group(name, overrides);
    return { id, key, name: shown, locked, retired };
};

let actions: Actions;

/** Holds the write handle the source would hold, so a test can deliver frames. */
function Writer() {
    const handle = useObjectGroupActions();
    useEffect(() => {
        actions = handle;
    }, [handle]);
    return null;
}

function renderSource(kind: "dataSource" | "layer" = "dataSource") {
    return render(
        <>
            <Writer />
            <SourceFilter sourceId={SOURCE_ID} sourceName="Test Source" kind={kind} />
        </>,
        { queryData: { [JSON.stringify(dataSourceQueries.myList().queryKey)]: [] } },
    );
}

function deliver(...groups: Group[]) {
    act(() => actions.replace(SOURCE_ID, { revision: 1, groups }));
}

function change(revision: number, ...operations: Operation[]) {
    act(() => {
        actions.apply(SOURCE_ID, { kind: "changes", revision, operations });
    });
}

const toggle = () => screen.findByRole("button", { name: "Object groups of Test Source" });
/** The row's own actions button anchors the check: a row that never rendered would pass without it. */
const noChevron = async () => {
    await screen.findByRole("button", { name: /actions for test source/i });
    expect(
        screen.queryByRole("button", { name: /(data sources|object groups) of test source/i }),
    ).not.toBeInTheDocument();
};

describe("SourceFilter — object groups", () => {
    beforeEach(() => {
        useFilterPanelStore.setState(useFilterPanelStore.getInitialState(), true);
    });

    it("lists a data source's groups under a chevron, with name and object count", async () => {
        const user = userEvent.setup();
        renderSource();
        deliver(
            group("Alpha", { members: new Set(["a", "b"]) }),
            group("Bravo", { members: new Set(["c"]) }),
        );
        const chevron = await toggle();
        expect(screen.queryByRole("group", { name: "Alpha" })).not.toBeInTheDocument();

        await user.click(chevron);

        const alpha = screen.getByRole("group", { name: "Alpha" });
        expect(within(alpha).getByText("2 objects")).toBeVisible();
        const bravo = screen.getByRole("group", { name: "Bravo" });
        expect(within(bravo).getByText("1 object")).toBeVisible();
    });

    it("marks a locked group and shows Retired in place of a count", async () => {
        const user = userEvent.setup();
        renderSource();
        deliver(group("Bravo", { locked: true }), group("Gone", { retired: true }));
        await user.click(await toggle());

        const bravo = screen.getByRole("group", { name: "Bravo" });
        expect(within(bravo).getByRole("img", { name: "Locked" })).toBeVisible();
        const gone = screen.getByRole("group", { name: "Gone" });
        expect(within(gone).getByText("Retired")).toBeVisible();
        expect(within(gone).queryByText(/object/)).not.toBeInTheDocument();
        expect(within(gone).queryByRole("img", { name: "Locked" })).not.toBeInTheDocument();
    });

    it("hides a group with its eye, drops its count, and shows it again with the same eye", async () => {
        const user = userEvent.setup();
        renderSource();
        deliver(
            group("Alpha", { members: new Set(["a", "b"]) }),
            group("Bravo", { members: new Set(["c"]) }),
        );
        await user.click(await toggle());
        const alpha = screen.getByRole("group", { name: "Alpha" });

        await user.click(within(alpha).getByRole("button", { name: "Hide object group Alpha" }));

        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([
            [SOURCE_ID, "id-Alpha"],
        ]);
        expect(within(alpha).queryByText("2 objects")).not.toBeInTheDocument();
        const bravo = screen.getByRole("group", { name: "Bravo" });
        expect(within(bravo).getByText("1 object")).toBeVisible();
        expect(
            within(bravo).getByRole("button", { name: "Hide object group Bravo" }),
        ).toBeVisible();

        await user.click(within(alpha).getByRole("button", { name: "Show object group Alpha" }));

        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([]);
        expect(within(alpha).getByText("2 objects")).toBeVisible();
    });

    it("shows a group hidden in an earlier visit as hidden", async () => {
        useFilterPanelStore.setState({ hiddenObjectGroups: [[SOURCE_ID, "id-Alpha"]] });
        const user = userEvent.setup();
        renderSource();
        deliver(group("Alpha", { members: new Set(["a"]) }));
        await user.click(await toggle());

        const alpha = screen.getByRole("group", { name: "Alpha" });
        expect(
            within(alpha).getByRole("button", { name: "Show object group Alpha" }),
        ).toBeVisible();
        expect(within(alpha).queryByText("1 object")).not.toBeInTheDocument();
    });

    it("keeps a hidden group hidden while its members change, and leaves the source subscribed", async () => {
        useFilterPanelStore.setState({ hiddenObjectGroups: [[SOURCE_ID, "id-Alpha"]] });
        const user = userEvent.setup();
        renderSource();
        deliver(group("Alpha", { members: new Set(["a"]) }));
        await user.click(await toggle());

        change(2, { kind: "members", key: "Alpha", objectIds: ["a", "b"] });

        const alpha = screen.getByRole("group", { name: "Alpha" });
        expect(
            within(alpha).getByRole("button", { name: "Show object group Alpha" }),
        ).toBeVisible();
        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([
            [SOURCE_ID, "id-Alpha"],
        ]);
    });

    it("gives a retired group no working eye, unless it is already hidden", async () => {
        const user = userEvent.setup();
        renderSource();
        deliver(group("Gone", { retired: true }), group("Old", { retired: true }));
        useFilterPanelStore.setState({ hiddenObjectGroups: [[SOURCE_ID, "id-Old"]] });
        await user.click(await toggle());

        // Inert through aria-disabled rather than disabled, so the eye stays focusable.
        const gone = screen.getByRole("group", { name: "Gone" });
        const goneEye = within(gone).getByRole("button", { name: "Hide object group Gone" });
        expect(goneEye).toHaveAttribute("aria-disabled", "true");
        expect(goneEye).toBeEnabled();
        await user.click(goneEye);
        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([[SOURCE_ID, "id-Old"]]);

        const old = screen.getByRole("group", { name: "Old" });
        const oldEye = within(old).getByRole("button", { name: "Show object group Old" });
        expect(oldEye).not.toHaveAttribute("aria-disabled");
        await user.click(oldEye);
        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([]);
        // Shown again, the retired group's eye goes inert and keeps focus.
        const shownEye = within(old).getByRole("button", { name: "Hide object group Old" });
        expect(shownEye).toHaveAttribute("aria-disabled", "true");
        expect(shownEye).toHaveFocus();
        await user.click(shownEye);
        expect(useFilterPanelStore.getState().hiddenObjectGroups).toEqual([]);
    });

    it("keeps a hostile name inside its own bdi, apart from the count", async () => {
        const user = userEvent.setup();
        renderSource();
        deliver(group(`${OVERRIDE}evil`, { members: new Set(["a"]) }));
        await user.click(await toggle());

        const row = screen.getByRole("group", { name: `${OVERRIDE}evil` });
        expect(row.querySelector("bdi")).toHaveTextContent(`${OVERRIDE}evil`);
        expect(within(row).getByText("1 object")).toBeVisible();
    });

    it("follows live changes in place, without closing the list", async () => {
        const user = userEvent.setup();
        renderSource();
        deliver(group("Alpha"), group("Bravo", { members: new Set(["a"]) }));
        const chevron = await toggle();
        await user.click(chevron);

        change(
            2,
            { kind: "group", group: info("Alpha", { key: "Alpha", name: "Zulu" }) },
            { kind: "members", key: "Bravo", objectIds: ["a", "b", "c"] },
        );

        expect(chevron).toHaveAttribute("aria-expanded", "true");
        expect(screen.queryByRole("group", { name: "Alpha" })).not.toBeInTheDocument();
        expect(screen.getByRole("group", { name: "Zulu" })).toBeVisible();
        const bravo = screen.getByRole("group", { name: "Bravo" });
        expect(within(bravo).getByText("3 objects")).toBeVisible();
    });

    it("has no chevron for a source with no groups, and gains one when a group arrives", async () => {
        renderSource();
        await noChevron();

        deliver(group("Alpha"));

        expect(await toggle()).toBeVisible();
    });

    it("has no chevron for a source hidden on the map", async () => {
        useFilterPanelStore.setState({ hiddenSources: [SOURCE_ID] });
        renderSource();
        deliver(group("Alpha"));
        await noChevron();
    });

    it("has no chevron on a layer row", async () => {
        server.use(
            http.get(`${API_BASE}/layers/${SOURCE_ID}/sources`, () => HttpResponse.json([])),
        );
        renderSource("layer");
        deliver(group("Alpha"));
        await noChevron();
    });

    it("starts closed when a hidden source is shown again", async () => {
        const user = userEvent.setup();
        renderSource();
        deliver(group("Alpha"));
        await user.click(await toggle());
        expect(screen.getByRole("group", { name: "Alpha" })).toBeVisible();

        act(() => useFilterPanelStore.setState({ hiddenSources: [SOURCE_ID] }));
        await noChevron();
        act(() => useFilterPanelStore.setState({ hiddenSources: [] }));

        expect(await toggle()).toHaveAttribute("aria-expanded", "false");
        expect(screen.queryByRole("group", { name: "Alpha" })).not.toBeInTheDocument();
    });
});
