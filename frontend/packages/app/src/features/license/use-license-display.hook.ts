// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useQuery } from "@tanstack/react-query";
import { DateTime } from "luxon";
import { appMetadataQueries } from "~/features/admin/app-metadata.queries";
import { getLicenseDisplay, type LicenseDisplay } from "./license-display.model";

/**
 * The system license as the admin UI shows it, read from the shared app-metadata query.
 *
 * The reference time is when the browser received the answer, so render stays pure and the days
 * left describe about the same moment as the server's state. Expiry while the page is open shows on
 * the query's next refetch. The value is `hidden` until the first answer arrives, and after a fetch
 * that failed with nothing cached; a failed background refetch keeps the last answer.
 */
export function useLicenseDisplay(): LicenseDisplay {
    const { data, dataUpdatedAt } = useQuery(appMetadataQueries.detail());
    return getLicenseDisplay(data?.systemLicense, DateTime.fromMillis(dataUpdatedAt));
}
