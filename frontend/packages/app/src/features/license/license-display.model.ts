// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { SystemLicense, SystemLicenseReason } from "@opencop/api";
import { DateTime } from "luxon";

/** A valid license with this many days left, or fewer, is shown as expiring soon. */
export const LICENSE_WARNING_DAYS = 30;

/**
 * The restriction reasons this build explains, other than `EXPIRED`, which has its own kind. Keyed
 * by every wire reason, so a reason added to the API type fails to compile until it is listed here.
 */
const KNOWN_PROBLEM_REASONS = {
    MISSING: true,
    INVALID: true,
    BUILD_CONFIGURATION: true,
} as const satisfies Record<Exclude<SystemLicenseReason, "EXPIRED">, true>;

type KnownProblemReason = keyof typeof KNOWN_PROBLEM_REASONS;

/** Why a restricted license is not valid. `UNKNOWN` covers any value this build does not know. */
export type LicenseProblemReason = KnownProblemReason | "UNKNOWN";

/**
 * What the admin UI shows for the system license. Every license surface reads this, never the
 * raw wire value, so they always agree.
 *
 * - `hidden`: licensing is off in this build (`UNRESTRICTED`), not built in (field absent), or
 *   there is no answer to read yet.
 * - `valid` / `expiring`: the server says `VALID`; the warning band is derived here.
 * - `expired`: the server says `RESTRICTED` / `EXPIRED`.
 * - `problem`: any other restriction, including values this build does not know.
 */
export type LicenseDisplay =
    | { kind: "hidden" }
    | { kind: "valid"; expiresAt: DateTime; daysLeft: number; licenseId?: string }
    | { kind: "expiring"; expiresAt: DateTime; daysLeft: number; licenseId?: string }
    | { kind: "expired"; expiresAt?: DateTime; licenseId?: string }
    | { kind: "problem"; reason: LicenseProblemReason; licenseId?: string };

function isKnownProblemReason(reason: string | undefined): reason is KnownProblemReason {
    return reason !== undefined && Object.hasOwn(KNOWN_PROBLEM_REASONS, reason);
}

function parseInstant(value: string | undefined): DateTime | undefined {
    if (!value) return undefined;
    const instant = DateTime.fromISO(value, { zone: "utc" });
    return instant.isValid ? instant : undefined;
}

/**
 * Maps the wire value to a display value, as of `at`.
 *
 * `at` is when the browser received the answer (the query's `dataUpdatedAt`, on the browser's
 * clock), so the days left describe about the same moment as the server's `state`. Only the server
 * decides that a license has expired: a `VALID` license whose `expiresAt` is already past `at`
 * reads as expiring with 0 days left, so a wrong browser clock never shows "Expired" while Core
 * still accepts the grant. Days left are whole days rounded up, so a license with 2 hours left has
 * 1 day left.
 */
export function getLicenseDisplay(
    license: SystemLicense | undefined,
    at: DateTime,
): LicenseDisplay {
    if (!license || license.state === "UNRESTRICTED") return { kind: "hidden" };
    const { licenseId } = license;

    if (license.state === "VALID") {
        const expiresAt = parseInstant(license.expiresAt);
        if (!expiresAt) return { kind: "problem", reason: "UNKNOWN", licenseId };
        // Elapsed time in 24-hour days: a calendar diff in the reference time's zone gains or
        // loses an hour across a daylight-saving change and rounds up to an extra day.
        const daysLeft = Math.max(0, Math.ceil(expiresAt.diff(at).as("days")));
        return daysLeft > LICENSE_WARNING_DAYS
            ? { kind: "valid", expiresAt, daysLeft, licenseId }
            : { kind: "expiring", expiresAt, daysLeft, licenseId };
    }

    if (license.state === "RESTRICTED" && license.reason === "EXPIRED") {
        return { kind: "expired", expiresAt: parseInstant(license.expiresAt), licenseId };
    }

    const reason =
        license.state === "RESTRICTED" && isKnownProblemReason(license.reason)
            ? license.reason
            : "UNKNOWN";
    return { kind: "problem", reason, licenseId };
}
