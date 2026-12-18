// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Badge, Flex, Text } from "@chakra-ui/react";
import { useMemo, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { assertNever } from "assert-never";
import { uniq } from "lodash";
import {
    ColumnFilterBuilder,
    ResourceTable,
    createColumnHelper,
    toFilterableColumns,
    type ColumnFiltersState,
} from "@opencop/ui";
import type { PluginRecord, PluginStatus } from "@opencop/contributions/host";
import { formatProblem } from "@opencop/contributions/validation";
import { usePluginIndexState, usePluginRecords, useRefusedPlugins } from "./plugin-records";
import type { PluginIndexFailureReason } from "./plugin-loader";

/** A row's status: the manager's, or `refused` for a plugin it never saw (see `RefusedPlugin`). */
type RowStatus = PluginStatus | "refused";

const STATUS_PALETTE: Record<RowStatus, string> = {
    active: "green",
    "active-degraded": "yellow",
    failed: "red",
    refused: "orange",
};

const STATUS_LABEL_KEY: Record<RowStatus, string> = {
    active: "adminPlugins.statusActive",
    "active-degraded": "adminPlugins.statusDegraded",
    failed: "adminPlugins.statusFailed",
    refused: "adminPlugins.statusRefused",
};

interface PluginRow {
    id: string;
    name: string;
    version: string;
    status: RowStatus;
    statusLabel: string;
    details: string;
}

const columnHelper = createColumnHelper<PluginRow>();

const FAILURE_MESSAGE_KEY: Record<PluginIndexFailureReason, string> = {
    network: "adminPlugins.loadFailedNetwork",
    http: "adminPlugins.loadFailedHttp",
    schema: "adminPlugins.loadFailedSchema",
};

/**
 * A small note above the table: that the loader is retrying the plugin index, or,
 * once the index has loaded, what its producer warned about (a malformed
 * plugin-order file, an unknown id in it). A plugin that did not load is not
 * mentioned here; its own row says so.
 */
function PluginIndexNotes(): ReactElement | null {
    const { t } = useTranslation();
    const state = usePluginIndexState();

    // Exhaustive rather than an `if` chain: a new `PluginIndexState` variant
    // should be a compile error here, not a note that silently renders nothing.
    switch (state.status) {
        case "retrying":
            return (
                <Text color="fg.muted" paddingBottom="2">
                    {t("adminPlugins.loadRetrying")}
                </Text>
            );
        case "loaded":
            return state.warnings.length === 0 ? null : (
                <Flex
                    direction="column"
                    gap="1"
                    paddingX="3"
                    paddingY="2"
                    marginBottom="3"
                    borderWidth="1px"
                    borderColor="border.warning"
                    borderRadius="md"
                    fontSize="sm"
                    role="status"
                >
                    <Text fontWeight="medium">{t("adminPlugins.warningsTitle")}</Text>
                    {/* A repeated warning is shown once, so it can be its own key. */}
                    {uniq(state.warnings).map((warning) => (
                        <Text key={warning} color="fg.muted">
                            {warning}
                        </Text>
                    ))}
                </Flex>
            );
        case "failed": // Shown in the empty table: see PluginIndexFailure.
        case "pending":
        case "absent":
            return null;
        default:
            return assertNever(state);
    }
}

/**
 * Why the table is empty when the plugin index could not be loaded, and what the
 * operator does about it. Without it, an empty table reads as "this install has no
 * plugins" when every plugin is missing for the session.
 *
 * No retry is offered: in a container the index is written once at start-up, so
 * reading it again reads the same file. The text says what does help.
 */
function PluginIndexFailure({
    reason,
    detail,
}: {
    readonly reason: PluginIndexFailureReason;
    readonly detail: string;
}): ReactElement {
    const { t } = useTranslation();
    return (
        <Flex direction="column" gap="1" role="alert">
            <Text fontWeight="medium">{t("adminPlugins.loadFailedTitle")}</Text>
            <Text color="fg.muted">{t(FAILURE_MESSAGE_KEY[reason] as never, { detail })}</Text>
        </Flex>
    );
}

/** Every reason a plugin was refused, one per line; `undefined` when it was refused for none. */
function refusalLines(problems: PluginRecord["problems"]): string | undefined {
    const lines = problems
        .filter(({ severity }) => severity === "error")
        .map((problem) => (problem.kind === "manifest" ? problem.message : formatProblem(problem)));
    return lines.length > 0 ? lines.join("\n") : undefined;
}

/** The contributions the host stopped calling, one per line; `undefined` when none tripped. */
function trippedLines(tripped: PluginRecord["tripped"], heading: string): string | undefined {
    if (tripped.length === 0) return undefined;
    return [
        heading,
        ...tripped.map(({ contribution, phase }) => `${contribution} (${phase})`),
    ].join("\n");
}

/**
 * Admin list of plugins with manifest metadata + status: every plugin the manager
 * loaded, then every plugin refused before it could load, with the reason.
 * Reactively reads the manager's record registry and the refused plugins, so it is
 * empty until {@link PluginLoader} has reconciled the plugin index. Built on the
 * shared `ResourceTable` so it matches the other admin tables.
 *
 * The status shown is the manager's: its lifecycle status, or `active-degraded` while the
 * host has stopped calling one of the plugin's contributions, with the contributions listed.
 */
export function PluginsPanel(): ReactElement {
    const { t } = useTranslation();
    const records = usePluginRecords();
    const refused = useRefusedPlugins();
    const indexState = usePluginIndexState();

    const [globalFilter, setGlobalFilter] = useState("");
    const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);

    const rows = useMemo(
        (): PluginRow[] => [
            ...records.map(({ manifest, status, error, problems, tripped }) => ({
                id: manifest.id,
                name: manifest.name,
                version: manifest.version,
                status,
                statusLabel: t(STATUS_LABEL_KEY[status] as never),
                details:
                    refusalLines(problems) ??
                    trippedLines(tripped, t("adminPlugins.trippedContribution")) ??
                    error ??
                    manifest.description ??
                    "",
            })),
            // A refused plugin never ran, so it has only the id and version its package declares.
            // A refused id may also be loaded (an external copy of a bundled plugin), or
            // refused twice, so its row id is its place in the list.
            ...refused.map(({ id, version, reason }, at) => ({
                id: `refused:${at}:${id}`,
                name: id,
                version: version ?? "",
                status: "refused" as const,
                statusLabel: t(STATUS_LABEL_KEY.refused as never),
                details: reason,
            })),
        ],
        [records, refused, t],
    );

    const columns = useMemo(
        () => [
            columnHelper.accessor("name", {
                header: () => t("adminPlugins.name"),
                cell: (info) => <Text fontWeight="medium">{info.getValue()}</Text>,
                enableSorting: true,
            }),
            columnHelper.accessor("version", {
                header: () => t("adminPlugins.version"),
                cell: (info) => info.getValue(),
                enableSorting: true,
            }),
            columnHelper.accessor("statusLabel", {
                header: () => t("adminPlugins.status"),
                cell: (info) => (
                    <Badge
                        colorPalette={STATUS_PALETTE[info.row.original.status]}
                        variant={info.row.original.status === "active" ? "solid" : "subtle"}
                    >
                        {info.getValue()}
                    </Badge>
                ),
                enableSorting: false,
            }),
            columnHelper.accessor("details", {
                header: () => t("adminPlugins.details"),
                cell: (info) => (
                    <Text color="fg.muted" whiteSpace="pre-line">
                        {info.getValue()}
                    </Text>
                ),
                enableSorting: false,
            }),
        ],
        [t],
    );

    return (
        <Flex height="100%" width="100%" direction="column">
            <PluginIndexNotes />
            <ResourceTable
                aria-label={t("adminPlugins.title")}
                data={rows}
                columns={columns}
                getRowId={(row) => row.id}
                emptyState={
                    indexState.status === "failed" ? (
                        <PluginIndexFailure reason={indexState.reason} detail={indexState.detail} />
                    ) : undefined
                }
                globalFilter={globalFilter}
                onGlobalFilterChange={setGlobalFilter}
                columnFilters={columnFilters}
                onColumnFiltersChange={setColumnFilters}
                // Empty toolbar (no bulk actions on a read-only list) so the
                // shared search + filter bar renders, matching the other admin tables.
                toolbar={{}}
                filterBar={
                    <ColumnFilterBuilder
                        filterableColumns={toFilterableColumns(columns)}
                        value={columnFilters}
                        onChange={setColumnFilters}
                        searchValue={globalFilter}
                        onSearchChange={setGlobalFilter}
                        searchPlaceholder={t("resourceTable.filterForAnyField")}
                    />
                }
            />
        </Flex>
    );
}
