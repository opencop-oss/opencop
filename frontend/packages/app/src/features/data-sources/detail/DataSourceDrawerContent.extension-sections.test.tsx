// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { DataSourceInfo } from "@opencop/api";
import { SideDrawer } from "@opencop/ui";
import { API_BASE, HttpResponse, http, render, screen, server, userEvent, within } from "~/test";
import { withPlugins } from "~/test/plugins";
import { beforeEach, describe, expect, it } from "vitest";
import { DataSourceDrawerContent } from "./DataSourceDrawerContent";
import sectionsPlugin, { FIXTURE_INTEGRATION_ID } from "~/test/fixtures/extension-sections.plugin";

const SOURCE: DataSourceInfo = {
    id: "acme-source",
    name: "Acme server",
    state: "CONNECTED",
    access: "R",
    transportType: "TCP",
    defaultVisible: true,
    integration: { integrationId: FIXTURE_INTEGRATION_ID, schemaVersion: 1 },
};

const FILES = {
    id: "files",
    label: "Files",
    description: "The server's files.",
    operations: [{ method: "GET", path: "/files", access: "READ" }],
};

const REPORTS = {
    id: "reports",
    label: "Reports",
    description: "The server's reports.",
    operations: [{ method: "GET", path: "/reports", access: "READ" }],
};

/** Every request for the extensions list, so a test can prove none was made. */
let extensionRequests = 0;

function offering(...extensions: object[]) {
    server.use(
        http.get(`${API_BASE}/connections/:id/extensions`, () => {
            extensionRequests += 1;
            return HttpResponse.json(extensions);
        }),
    );
}

function renderDrawer(dataSource: DataSourceInfo = SOURCE) {
    render(
        <SideDrawer open onClose={() => {}}>
            <DataSourceDrawerContent
                dataSource={dataSource}
                onOpenModal={() => {}}
                mapperNames={new Map()}
            />
        </SideDrawer>,
    );
}

const tabNames = () => screen.getAllByRole("tab").map((tab) => tab.textContent);

describe("DataSourceDrawerContent — contributed sections", () => {
    withPlugins([sectionsPlugin]);

    beforeEach(() => {
        extensionRequests = 0;
        server.use(
            http.get(`${API_BASE}/integrations`, () => HttpResponse.json([])),
            http.get(`${API_BASE}/integrations/:id/versions/:version/connection/settings`, () =>
                HttpResponse.json({ sections: [] }),
            ),
            http.get(`${API_BASE}/connections/:id/extensions/files/files`, () =>
                HttpResponse.json({ items: [{ name: "Alpha" }] }),
            ),
        );
    });

    it("lists a plugin's section after the host's sections, and opens it", async () => {
        offering(FILES);
        renderDrawer();

        const tab = await screen.findByRole("tab", { name: "Files" });
        // Reports is listed while the extensions load, then removed: not offered here.
        await expect.poll(tabNames).not.toContain("Reports");
        expect(tabNames().at(-1)).toBe("Files");
        await userEvent.click(tab);
        const table = await screen.findByRole("table", { name: "Files" });
        expect(await within(table).findByText("Alpha")).toBeVisible();
    });

    it("lists the plugin's sections in their placement order, and opens the second", async () => {
        server.use(
            http.get(`${API_BASE}/connections/:id/extensions/reports/reports`, () =>
                HttpResponse.json({ items: [] }),
            ),
        );
        offering(FILES, REPORTS);
        renderDrawer();

        const tab = await screen.findByRole("tab", { name: "Reports" });
        expect(tabNames().slice(-2)).toEqual(["Files", "Reports"]);
        await userEvent.click(tab);
        const table = await screen.findByRole("table", { name: "Reports" });
        expect(await within(table).findByText("No reports.")).toBeVisible();
    });

    it("lists the section while the extensions load, so it never appears late", async () => {
        server.use(http.get(`${API_BASE}/connections/:id/extensions`, () => new Promise(() => {})));
        renderDrawer();

        await userEvent.click(await screen.findByRole("tab", { name: "Files" }));
        expect(await screen.findByRole("status", { name: "Loading..." })).toBeVisible();
    });

    it("removes the section when the connection does not offer its extension", async () => {
        offering();
        renderDrawer();

        await screen.findByRole("tab", { name: "Files" });
        await expect.poll(tabNames).not.toContain("Files");
    });

    it("shows an error with Retry when the extensions fail to load", async () => {
        server.use(
            http.get(`${API_BASE}/connections/:id/extensions`, () =>
                HttpResponse.json({ message: "down" }, { status: 503 }),
            ),
        );
        renderDrawer();

        await userEvent.click(await screen.findByRole("tab", { name: "Files" }));
        expect(
            await screen.findByText("This section failed to load.", {}, { timeout: 8000 }),
        ).toBeVisible();
        offering(FILES);
        await userEvent.click(screen.getByRole("button", { name: "Retry" }));
        expect(await screen.findByRole("table", { name: "Files" })).toBeVisible();
    });

    it("shows and fetches nothing for another integration's source", async () => {
        offering(FILES);
        renderDrawer({ ...SOURCE, integration: { integrationId: "native", schemaVersion: 1 } });

        await screen.findByRole("tab", { name: "Overview" });
        expect(tabNames()).not.toContain("Files");
        expect(extensionRequests).toBe(0);
    });

    it("shows and fetches nothing for an archived source", async () => {
        offering(FILES);
        renderDrawer({ ...SOURCE, archivedAt: "2026-11-01T00:00:00Z" });

        await screen.findByRole("tab", { name: "Overview" });
        expect(tabNames()).not.toContain("Files");
        expect(extensionRequests).toBe(0);
    });

    it("shows and fetches nothing when the integration is unavailable", async () => {
        offering(FILES);
        renderDrawer({ ...SOURCE, stateReason: "INTEGRATION_UNAVAILABLE", state: "FAILED" });

        await screen.findByRole("tab", { name: "Overview" });
        expect(tabNames()).not.toContain("Files");
        expect(extensionRequests).toBe(0);
    });
});
