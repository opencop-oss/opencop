// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Flex, Text } from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LicenseStatusLine } from "~/features/license/LicenseStatusLine";
import { appMetadataQueries } from "./app-metadata.queries";
import { formatBuildIdentity, getBuildFooterDisplayState } from "./app-metadata-state";

export function AdminBuildFooter() {
    const { t } = useTranslation();
    const { data, isError, isPending } = useQuery(appMetadataQueries.detail());
    const unknownLabel = t("adminPanel.unknownVersion");
    const displayState = getBuildFooterDisplayState(
        {
            version: import.meta.env.VITE_APP_VERSION,
            revision: import.meta.env.VITE_BUILD_SHA,
        },
        {
            version: data?.appVersion,
            revision: data?.admin?.bff?.revision,
        },
    );
    const webBuild =
        displayState.status === "match"
            ? formatBuildIdentity(
                  {
                      version: displayState.version,
                      revision: displayState.webRevision,
                  },
                  unknownLabel,
              )
            : formatBuildIdentity(displayState.web, unknownLabel);

    let footerText: string | undefined;
    if (isError) {
        footerText = t("adminPanel.serverMetadataUnavailable");
    } else if (isPending) {
        footerText = t("adminPanel.webBuildSummary", { webBuild });
    } else if (displayState.status === "match") {
        // Omit missing revisions on a match. Reserve "unknown" for a build with neither version nor revision.
        const { version, webRevision, serverRevision } = displayState;
        if (webRevision && serverRevision) {
            footerText = t("adminPanel.versionSummary", { version, webRevision, serverRevision });
        } else if (webRevision) {
            footerText = t("adminPanel.versionSummaryWebOnly", { version, webRevision });
        } else if (serverRevision) {
            footerText = t("adminPanel.versionSummaryServerOnly", { version, serverRevision });
        } else {
            footerText = version;
        }
    } else if (displayState.status === "mismatch") {
        footerText = t("adminPanel.versionMismatchSummary", {
            webBuild,
            serverBuild: formatBuildIdentity(displayState.server, unknownLabel),
        });
    } else {
        footerText = t("adminPanel.versionMetadataMissingSummary", {
            webBuild,
            serverBuild: formatBuildIdentity(displayState.server, unknownLabel),
        });
    }

    return (
        <Flex
            as="footer"
            justify="start"
            align="center"
            wrap="wrap"
            mt="auto"
            py={2}
            columnGap={4}
            rowGap={1}
            color="fg.muted"
            fontSize="xs"
        >
            <Text fontFamily="mono" opacity={0.6}>
                {footerText}
            </Text>
            <LicenseStatusLine />
        </Flex>
    );
}
