// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";
import { formatLicenseDate } from "./license-format.util";

// 02:00 UTC on Nov 30 is 21:00 on Nov 29 in New York (UTC-5 in November).
const INSTANT = DateTime.fromISO("2027-11-30T02:00:00Z", { zone: "utc" });

describe("formatLicenseDate", () => {
    it("shows the calendar date in the given time zone", () => {
        expect(formatLicenseDate(INSTANT, "America/New_York", "en")).toBe("Nov 29, 2027");
        expect(formatLicenseDate(INSTANT, "UTC", "en")).toBe("Nov 30, 2027");
    });

    it.each([
        ["fr", "29 nov. 2027"],
        // The app's `tw` is Traditional Chinese, not Twi.
        ["tw", "2027年11月29日"],
    ])("writes the date in the app language %s", (language, expected) => {
        expect(formatLicenseDate(INSTANT, "America/New_York", language)).toBe(expected);
    });
});
