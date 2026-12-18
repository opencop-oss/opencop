// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { act } from "react";
import { DateTime } from "luxon";
import { beforeEach, describe, expect, it } from "vitest";
import type { SystemLicense } from "@opencop/api";
import type { PluginRecord } from "@opencop/contributions/host";
import {
    API_BASE,
    HttpResponse,
    createTestPreferences,
    http,
    render,
    screen,
    server,
    userEvent,
} from "~/test";
import type { PluginIndexState } from "~/features/plugin-manager/plugin-loader";
import {
    pluginIndexStateRegistry,
    pluginRecordRegistry,
    refusedPluginRegistry,
} from "~/features/plugin-manager/plugin-records";
import { AdminHubCards } from "./AdminHubView";

/**
 * The admin hub tells the operator when `/admin/plugins` needs them, and stays quiet
 * otherwise. Driven through the plugin registries the loader and the manager write.
 */

const LOADED: PluginIndexState = { status: "loaded", pluginCount: 1, warnings: [] };

const FAILED_RECORD: PluginRecord = {
    manifest: { id: "acme.broken", name: "Broken", version: "1.0.0" },
    status: "failed",
    error: "plugin threw during install",
    problems: [],
    tripped: [],
};

const DEGRADED_RECORD: PluginRecord = {
    manifest: { id: "acme.flaky", name: "Flaky", version: "1.0.0" },
    status: "active-degraded",
    problems: [],
    tripped: [{ contribution: "tool/acme.flaky:draw", phase: "hints" }],
};

beforeEach(() => {
    pluginIndexStateRegistry.replace([LOADED]);
    pluginRecordRegistry.replace([]);
    refusedPluginRegistry.replace([]);
});

describe("AdminHubCards — plugins needing attention", () => {
    it("shows no alert when every plugin loaded and the index has no warnings", () => {
        render(<AdminHubCards />);
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it.each<[string, () => void]>([
        [
            "the plugin index failed",
            () =>
                pluginIndexStateRegistry.replace([
                    { status: "failed", reason: "schema", detail: "bad" },
                ]),
        ],
        [
            "a plugin was refused",
            () => refusedPluginRegistry.replace([{ id: "acme.old", reason: "built for 0.6" }]),
        ],
        ["a plugin failed to load", () => pluginRecordRegistry.replace([FAILED_RECORD])],
        ["a plugin is degraded", () => pluginRecordRegistry.replace([DEGRADED_RECORD])],
        [
            "the index has a warning",
            () =>
                pluginIndexStateRegistry.replace([
                    { ...LOADED, warnings: ["plugin order names acme.gone; ignored"] },
                ]),
        ],
    ])("shows a one-line alert linking to Plugins when %s", (_label, arrange) => {
        arrange();
        render(<AdminHubCards />);

        const alert = screen.getByRole("alert");
        expect(alert).toHaveTextContent("A plugin did not load");
        expect(screen.getByRole("link", { name: "Review plugins" })).toHaveAttribute(
            "href",
            "/admin/plugins",
        );
    });

    it("hides the alert once nothing needs attention", () => {
        refusedPluginRegistry.replace([{ id: "acme.old", reason: "built for 0.6" }]);
        render(<AdminHubCards />);
        expect(screen.getByRole("alert")).toBeInTheDocument();

        act(() => refusedPluginRegistry.replace([]));

        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
});

function serveLicense(systemLicense: SystemLicense | undefined): void {
    server.use(
        http.get(`${API_BASE}/app-metadata`, () =>
            HttpResponse.json({ features: [], systemLicense }),
        ),
    );
}

function daysFromNow(days: number): string {
    return DateTime.utc().plus({ days }).toISO();
}

/** Waits for the footer's server build text, which shows only once app-metadata has answered. */
async function waitForMetadata(): Promise<void> {
    await screen.findByText(/\bserver\b/);
}

describe("AdminHubCards — license", () => {
    it("shows no License card and no status line when the build has no licensing", async () => {
        serveLicense(undefined);
        render(<AdminHubCards />);

        await waitForMetadata();
        expect(screen.getByRole("button", { name: "Users" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "License" })).not.toBeInTheDocument();
        expect(screen.queryByText(/^License /)).not.toBeInTheDocument();
    });

    it("shows no License card when licensing is unrestricted", async () => {
        serveLicense({ state: "UNRESTRICTED" });
        render(<AdminHubCards />);

        await waitForMetadata();
        expect(screen.getByRole("button", { name: "Users" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "License" })).not.toBeInTheDocument();
        expect(screen.queryByText(/^License /)).not.toBeInTheDocument();
    });

    it.each<[string, SystemLicense, RegExp]>([
        [
            "valid",
            { state: "VALID", expiresAt: daysFromNow(200), licenseId: "site-alpha" },
            /^License valid until .+ · site-alpha$/,
        ],
        [
            "expiring",
            { state: "VALID", expiresAt: daysFromNow(12.5) },
            /^License expires .+ \(in 13 days\)$/,
        ],
        [
            "expired",
            { state: "RESTRICTED", reason: "EXPIRED", expiresAt: daysFromNow(-3) },
            /^License expired .+$/,
        ],
        [
            "expiring, with the browser's clock past the expiry",
            { state: "VALID", expiresAt: daysFromNow(-2) },
            /^License expires [^()]+$/,
        ],
        ["not valid", { state: "RESTRICTED", reason: "MISSING" }, /^License not valid/],
    ])(
        "shows the plain License card and the %s status line in the footer",
        async (_label, license, statusLine) => {
            serveLicense(license);
            render(<AdminHubCards />);

            const card = await screen.findByRole("button", { name: "License" });
            // The card never carries the state; the footer line does.
            expect(card).toHaveTextContent(/^License$/);
            expect(screen.getByText(statusLine)).toBeInTheDocument();
        },
    );

    it("dates the status line in the admin's time zone", async () => {
        // 02:00 UTC on Nov 30 is still Nov 29 in New York.
        serveLicense({ state: "VALID", expiresAt: "2027-11-30T02:00:00Z" });
        server.use(
            http.get(`${API_BASE}/me/preferences`, () =>
                HttpResponse.json(createTestPreferences({ timezone: "America/New_York" })),
            ),
        );
        render(<AdminHubCards />);

        expect(await screen.findByText("License valid until Nov 29, 2027")).toBeInTheDocument();
    });

    it("opens the license page from the card", async () => {
        serveLicense({ state: "VALID", expiresAt: daysFromNow(200) });
        const pathnames: string[] = [];
        render(<AdminHubCards />, {
            initialRoute: "/admin",
            onLocationChange: ({ pathname }) => pathnames.push(pathname),
        });

        await userEvent.click(await screen.findByRole("button", { name: "License" }));

        expect(pathnames.at(-1)).toBe("/admin/license");
    });
});
