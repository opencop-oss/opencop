// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Alert, Link } from "@chakra-ui/react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router";
import { usePluginIndexState, usePluginRecords, useRefusedPlugins } from "./plugin-records";

/**
 * A one-line alert, with a link to `/admin/plugins`, while something there needs the
 * operator: the plugin index could not be loaded, a plugin was refused, failed or is
 * degraded (a contribution stopped after repeated errors), or the index's producer left a
 * warning. Renders nothing otherwise, so the admin hub stays quiet
 * on a healthy install.
 *
 * It names no plugin and no cause; `/admin/plugins` holds the detail.
 */
export function PluginsAttentionAlert(): ReactElement | null {
    const { t } = useTranslation();
    const indexState = usePluginIndexState();
    const records = usePluginRecords();
    const refused = useRefusedPlugins();

    const needsAttention =
        indexState.status === "failed" ||
        (indexState.status === "loaded" && indexState.warnings.length > 0) ||
        refused.length > 0 ||
        records.some(({ status }) => status === "failed" || status === "active-degraded");
    if (!needsAttention) return null;

    return (
        <Alert.Root status="warning" size="sm" marginBottom="4" role="alert">
            <Alert.Indicator />
            <Alert.Title fontWeight="normal">
                {t("adminPlugins.attention")}{" "}
                <Link asChild fontWeight="medium" textDecoration="underline">
                    <RouterLink to="/admin/plugins">{t("adminPlugins.attentionLink")}</RouterLink>
                </Link>
            </Alert.Title>
        </Alert.Root>
    );
}
