// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Flex } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { TbAlertTriangle, TbClock } from "react-icons/tb";
import { useUserTimezone } from "~/features/preferences/use-user-timezone.hook";
import { formatLicenseDate } from "./license-format.util";
import { useLicenseDisplay } from "./use-license-display.hook";

/**
 * One line of license status. Quiet while the license is valid, amber while it is expiring soon,
 * red when it is expired or not valid. Renders nothing when licensing is off or not built in. The
 * words differ per state, so color is never the only signal.
 */
export function LicenseStatusLine() {
    const { t, i18n } = useTranslation();
    const timezone = useUserTimezone();
    const display = useLicenseDisplay();

    if (display.kind === "hidden") return null;

    let text: string;
    let color: string | undefined;
    let icon = null;
    switch (display.kind) {
        case "valid":
            text = t("license.statusLine.valid", {
                date: formatLicenseDate(display.expiresAt, timezone, i18n.language),
            });
            break;
        case "expiring":
            text =
                display.daysLeft === 0
                    ? // The browser's clock already puts the deadline behind it, so no countdown.
                      t("license.statusLine.expiringOn", {
                          date: formatLicenseDate(display.expiresAt, timezone, i18n.language),
                      })
                    : t("license.statusLine.expiring", {
                          date: formatLicenseDate(display.expiresAt, timezone, i18n.language),
                          count: display.daysLeft,
                      });
            color = "fg.warning";
            icon = <TbClock aria-hidden />;
            break;
        case "expired":
            text = display.expiresAt
                ? t("license.statusLine.expired", {
                      date: formatLicenseDate(display.expiresAt, timezone, i18n.language),
                  })
                : t("license.statusLine.expiredNoDate");
            color = "fg.error";
            icon = <TbAlertTriangle aria-hidden />;
            break;
        case "problem":
            text = t("license.statusLine.problem", { reason: display.reason });
            color = "fg.error";
            icon = <TbAlertTriangle aria-hidden />;
            break;
    }

    return (
        <Flex
            as="span"
            align="center"
            gap={1.5}
            fontFamily="mono"
            color={color}
            fontWeight={color ? "medium" : undefined}
        >
            {icon}
            {display.licenseId ? `${text} · ${display.licenseId}` : text}
        </Flex>
    );
}
