// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { destinationPrefix, useObjectGroupActions } from "@opencop/ingest";
import { OCMPClient } from "@opencop/websocket";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "~/test";
import { DataSourceObjectGroupsSection } from "./DataSourceObjectGroupsSection";

type Actions = ReturnType<typeof useObjectGroupActions>;
type Snapshot = Parameters<Actions["replace"]>[1];

const SOURCE_ID = "source-1";
const OVERRIDE = "‮";
const WAITING = "No object groups have been received for this data source.";

function group(name: string, overrides: Partial<Snapshot["groups"][number]> = {}) {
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

function snapshot(...groups: Snapshot["groups"][number][]): Snapshot {
    return { revision: 1, groups };
}

let actions: Actions;

/** Holds the write handle a source would hold, so a test can deliver a snapshot. */
function Writer() {
    const handle = useObjectGroupActions();
    useEffect(() => {
        actions = handle;
    }, [handle]);
    return null;
}

function renderSection(showSection = true) {
    const view = render(
        <>
            <Writer />
            {showSection && <DataSourceObjectGroupsSection sourceId={SOURCE_ID} />}
        </>,
    );
    return {
        ...view,
        mountSection: () =>
            view.rerender(
                <>
                    <Writer />
                    <DataSourceObjectGroupsSection sourceId={SOURCE_ID} />
                </>,
            ),
    };
}

function deliver(state: Snapshot) {
    act(() => actions.replace(SOURCE_ID, state));
}

type Operation = Extract<
    Parameters<Actions["apply"]>[1],
    { kind: "changes" }
>["operations"][number];

/** Delivers a changes frame the way the source that owns the topic would. */
function change(revision: number, ...operations: Operation[]) {
    act(() => {
        actions.apply(SOURCE_ID, { kind: "changes", revision, operations });
    });
}

/** A group's own fields, as a `group` operation carries them. */
const info = (name: string, overrides: Partial<Snapshot["groups"][number]> = {}) => {
    const { id, key, name: shown, locked, retired } = group(name, overrides);
    return { id, key, name: shown, locked, retired };
};

afterEach(() => {
    vi.restoreAllMocks();
});

describe("DataSourceObjectGroupsSection", () => {
    it("lists each held group by name with its object count", () => {
        renderSection();

        deliver(
            snapshot(
                group("Alpha", { members: new Set(["obj-1", "obj-2"]) }),
                group("Bravo", { members: new Set(["obj-3"]) }),
                group("Charlie"),
            ),
        );

        const rows = screen.getAllByRole("listitem");
        expect(rows).toHaveLength(3);
        expect(within(rows[0]).getByText("Alpha")).toBeVisible();
        expect(within(rows[0]).getByText("2 objects")).toBeVisible();
        expect(within(rows[1]).getByText("1 object")).toBeVisible();
        expect(within(rows[2]).getByText("0 objects")).toBeVisible();
    });

    it("shows a snapshot that arrived before the section mounted, at once", () => {
        const { mountSection } = renderSection(false);
        deliver(snapshot(group("Alpha", { members: new Set(["obj-1"]) })));

        mountSection();

        expect(screen.getByRole("listitem")).toHaveTextContent("Alpha");
        expect(screen.queryByText(WAITING)).toBeNull();
    });

    it("leaves the source's subscription alone when it unmounts", () => {
        const subscribe = vi.spyOn(OCMPClient.prototype, "subscribe");
        const unsubscribe = vi.spyOn(OCMPClient.prototype, "unsubscribe");
        const { mountSection, rerender } = renderSection(false);
        deliver(snapshot(group("Alpha")));
        mountSection();

        rerender(<Writer />);

        expect(screen.queryByRole("listitem")).toBeNull();
        expect(subscribe.mock.calls.map(([destination]) => destination)).not.toContain(
            destinationPrefix + SOURCE_ID,
        );
        expect(unsubscribe).not.toHaveBeenCalled();
    });

    it("isolates a name from the text around it", () => {
        renderSection();

        deliver(snapshot(group(`${OVERRIDE}evil`, { members: new Set(["obj-1"]) })));

        const row = screen.getByRole("listitem");
        const name = screen.getByText(`${OVERRIDE}evil`);
        expect(name.closest("bdi")).not.toBeNull();
        expect(name.tagName).toBe("BDI");
        expect(row.querySelector("bdi")).toBe(name);
        // The count is not inside the isolated name, so the override cannot reach it.
        expect(within(row).getByText("1 object").closest("bdi")).toBeNull();
    });

    it("labels a retired group and shows no count for it", () => {
        renderSection();

        deliver(snapshot(group("Gone", { retired: true })));

        const row = screen.getByRole("listitem");
        expect(within(row).getByText("Gone")).toBeVisible();
        expect(within(row).getByText("Retired")).toBeVisible();
        expect(within(row).queryByText(/object/)).toBeNull();
    });

    it("marks a locked group with text that names it", () => {
        renderSection();

        deliver(snapshot(group("Held", { locked: true }), group("Free")));

        const [held, free] = screen.getAllByRole("listitem");
        expect(within(held).getByText("Locked")).toBeVisible();
        expect(within(free).queryByText("Locked")).toBeNull();
    });

    it("says none have been received before a snapshot has arrived, with no spinner or error", () => {
        renderSection();

        expect(screen.getByText(WAITING)).toBeVisible();
        expect(screen.queryByRole("progressbar")).toBeNull();
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("says the source has none when its snapshot holds no groups", () => {
        renderSection();

        deliver(snapshot());

        expect(screen.getByText("This data source has no object groups.")).toBeVisible();
        expect(screen.queryByText(WAITING)).toBeNull();
    });

    it("announces the groups arriving through a status region that was already mounted", () => {
        renderSection();
        const status = screen.getByRole("status");
        expect(status).toBeEmptyDOMElement();

        deliver(snapshot(group("Alpha"), group("Bravo")));

        expect(screen.getByRole("status")).toBe(status);
        expect(status).toHaveTextContent("2 object groups");
    });

    describe("following changes", () => {
        it("renames a group in place and moves it to its sorted place", () => {
            renderSection();
            deliver(snapshot(group("Alpha"), group("Bravo"), group("Charlie")));
            const [alpha] = screen.getAllByRole("listitem");

            change(2, { kind: "group", group: info("Alpha", { key: "Alpha", name: "Zulu" }) });

            const rows = screen.getAllByRole("listitem");
            expect(rows.map((row) => row.textContent)).toEqual([
                expect.stringContaining("Bravo"),
                expect.stringContaining("Charlie"),
                expect.stringContaining("Zulu"),
            ]);
            expect(rows[2]).toBe(alpha);
        });

        it("removes the row of a deleted group", () => {
            renderSection();
            deliver(snapshot(group("Alpha"), group("Bravo")));

            change(2, { kind: "group-removed", key: "Alpha" });

            expect(screen.getAllByRole("listitem")).toHaveLength(1);
            expect(screen.queryByText("Alpha")).toBeNull();
        });

        it("shows a group recreated under the same key as a new row", () => {
            renderSection();
            deliver(snapshot(group("Alpha", { members: new Set(["obj-1"]) })));
            const [before] = screen.getAllByRole("listitem");

            change(
                2,
                { kind: "emptied", key: "Alpha" },
                { kind: "group", group: info("Alpha", { id: "id-new" }) },
                { kind: "members", key: "Alpha", objectIds: ["obj-8", "obj-9"] },
            );

            const [after] = screen.getAllByRole("listitem");
            expect(after).not.toBe(before);
            expect(within(after).getByText("2 objects")).toBeVisible();
        });

        it("changes a group's count as objects join and leave", () => {
            renderSection();
            deliver(snapshot(group("Alpha", { members: new Set(["obj-1"]) })));

            change(2, { kind: "joined", key: "Alpha", objectId: "obj-2" });
            expect(screen.getByText("2 objects")).toBeVisible();

            change(3, { kind: "left", key: "Alpha", objectId: "obj-1" });
            expect(screen.getByText("1 object")).toBeVisible();
        });

        it("labels a group that is retired and shows no count for it", () => {
            renderSection();
            deliver(snapshot(group("Alpha", { members: new Set(["obj-1"]) })));

            change(
                2,
                { kind: "emptied", key: "Alpha" },
                { kind: "group", group: info("Alpha", { retired: true }) },
            );

            const row = screen.getByRole("listitem");
            expect(within(row).getByText("Retired")).toBeVisible();
            expect(within(row).queryByText(/object/)).toBeNull();
        });

        it("follows a created group in the status region, which stays mounted throughout", () => {
            renderSection();
            const status = screen.getByRole("status");
            deliver(snapshot(group("Alpha")));
            expect(status).toHaveTextContent("1 object group");

            change(2, { kind: "group", group: info("Bravo") });

            expect(screen.getByRole("status")).toBe(status);
            expect(status).toHaveTextContent("2 object groups");

            change(3, { kind: "group-removed", key: "Bravo" });

            expect(screen.getByRole("status")).toBe(status);
            expect(status).toHaveTextContent("1 object group");
        });

        it("isolates a name that arrives through a group operation", () => {
            renderSection();
            deliver(snapshot(group("Alpha")));

            change(2, { kind: "group", group: info("Alpha", { name: `${OVERRIDE}evil` }) });

            const name = screen.getByText(`${OVERRIDE}evil`);
            expect(name.tagName).toBe("BDI");
            expect(name.closest("li")?.querySelector("bdi")).toBe(name);
        });

        it("leaves the list as it was for a frame that cannot be applied", () => {
            renderSection();
            deliver(snapshot(group("Alpha")));

            change(5, { kind: "group-removed", key: "Alpha" });

            expect(screen.getByRole("listitem")).toHaveTextContent("Alpha");
        });

        it("leaves the list and the status region as they were while a snapshot is awaited, then shows the snapshot's rows", () => {
            renderSection();
            deliver(snapshot(group("Alpha"), group("Bravo")));
            const status = screen.getByRole("status");
            const [alpha] = screen.getAllByRole("listitem");

            act(() => actions.awaitSnapshot(SOURCE_ID));
            change(2, { kind: "group", group: info("Alpha", { key: "Alpha", name: "Zulu" }) });

            expect(screen.getAllByRole("listitem")[0]).toBe(alpha);
            expect(alpha).toHaveTextContent("Alpha");
            expect(screen.getAllByRole("listitem")).toHaveLength(2);
            expect(status).toHaveTextContent("2 object groups");

            deliver(snapshot(group("Charlie")));

            expect(screen.getByRole("listitem")).toHaveTextContent("Charlie");
            expect(status).toHaveTextContent("1 object group");
        });

        it("shows the accumulated groups at once to a section that mounts after the changes", () => {
            const { mountSection } = renderSection(false);
            deliver(snapshot(group("Alpha"), group("Bravo")));
            change(2, { kind: "group-removed", key: "Alpha" });
            change(3, { kind: "joined", key: "Bravo", objectId: "obj-1" });

            mountSection();

            const row = screen.getByRole("listitem");
            expect(row).toHaveTextContent("Bravo");
            expect(within(row).getByText("1 object")).toBeVisible();
            expect(screen.queryByText(WAITING)).toBeNull();
        });
    });

    describe("states", () => {
        const REFRESHING = "Refreshing object groups from the server. The list may be out of date.";
        const FAILED =
            "Object group updates for this data source have stopped, so the list may be out of date.";
        const DENIED = "The server denied access to this data source.";
        const NONE = "This data source has no object groups.";

        // The status region repeats each notice, so the visible copy is the match outside it,
        // whether it is a caption or sits in an alert.
        const visible = (text: string) =>
            screen
                .queryAllByText(text)
                .find((match) => !screen.getByRole("status").contains(match)) ?? null;
        // Chakra's alert has no role of its own, so the section marks the alert with the
        // status whose notice it holds.
        const alertAround = (notice: HTMLElement | null) =>
            notice?.closest("[data-notice]") ?? null;
        const advance = (ms: number) =>
            act(() => {
                vi.advanceTimersByTime(ms);
            });

        beforeEach(() => {
            vi.useFakeTimers();
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        it("shows a refreshing list's rows at once and its notice only after a short delay", () => {
            renderSection();
            deliver(snapshot(group("Alpha"), group("Bravo")));
            const [alpha] = screen.getAllByRole("listitem");

            act(() => actions.awaitSnapshot(SOURCE_ID));
            advance(400);

            expect(visible(REFRESHING)).toBeNull();
            expect(screen.getByRole("status")).toHaveTextContent("2 object groups");

            advance(200);

            expect(visible(REFRESHING)).toBeVisible();
            expect(screen.getByRole("status")).toHaveTextContent(REFRESHING);
            expect(screen.getAllByRole("listitem")[0]).toBe(alpha);
            expect(screen.getAllByRole("listitem")).toHaveLength(2);
        });

        it("changes nothing on screen for a refresh that ends inside the delay", () => {
            const { container } = renderSection();
            deliver(snapshot(group("Alpha", { members: new Set(["obj-1"]) })));
            const observer = new MutationObserver(() => undefined);
            observer.observe(container, {
                subtree: true,
                childList: true,
                characterData: true,
                attributes: true,
            });

            act(() => actions.awaitSnapshot(SOURCE_ID));
            advance(300);
            deliver(snapshot(group("Alpha", { members: new Set(["obj-1"]) })));
            advance(1000);

            expect(observer.takeRecords()).toEqual([]);
            observer.disconnect();
        });

        it("keeps the notice for a minimum time once shown, then removes it when the snapshot arrives", () => {
            renderSection();
            deliver(snapshot(group("Alpha")));
            act(() => actions.awaitSnapshot(SOURCE_ID));
            advance(600);
            expect(visible(REFRESHING)).toBeVisible();

            deliver(snapshot(group("Charlie")));

            expect(visible(REFRESHING)).toBeVisible();

            advance(300);

            expect(visible(REFRESHING)).toBeNull();
            expect(screen.getByRole("listitem")).toHaveTextContent("Charlie");
            expect(screen.getByRole("status")).toHaveTextContent("1 object group");
        });

        it("honours the delay for a section that mounts while the list is already being refreshed", () => {
            const { mountSection } = renderSection(false);
            deliver(snapshot(group("Alpha")));
            act(() => actions.awaitSnapshot(SOURCE_ID));

            mountSection();

            expect(visible(REFRESHING)).toBeNull();
            advance(600);
            expect(visible(REFRESHING)).toBeVisible();
        });

        it("keeps saying a refreshing list has none when its snapshot was empty", () => {
            renderSection();
            deliver(snapshot());

            act(() => actions.awaitSnapshot(SOURCE_ID));
            advance(600);

            expect(visible(REFRESHING)).toBeVisible();
            expect(screen.getByText(NONE)).toBeVisible();
        });

        it("keeps a failed list's rows under a notice that updates have stopped, announced by the status region already mounted", () => {
            renderSection();
            deliver(snapshot(group("Alpha")));
            const status = screen.getByRole("status");
            expect(status).toHaveTextContent("1 object group");

            act(() => actions.markFailed(SOURCE_ID));

            expect(visible(FAILED)).toBeVisible();
            expect(screen.getByRole("status")).toBe(status);
            expect(status).toHaveTextContent(FAILED);
            expect(screen.getByRole("listitem")).toHaveTextContent("Alpha");
        });

        it("shows the notice alone when the source failed before any snapshot, and does not say it has none", () => {
            renderSection();

            act(() => actions.markFailed(SOURCE_ID));

            expect(visible(FAILED)).toBeVisible();
            expect(screen.queryByRole("listitem")).toBeNull();
            expect(screen.queryByText(NONE)).toBeNull();
            expect(screen.queryByText(WAITING)).toBeNull();
        });

        it("takes the rows away and shows only the notice when the server denies the source", () => {
            renderSection();
            deliver(snapshot(group("Alpha"), group("Bravo")));
            const status = screen.getByRole("status");

            act(() => actions.markDenied(SOURCE_ID));

            expect(visible(DENIED)).toBeVisible();
            expect(screen.getByRole("status")).toBe(status);
            expect(status).toHaveTextContent(DENIED);
            expect(screen.queryByRole("listitem")).toBeNull();
            expect(screen.queryByText(NONE)).toBeNull();
        });

        it("stays denied when the SUBSCRIBE a reconnect restores goes out, and lists the groups again once a snapshot arrives", () => {
            renderSection();
            act(() => actions.markDenied(SOURCE_ID));

            act(() => actions.awaitSnapshot(SOURCE_ID));
            advance(1000);

            expect(visible(DENIED)).toBeVisible();
            expect(screen.queryByText(WAITING)).toBeNull();

            deliver(snapshot(group("Alpha")));

            expect(visible(DENIED)).toBeNull();
            expect(screen.getByRole("listitem")).toHaveTextContent("Alpha");
        });

        it("shows a refreshing notice as a plain caption, not an alert", () => {
            renderSection();
            deliver(snapshot(group("Alpha")));

            act(() => actions.awaitSnapshot(SOURCE_ID));
            advance(600);

            expect(visible(REFRESHING)).toBeVisible();
            expect(alertAround(visible(REFRESHING))).toBeNull();
            expect(screen.queryByRole("alert")).toBeNull();
        });

        it("shows a failed notice in an alert, with the held rows under it", () => {
            renderSection();
            deliver(snapshot(group("Alpha")));

            act(() => actions.markFailed(SOURCE_ID));

            expect(alertAround(visible(FAILED))).toHaveAttribute("data-notice", "failed");
            expect(screen.getByRole("listitem")).toHaveTextContent("Alpha");
        });

        it("shows a denied notice in an alert, so it is not read past as a caption", () => {
            renderSection();
            deliver(snapshot(group("Alpha")));

            act(() => actions.markDenied(SOURCE_ID));

            expect(alertAround(visible(DENIED))).toHaveAttribute("data-notice", "denied");
            expect(screen.queryByRole("listitem")).toBeNull();
        });

        it("styles the denied alert differently from the failed one, because they are different severities", () => {
            renderSection();
            deliver(snapshot(group("Alpha")));

            act(() => actions.markFailed(SOURCE_ID));
            const failedStyle = alertAround(visible(FAILED))?.className;
            act(() => actions.markDenied(SOURCE_ID));
            const deniedStyle = alertAround(visible(DENIED))?.className;

            // Chakra derives an alert's colours from its `status`, so a different severity is a
            // different class string; the names themselves are not relied on.
            expect(failedStyle).toBeTruthy();
            expect(deniedStyle).toBeTruthy();
            expect(deniedStyle).not.toBe(failedStyle);
        });

        it("leaves no timer behind when the section unmounts during the refreshing delay", () => {
            const { rerender } = renderSection();
            deliver(snapshot(group("Alpha")));
            const idle = vi.getTimerCount();

            act(() => actions.awaitSnapshot(SOURCE_ID));
            expect(vi.getTimerCount()).toBeGreaterThan(idle);
            // Only the section goes: unmounting the app's providers as well would let the
            // app-metadata query start a cache-collection timer that is not the section's.
            rerender(<Writer />);

            expect(vi.getTimerCount()).toBe(idle);
        });

        it("gives a failed or denied alert no role, so the status region is the only live region holding the notice", () => {
            renderSection();
            deliver(snapshot(group("Alpha")));

            act(() => actions.markFailed(SOURCE_ID));
            expect(screen.queryByRole("alert")).toBeNull();

            act(() => actions.markDenied(SOURCE_ID));
            expect(screen.queryByRole("alert")).toBeNull();
            expect(screen.getByRole("status")).toHaveTextContent(DENIED);
        });

        it("replaces the failed notice with the refreshing one at once when a SUBSCRIBE goes out", () => {
            renderSection();
            deliver(snapshot(group("Alpha")));
            act(() => actions.markFailed(SOURCE_ID));
            expect(visible(FAILED)).toBeVisible();

            act(() => actions.awaitSnapshot(SOURCE_ID));

            expect(visible(FAILED)).toBeNull();
            expect(visible(REFRESHING)).toBeVisible();
            expect(screen.getByRole("status")).toHaveTextContent(REFRESHING);
            expect(screen.getByRole("listitem")).toHaveTextContent("Alpha");
        });

        it("keeps the refreshing notice for the minimum time when the snapshot follows a failure quickly", () => {
            renderSection();
            deliver(snapshot(group("Alpha")));
            act(() => actions.markFailed(SOURCE_ID));
            act(() => actions.awaitSnapshot(SOURCE_ID));
            advance(50);

            deliver(snapshot(group("Charlie")));
            advance(100);

            expect(visible(REFRESHING)).toBeVisible();

            advance(200);

            expect(visible(REFRESHING)).toBeNull();
            expect(screen.getByRole("listitem")).toHaveTextContent("Charlie");
            expect(screen.getByRole("status")).toHaveTextContent("1 object group");
        });

        it("delays the next refresh again once a snapshot has answered the failure", () => {
            renderSection();
            deliver(snapshot(group("Alpha")));
            act(() => actions.markFailed(SOURCE_ID));
            act(() => actions.awaitSnapshot(SOURCE_ID));
            deliver(snapshot(group("Alpha")));
            advance(1000);
            expect(visible(REFRESHING)).toBeNull();

            act(() => actions.awaitSnapshot(SOURCE_ID));

            expect(visible(REFRESHING)).toBeNull();
            advance(400);
            expect(visible(REFRESHING)).toBeNull();
            advance(200);
            expect(visible(REFRESHING)).toBeVisible();
        });

        it("goes from the failed notice to the waiting line, with no refreshing notice, when the source failed before any snapshot", () => {
            renderSection();
            act(() => actions.markFailed(SOURCE_ID));
            expect(visible(FAILED)).toBeVisible();

            act(() => actions.awaitSnapshot(SOURCE_ID));
            advance(1000);

            expect(visible(FAILED)).toBeNull();
            expect(visible(REFRESHING)).toBeNull();
            expect(screen.getByText(WAITING)).toBeVisible();
        });
    });
});
