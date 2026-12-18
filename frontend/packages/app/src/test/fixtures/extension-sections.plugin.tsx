// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { DataSourceSectionProps } from "@opencop/contributions";
import { definePlugin } from "@opencop/contributions/plugin";
import { FaFileAlt, FaFolder } from "react-icons/fa";

/** The integration whose data sources the fixture's sections extend. */
export const FIXTURE_INTEGRATION_ID = "acme-integration";

/** The fixture's own translation namespace; it is not one of the app's typed namespaces. */
const NAMESPACE = "acme-extension-sections";

/** A section's table of the `items` one `GET` on its extension lists, named by `labelKey`. */
function ListSection({
    sourceId,
    invoke,
    path,
    labelKey,
    emptyKey,
}: DataSourceSectionProps & { path: string; labelKey: string; emptyKey: string }) {
    const { t } = useTranslation();
    const { data } = useQuery({
        queryKey: [NAMESPACE, sourceId, path],
        queryFn: ({ signal }) =>
            invoke<{ items: { name: string }[] }>("GET", path, undefined, { signal }),
    });
    return (
        <table aria-label={t(`${NAMESPACE}:${labelKey}` as never)}>
            <tbody>
                {data?.items.length === 0 && (
                    <tr>
                        <td>{t(`${NAMESPACE}:${emptyKey}` as never)}</td>
                    </tr>
                )}
                {data?.items.map((item) => (
                    <tr key={item.name}>
                        <td>{item.name}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

function FilesSection(props: DataSourceSectionProps) {
    return <ListSection {...props} path="/files" labelKey="files" emptyKey="noFiles" />;
}

function ReportsSection(props: DataSourceSectionProps) {
    return <ListSection {...props} path="/reports" labelKey="reports" emptyKey="noReports" />;
}

/**
 * A plugin that extends {@link FIXTURE_INTEGRATION_ID}'s data source drawer with two sections,
 * as an integration's plugin does: Files on the `files` extension, then Reports on `reports`.
 * Each lists `items` from a `GET` on its extension. For host tests of contributed sections.
 */
export default definePlugin({
    manifest: { id: "acme.extension-sections", name: "Extension sections", version: "0.0.0" },
    install(ctx) {
        ctx.registerTranslations({
            namespace: NAMESPACE,
            resources: {
                en: {
                    files: "Files",
                    reports: "Reports",
                    noFiles: "No files.",
                    noReports: "No reports.",
                },
            },
        });
        // Registered out of placement order, so a test can tell the two orders apart.
        ctx.registerDataSourceSection({
            id: "reports",
            integrationId: FIXTURE_INTEGRATION_ID,
            extensionId: "reports",
            labelKey: `${NAMESPACE}:reports`,
            icon: FaFileAlt,
            placement: { order: 20 },
            Component: ReportsSection,
        });
        ctx.registerDataSourceSection({
            id: "files",
            integrationId: FIXTURE_INTEGRATION_ID,
            extensionId: "files",
            labelKey: `${NAMESPACE}:files`,
            icon: FaFolder,
            placement: { order: 10 },
            Component: FilesSection,
        });
    },
});
