// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { DateTime } from "luxon";
import { TYPEABLE_FORMAT } from "./oc-date-time-picker.util";

/**
 * Format an ISO range as a pair of minute-precision strings (`yyyy-MM-dd HH:mm`) in `timezone`:
 * the format `OcDateTimePicker`'s typeable mode parses, so a range shown beside the picker reads
 * the same as its fields. Returns empty strings if either bound is missing or unparseable, so a
 * partial state renders cleanly rather than "Invalid DateTime".
 */
export function formatRangeBounds(
    from: string | null,
    to: string | null,
    timezone: string,
): { startLabel: string; endLabel: string } {
    if (!from || !to) return { startLabel: "", endLabel: "" };
    const start = DateTime.fromISO(from).setZone(timezone);
    const end = DateTime.fromISO(to).setZone(timezone);
    return {
        startLabel: start.isValid ? start.toFormat(TYPEABLE_FORMAT) : "",
        endLabel: end.isValid ? end.toFormat(TYPEABLE_FORMAT) : "",
    };
}
