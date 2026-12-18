// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Button, HStack, Spinner, Text } from "@chakra-ui/react";
import {
    INTEGRATION_UNAVAILABLE,
    invokeConnectionExtension,
    type DataSourceInfo,
} from "@opencop/api";
import type {
    DataSourceSectionContribution,
    DataSourceSectionInvoke,
} from "@opencop/contributions";
import type { DrawerSideNavSection } from "@opencop/ui";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useDataSourceSections } from "~/features/contributions/data-source-section-registry";
import { dataSourceQueries } from "../data-sources.queries";

interface DataSourceExtensionSectionsInput {
    /** The connection record; undefined while it loads. */
    connection: DataSourceInfo | undefined;
    archived: boolean;
}

/** A path within an extension: `/`-led ASCII segments of unreserved characters, none `.` or `..`. */
const EXTENSION_PATH = /^(?:\/[\w.~-]+)+$/;

function isExtensionPath(path: string): boolean {
    return (
        EXTENSION_PATH.test(path) &&
        path.split("/").every((segment) => segment !== "." && segment !== "..")
    );
}

/**
 * `invoke` for one section: its extension's operations on one data source. A path that could
 * leave the extension (`..`, a query, a fragment, a backslash) rejects before any request.
 * Query parameters travel in `options.query`, which the API client encodes.
 */
function invokerFor(sourceId: string, extensionId: string): DataSourceSectionInvoke {
    return (method, path, body, options) =>
        isExtensionPath(path)
            ? invokeConnectionExtension(sourceId, extensionId, method, path, body, options)
            : Promise.reject(new TypeError(`Not a path within the extension: ${path}`));
}

/**
 * The drawer sections owners contributed for this connection's integration, after the host's
 * own. Each is listed while the connection's extensions load, shows an error with Retry if
 * they fail to, and is removed once the connection turns out not to offer its extension — so a
 * section never appears late. Nothing is fetched, and nothing listed, when no section is
 * registered for the integration, the source is archived (an archived source offers no
 * extensions), or its integration is unavailable.
 */
export function useDataSourceExtensionSections({
    connection,
    archived,
}: DataSourceExtensionSectionsInput): DrawerSideNavSection[] {
    const { t } = useTranslation();
    const registered = useDataSourceSections(connection?.integration?.integrationId);
    const wanted =
        !!connection &&
        !archived &&
        connection.stateReason !== INTEGRATION_UNAVAILABLE &&
        registered.length > 0;
    const sourceId = connection?.id;
    // One handle per section while the drawer shows this source, so a section may depend on it.
    const entries = useMemo(
        () =>
            registered.map((section) => ({
                section,
                invoke: invokerFor(sourceId ?? "", section.extensionId),
            })),
        [sourceId, registered],
    );
    const extensions = useQuery({
        ...dataSourceQueries.extensions(connection?.id ?? ""),
        enabled: wanted,
    });

    if (!wanted) return [];

    const listed = (
        section: DataSourceSectionContribution,
        content: DrawerSideNavSection["content"],
    ): DrawerSideNavSection => ({
        key: section.id,
        // A contributed key, checked to resolve when the section registered.
        label: t(section.labelKey as never),
        icon: <section.icon />,
        content,
    });

    // A failed background refetch keeps the loaded sections, and anything open in them, mounted.
    if (extensions.isPending)
        return registered.map((section) =>
            listed(section, <Spinner size="sm" role="status" aria-label={t("common:loading")} />),
        );
    if (!extensions.data)
        return registered.map((section) =>
            listed(
                section,
                <HStack gap={2}>
                    <Text color="fg.error" fontSize="sm">
                        {t("dataSources.extensionSectionLoadFailed")}
                    </Text>
                    <Button size="xs" variant="ghost" onClick={() => void extensions.refetch()}>
                        {t("common:retry")}
                    </Button>
                </HStack>,
            ),
        );

    const offered = extensions.data;
    return entries.flatMap(({ section, invoke }) => {
        const extension = offered.find((candidate) => candidate.id === section.extensionId);
        if (!extension) return [];
        return [
            listed(
                section,
                <section.Component
                    sourceId={connection.id}
                    operations={extension.operations}
                    invoke={invoke}
                />,
            ),
        ];
    });
}
