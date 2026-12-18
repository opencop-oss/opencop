// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { SystemLicense } from "@opencop/api";
import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";
import { getLicenseDisplay, LICENSE_WARNING_DAYS } from "./license-display.model";

const AT = DateTime.fromISO("2026-12-01T12:00:00Z", { zone: "utc" });

function inDays(days: number): string {
    return AT.plus({ days }).toISO() ?? "";
}

describe("getLicenseDisplay", () => {
    it("hides the license when the field is absent", () => {
        expect(getLicenseDisplay(undefined, AT)).toEqual({ kind: "hidden" });
    });

    it("hides the license when licensing is off in this build", () => {
        expect(getLicenseDisplay({ state: "UNRESTRICTED" }, AT)).toEqual({ kind: "hidden" });
    });

    it("shows a valid license with more than the warning window left as valid", () => {
        const display = getLicenseDisplay(
            { state: "VALID", expiresAt: inDays(364), licenseId: "site-alpha" },
            AT,
        );
        expect(display).toMatchObject({ kind: "valid", daysLeft: 364, licenseId: "site-alpha" });
    });

    it("shows a valid license at exactly the warning window as expiring", () => {
        const display = getLicenseDisplay(
            { state: "VALID", expiresAt: inDays(LICENSE_WARNING_DAYS) },
            AT,
        );
        expect(display).toMatchObject({ kind: "expiring", daysLeft: LICENSE_WARNING_DAYS });
    });

    it("shows a valid license one day outside the warning window as valid", () => {
        const display = getLicenseDisplay(
            { state: "VALID", expiresAt: inDays(LICENSE_WARNING_DAYS + 1) },
            AT,
        );
        expect(display.kind).toBe("valid");
    });

    it("rounds part of a day up, so a few hours left is one day", () => {
        const expiresAt = AT.plus({ hours: 2 }).toISO() ?? "";
        expect(getLicenseDisplay({ state: "VALID", expiresAt }, AT)).toMatchObject({
            kind: "expiring",
            daysLeft: 1,
        });
    });

    it("counts whole days the same when the reference time is in a daylight-saving zone", () => {
        // Dec 1 → Jun 19 crosses the March clock change in New York.
        const localAt = AT.setZone("America/New_York");
        expect(
            getLicenseDisplay({ state: "VALID", expiresAt: inDays(200) }, localAt),
        ).toMatchObject({
            kind: "valid",
            daysLeft: 200,
        });
    });

    it("never says expired while the server still says valid", () => {
        const display = getLicenseDisplay({ state: "VALID", expiresAt: inDays(-1) }, AT);
        expect(display).toMatchObject({ kind: "expiring", daysLeft: 0 });
    });

    it("keeps the expiry instant in UTC", () => {
        const display = getLicenseDisplay(
            { state: "VALID", expiresAt: "2027-11-30T00:00:00Z" },
            AT,
        );
        expect(display.kind === "valid" && display.expiresAt.toISO()).toBe(
            "2027-11-30T00:00:00.000Z",
        );
    });

    it("shows an expired license with its expiry date", () => {
        const display = getLicenseDisplay(
            {
                state: "RESTRICTED",
                reason: "EXPIRED",
                expiresAt: "2026-11-28T00:00:00Z",
                licenseId: "site-alpha",
            },
            AT,
        );
        expect(display).toMatchObject({ kind: "expired", licenseId: "site-alpha" });
        expect(display.kind === "expired" && display.expiresAt?.toISODate()).toBe("2026-11-28");
    });

    it("shows an expired license without a date when the server sends none", () => {
        expect(getLicenseDisplay({ state: "RESTRICTED", reason: "EXPIRED" }, AT)).toEqual({
            kind: "expired",
            expiresAt: undefined,
            licenseId: undefined,
        });
    });

    it.each(["MISSING", "INVALID", "BUILD_CONFIGURATION"] as const)(
        "shows RESTRICTED / %s as a problem with that reason",
        (reason) => {
            expect(getLicenseDisplay({ state: "RESTRICTED", reason }, AT)).toMatchObject({
                kind: "problem",
                reason,
            });
        },
    );

    it.each<[string, unknown]>([
        ["a restriction with no reason", { state: "RESTRICTED" }],
        [
            "a restriction with a reason this build does not know",
            { state: "RESTRICTED", reason: "REVOKED" },
        ],
        ["a state this build does not know", { state: "SUSPENDED" }],
        ["a valid license with no expiry", { state: "VALID" }],
        ["a valid license with an unreadable expiry", { state: "VALID", expiresAt: "soon" }],
    ])("shows %s as an unknown problem", (_label, license) => {
        // The wire value is cast because these shapes are what a newer backend could send.
        expect(getLicenseDisplay(license as SystemLicense, AT)).toMatchObject({
            kind: "problem",
            reason: "UNKNOWN",
        });
    });
});
