// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { toBcp47Locale } from "@opencop/utils";
import { DateTime } from "luxon";

/**
 * A license date as the admin reads it: the calendar date in their time zone, written in the app
 * language (`language` is an app language code such as `tw`), e.g. "Nov 30, 2027".
 */
export function formatLicenseDate(instant: DateTime, timezone: string, language: string): string {
    return instant
        .setZone(timezone)
        .setLocale(toBcp47Locale(language))
        .toLocaleString(DateTime.DATE_MED);
}
