// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { noop } from "lodash";
import { DateTime } from "luxon";
import { afterEach, describe, expect, it } from "vitest";
import type { SystemLicense } from "@opencop/api";
import {
    API_BASE,
    HttpResponse,
    createTestPreferences,
    http,
    render,
    screen,
    server,
    waitFor,
    within,
} from "~/test";
import { i18n } from "~/i18n/config";
import { AdminLicenseView } from "./AdminLicenseView";

/**
 * The license page shows the server's license state read-only: status, expiry, time left and
 * license ID, or the reason the license is not valid.
 */

function serveLicense(systemLicense: SystemLicense | undefined): void {
    server.use(
        http.get(`${API_BASE}/app-metadata`, () =>
            HttpResponse.json({ features: [], systemLicense }),
        ),
    );
}

const LICENSING_OFF = "Licensing is not turned on in this build.";

function daysFromNow(days: number): string {
    return DateTime.utc().plus({ days }).toISO();
}

/** The label → value pairs of the details table, in order. */
async function detailRows(): Promise<[string, string][]> {
    await screen.findByRole("heading", { name: /system license/i });
    return screen.getAllByRole("row").map((row) => {
        const [label, value] = within(row).getAllByRole("cell");
        return [label.textContent ?? "", value.textContent ?? ""];
    });
}

describe("AdminLicenseView", () => {
    afterEach(async () => {
        await i18n.changeLanguage("en");
    });

    it("says licensing is off when the build has no licensing", async () => {
        serveLicense(undefined);
        render(<AdminLicenseView />);

        expect(await screen.findByText(LICENSING_OFF)).toBeInTheDocument();
        expect(screen.queryByRole("table")).not.toBeInTheDocument();
    });

    it("never says licensing is off while app-metadata loads or after it fails", async () => {
        let requested = false;
        let respond: (response: Response) => void = noop;
        server.use(
            http.get(`${API_BASE}/app-metadata`, () => {
                requested = true;
                return new Promise<Response>((resolve) => {
                    respond = resolve;
                });
            }),
        );
        render(<AdminLicenseView />);

        await waitFor(() => expect(requested).toBe(true));
        expect(screen.queryByText(LICENSING_OFF)).not.toBeInTheDocument();

        respond(HttpResponse.json({}, { status: 503 }));

        expect(await screen.findByText("License status is not available.")).toBeInTheDocument();
        expect(screen.queryByText(LICENSING_OFF)).not.toBeInTheDocument();
    });

    it.each([
        ["en", "Nov 29, 2027"],
        ["fr", "29 nov. 2027"],
    ])(
        "shows the expiry date in the admin's time zone and the %s app language",
        async (language, date) => {
            await i18n.changeLanguage(language);
            // 02:00 UTC on Nov 30 is still Nov 29 in New York.
            serveLicense({ state: "VALID", expiresAt: "2027-11-30T02:00:00Z" });
            server.use(
                http.get(`${API_BASE}/me/preferences`, () =>
                    HttpResponse.json(createTestPreferences({ timezone: "America/New_York" })),
                ),
            );
            render(<AdminLicenseView />);

            expect(await screen.findByRole("cell", { name: date })).toBeInTheDocument();
        },
    );

    it("shows a valid license with its expiry, time left and ID", async () => {
        serveLicense({ state: "VALID", expiresAt: daysFromNow(199.5), licenseId: "site-alpha" });
        render(<AdminLicenseView />);

        const rows = await detailRows();
        expect(rows.map(([label]) => label)).toEqual([
            "Status",
            "Expires",
            "Time left",
            "License ID",
        ]);
        expect(rows).toContainEqual(["Status", "Valid"]);
        expect(rows).toContainEqual(["Time left", "200 days"]);
        expect(rows).toContainEqual(["License ID", "site-alpha"]);
    });

    it("marks a license that expires within 30 days as expiring soon", async () => {
        serveLicense({ state: "VALID", expiresAt: daysFromNow(0.5) });
        render(<AdminLicenseView />);

        const rows = await detailRows();
        expect(rows).toContainEqual(["Status", "Expires soon"]);
        expect(rows).toContainEqual(["Time left", "1 day"]);
        expect(rows.map(([label]) => label)).not.toContain("License ID");
    });

    it("shows no time left once the browser's clock is past a valid license's expiry", async () => {
        serveLicense({ state: "VALID", expiresAt: daysFromNow(-2) });
        render(<AdminLicenseView />);

        const rows = await detailRows();
        expect(rows.map(([label]) => label)).toEqual(["Status", "Expires"]);
        expect(rows).toContainEqual(["Status", "Expires soon"]);
    });

    it("shows when an expired license expired", async () => {
        serveLicense({ state: "RESTRICTED", reason: "EXPIRED", expiresAt: daysFromNow(-3) });
        render(<AdminLicenseView />);

        const rows = await detailRows();
        expect(rows.map(([label]) => label)).toEqual(["Status", "Expired on"]);
        expect(rows).toContainEqual(["Status", "Expired"]);
        expect(rows[1][1]).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{4}$/);
    });

    it.each<[NonNullable<SystemLicense["reason"]> | "SOMETHING_NEW", string]>([
        ["MISSING", "No license is installed."],
        ["INVALID", "The installed license is not valid for this system."],
        ["BUILD_CONFIGURATION", "This build's license setup has a problem."],
        ["SOMETHING_NEW", "The license status is not recognized."],
    ])("explains a license that is not valid because of %s", async (reason, text) => {
        // An unknown reason from a newer server still reads as not valid.
        server.use(
            http.get(`${API_BASE}/app-metadata`, () =>
                HttpResponse.json({ features: [], systemLicense: { state: "RESTRICTED", reason } }),
            ),
        );
        render(<AdminLicenseView />);

        const rows = await detailRows();
        expect(rows).toEqual([
            ["Status", "Not valid"],
            ["Reason", text],
        ]);
    });
});
