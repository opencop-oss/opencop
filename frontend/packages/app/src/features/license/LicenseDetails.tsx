// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Badge, Box, Text } from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { DetailTable, Section, type DetailTableRow } from "@opencop/ui";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { appMetadataQueries } from "~/features/admin/app-metadata.queries";
import { useUserTimezone } from "~/features/preferences/use-user-timezone.hook";
import type { LicenseDisplay, LicenseProblemReason } from "./license-display.model";
import { formatLicenseDate } from "./license-format.util";
import { useLicenseDisplay } from "./use-license-display.hook";

const REASON_KEY = {
    MISSING: "license.reason.missing",
    INVALID: "license.reason.invalid",
    BUILD_CONFIGURATION: "license.reason.buildConfiguration",
    UNKNOWN: "license.reason.unknown",
} as const satisfies Record<LicenseProblemReason, string>;

const STATUS = {
    valid: { labelKey: "license.status.valid", palette: "green" },
    expiring: { labelKey: "license.status.expiring", palette: "orange" },
    expired: { labelKey: "license.status.expired", palette: "red" },
    problem: { labelKey: "license.status.notValid", palette: "red" },
} as const satisfies Record<Exclude<LicenseDisplay["kind"], "hidden">, unknown>;

/**
 * The read-only details of the system license: its status, expiry, time left and license ID, or
 * the reason it is not valid. The license is installed and renewed outside the UI, so this shows
 * no actions. It says licensing is off only once the server has answered, never while the answer
 * is loading or after a fetch that failed with nothing cached.
 */
export function LicenseDetails(): ReactElement | null {
    const { t, i18n } = useTranslation();
    const timezone = useUserTimezone();
    const { data, isPending } = useQuery(appMetadataQueries.detail());
    const display = useLicenseDisplay();

    if (isPending) return null;
    // Keyed on `data`, not `isError`: a failed background refetch keeps the last answer.
    if (data == null) {
        return <Text color="fg.muted">{t("license.unavailable")}</Text>;
    }
    if (display.kind === "hidden") {
        return <Text color="fg.muted">{t("license.notEnabled")}</Text>;
    }

    const status = STATUS[display.kind];
    const rows: DetailTableRow[] = [
        {
            key: "status",
            label: t("license.field.status"),
            value: (
                <Badge colorPalette={status.palette} variant="subtle">
                    {t(status.labelKey)}
                </Badge>
            ),
        },
    ];

    if (display.kind === "valid" || display.kind === "expiring") {
        rows.push({
            key: "expires",
            label: t("license.field.expires"),
            value: formatLicenseDate(display.expiresAt, timezone, i18n.language),
        });
        // 0 days means the browser's clock already puts the deadline behind it: show no countdown.
        if (display.daysLeft > 0) {
            rows.push({
                key: "timeLeft",
                label: t("license.field.timeLeft"),
                value: t("license.daysLeft", { count: display.daysLeft }),
            });
        }
    } else if (display.kind === "expired" && display.expiresAt) {
        rows.push({
            key: "expiredOn",
            label: t("license.field.expiredOn"),
            value: formatLicenseDate(display.expiresAt, timezone, i18n.language),
        });
    } else if (display.kind === "problem") {
        rows.push({
            key: "reason",
            label: t("license.field.reason"),
            value: t(REASON_KEY[display.reason]),
        });
    }

    if (display.licenseId) {
        rows.push({
            key: "licenseId",
            label: t("license.field.licenseId"),
            value: (
                <Text as="span" fontFamily="mono">
                    {display.licenseId}
                </Text>
            ),
        });
    }

    return (
        <Box maxW="2xl">
            <Section heading={t("license.title")}>
                <DetailTable rows={rows} />
            </Section>
        </Box>
    );
}
