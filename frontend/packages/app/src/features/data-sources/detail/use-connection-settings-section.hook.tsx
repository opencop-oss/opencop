// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Button, HStack, Spinner, Text } from "@chakra-ui/react";
import { INTEGRATION_UNAVAILABLE, type DataSourceInfo } from "@opencop/api";
import type { DrawerSideNavSection } from "@opencop/ui";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { FaSlidersH } from "react-icons/fa";
import { integrationQueries } from "../integrations.queries";
import { ConnectionSettings, ConnectionSettingsHeader } from "./ConnectionSettingsSection";

interface ConnectionSettingsSectionInput {
    /** The connection record; undefined while it loads. */
    connection: DataSourceInfo | undefined;
    /** Whether the viewer may change this source's settings. */
    canEdit: boolean;
    archived: boolean;
    /** Tells the drawer to lock its chrome while the settings are being edited. */
    onLockedChange: (locked: boolean) => void;
}

/**
 * The drawer section showing a connection's integration settings, or null when its integration
 * declares none or is unavailable, so can't describe them. A hook because that decision needs the
 * integration's descriptor. The section is listed while the descriptor loads, so the rail doesn't
 * change after it first shows.
 */
export function useConnectionSettingsSection({
    connection,
    canEdit,
    archived,
    onLockedChange,
}: ConnectionSettingsSectionInput): DrawerSideNavSection | null {
    const { t } = useTranslation();
    const integration = connection?.integration;
    const describable = !!integration && connection?.stateReason !== INTEGRATION_UNAVAILABLE;
    const descriptor = useQuery({
        ...integrationQueries.connectionSettings(
            integration?.integrationId ?? "",
            integration?.schemaVersion ?? 0,
        ),
        enabled: describable,
    });
    const sections = descriptor.data?.sections ?? [];

    if (!connection || !describable || (descriptor.isSuccess && sections.length === 0)) {
        return null;
    }
    return {
        key: "settings",
        label: t("dataSources.settingsTitle"),
        icon: <FaSlidersH />,
        // A failed background refetch keeps the loaded settings, and any edit in progress, mounted.
        content: descriptor.isPending ? (
            <>
                <ConnectionSettingsHeader />
                <Spinner size="sm" role="status" aria-label={t("common:loading")} />
            </>
        ) : !descriptor.data ? (
            <>
                <ConnectionSettingsHeader />
                <HStack gap={2}>
                    <Text color="fg.error" fontSize="sm">
                        {t("dataSources.settingsLoadFailed")}
                    </Text>
                    <Button size="xs" variant="ghost" onClick={() => void descriptor.refetch()}>
                        {t("common:retry")}
                    </Button>
                </HStack>
            </>
        ) : (
            <ConnectionSettings
                connection={connection}
                sections={sections}
                canEdit={canEdit}
                archived={archived}
                onLockedChange={onLockedChange}
            />
        ),
    };
}
