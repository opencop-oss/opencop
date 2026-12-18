// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { DateTime } from "luxon";

/**
 * An ISO timestamp as `yyyy-MM-dd HH:mm:ss` in `timezone` (UTC when omitted), with the
 * zone's abbreviation (`GMT` for UTC, else its offset when it has no abbreviation).
 * The empty string for an empty input: `"2025-09-23 12:56:03 GMT"`, a sortable timestamp.
 */
export function formatDateMilitary(dateString: string, timezone?: string): string {
    if (!dateString) return "";
    const zone = timezone ?? "utc";
    const dt = DateTime.fromISO(dateString, { zone: "utc" }).setZone(zone);
    const suffix = zone === "utc" ? "GMT" : dt.toFormat("z") || dt.toFormat("ZZ");
    return dt.toFormat("yyyy-MM-dd HH:mm:ss") + ` ${suffix}`;
}
