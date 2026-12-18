// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { DateRangePicker } from "@opencop/ui";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useUserTimezone } from "~/features/preferences/use-user-timezone.hook";
import {
    MAX_HISTORICAL_RANGE_DAYS,
    isRangeOverLimit,
    useHistoricalActions,
    useHistoricalState,
} from "../data-plane/historical.store";

/**
 * The historical view's range: the shared `DateRangePicker` over the store's range, in the
 * operator's timezone. The 30-day cap is not clamped: a longer range shows the cap's message
 * under the field last edited, and Activate stays disabled (`HistoricalControls`).
 */
export function HistoricalRangePicker(): ReactElement {
    const { t } = useTranslation();
    const { from, to } = useHistoricalState();
    const { setTimeRange } = useHistoricalActions();
    const timezone = useUserTimezone();

    const rangeError = isRangeOverLimit(from, to)
        ? t("historical.rangePicker.errorRangeMaxDays", {
              days: MAX_HISTORICAL_RANGE_DAYS,
              defaultValue: "Date range must not exceed {{days}} days.",
          })
        : undefined;

    return (
        <DateRangePicker
            from={from}
            to={to}
            onChange={setTimeRange}
            timezone={timezone}
            rangeError={rangeError}
        />
    );
}
