// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, HStack, Icon, Spinner } from "@chakra-ui/react";
import { useCallback, useMemo, useState, type MouseEvent } from "react";
import { FaList, FaTriangleExclamation } from "react-icons/fa6";
import { TextVisibilityIcon } from "./TextVisibilityIcon";
import { useTranslation } from "react-i18next";
import { useSpinDelay } from "spin-delay";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PanelCard, OcTooltip, VisibilityToggle } from "@opencop/ui";
import { layerQueries } from "~/features/layers/layers.queries";
import { dataSourceQueries } from "~/features/data-sources/data-sources.queries";
import { SourceElementList } from "./SourceElementList";
import { ObjectGroupFilterRow } from "./ObjectGroupFilterRow";
import type { AccessScope } from "@opencop/api";
import { TbPin, TbPinFilled, TbStack2, TbServer } from "react-icons/tb";
import { useFilterPanelActions } from "./filter-panel.actions";
import { useObjectGroups, useSourceCount, useSourceState } from "@opencop/ingest";
import { useFilterPanelStore } from "./filter-panel.store";
import { dataSourceMatchesSearch, isOffered } from "./panel-exclusion.util";
import { usePanelExcludedIds } from "./use-panel-excluded-ids.hook";
import { GlobalScopeBadge } from "./GlobalScopeBadge";
import { matchesSearch } from "@opencop/utils";

type SourceKind = "layer" | "dataSource";

interface SourceFilterProps {
    sourceId: string;
    sourceName: string;
    kind: SourceKind;
    accessScope?: AccessScope;
    /** Active panel search; a layer matched via a data source auto-expands to show the matches. */
    searchTerm?: string;
    /** Marks the copy listed in the pinned block so screen readers can tell it from the in-group copy. */
    inPinnedBlock?: boolean;
}

export function SourceFilter({
    sourceId,
    sourceName,
    kind,
    accessScope,
    searchTerm = "",
    inPinnedBlock = false,
}: SourceFilterProps) {
    const { t } = useTranslation();
    const visible = useFilterPanelStore((state) =>
        state.hiddenSources.every((id) => id !== sourceId),
    );
    const textVisible = useFilterPanelStore((state) => state.textVisibleSources.includes(sourceId));
    const setTextVisibleSources = useFilterPanelStore((state) => state.setTextVisibleSources);
    const pinned = useFilterPanelStore((state) => state.pinnedSources.includes(sourceId));
    const togglePinnedSource = useFilterPanelStore((state) => state.togglePinnedSource);
    const { hideSources, showSources } = useFilterPanelActions();
    const syncing = useSourceState(sourceId) === "syncing";
    const sourceCount = useSourceCount(sourceId);

    // Show spinner immediately (delay: 0) with a 500ms minimum hold to avoid flicker.
    // This deviates from our standard spin-delay config (delay: 500, minDuration: 200)
    // because the spinner sits directly next to the toggle button the user just clicked.
    const showSpinner = useSpinDelay(syncing, { delay: 0, minDuration: 500, ssr: false });
    const [isExpanded, setIsExpanded] = useState(false);
    const [nestedToggled, setNestedToggled] = useState<boolean | null>(null);
    const [groupsOpen, setGroupsOpen] = useState(false);
    const excludedSet = usePanelExcludedIds();

    // Nested rows come from the unfiltered layer lookup, so a source outside `myList` can't be
    // pinned: the pinned block is built from `myList` and the row would never list anywhere.
    const { data: myDataSources } = useQuery({
        ...dataSourceQueries.myList(),
        enabled: kind === "dataSource",
    });
    const canPin = kind === "layer" || (myDataSources ?? []).some((ds) => ds.serverId === sourceId);

    const { data: layerDataSources = [] } = useQuery({
        ...layerQueries.dataSources(sourceId),
        enabled: kind === "layer",
    });
    const nestedDataSources = useMemo(
        () => layerDataSources.filter((ds) => isOffered(excludedSet, ds.serverId)),
        [layerDataSources, excludedSet],
    );
    const hasNested = kind === "layer" && nestedDataSources.length > 0;

    // A data source's Object Groups, listed under it. A layer is sent none and a hidden source
    // holds none, so neither shows a chevron.
    const { groups: objectGroups } = useObjectGroups(sourceId);
    const hasGroups = kind === "dataSource" && visible && objectGroups.length > 0;

    // The list closes with its chevron, so a source that is shown again does not reopen it. This
    // adjusts state while rendering (React's pattern for state that follows a derived value).
    if (!hasGroups && groupsOpen) setGroupsOpen(false);

    const searching = searchTerm.trim() !== "";
    const matchingNested = searching
        ? nestedDataSources.filter((ds) => dataSourceMatchesSearch(ds, searchTerm))
        : [];
    const layerNameMatches = searching && matchesSearch(sourceName, searchTerm);
    // A layer matched only through its data sources lists just the matching ones.
    const shownNested =
        matchingNested.length > 0 && !layerNameMatches ? matchingNested : nestedDataSources;
    const isNestedExpanded = nestedToggled ?? matchingNested.length > 0;

    // Warning icon: only for layers, show when any child data source is hidden
    const warn = useFilterPanelStore((state) =>
        layerDataSources.some((ds) => state.hiddenSources.some((id) => id === ds.serverId)),
    );
    const warningTooltip =
        kind === "layer" && warn ? t("filters.someDataSourcesHidden") : undefined;

    // i18n labels based on kind
    const hideLabel = t(kind === "layer" ? "filters.hideLayer" : "filters.hideDataSource");
    const showLabel = t(kind === "layer" ? "filters.showLayer" : "filters.showDataSource");
    const syncingLabel = t(kind === "layer" ? "filters.syncing" : "filters.syncingDataSource");

    const iconActive =
        visible && (isExpanded || (hasNested && isNestedExpanded) || (hasGroups && groupsOpen));

    const onToggleText = useCallback(() => {
        setTextVisibleSources((prev) =>
            textVisible ? prev.filter((id) => id !== sourceId) : [...prev, sourceId],
        );
    }, [sourceId, textVisible, setTextVisibleSources]);

    const queryClient = useQueryClient();

    // Resolved at click time so a toggle before the render-time query lands, or after it fails,
    // still reaches the layer's data sources; a failed lookup toggles the layer alone.
    const onToggle = useCallback(async () => {
        const dataSources =
            kind === "layer"
                ? await queryClient
                      .ensureQueryData(layerQueries.dataSources(sourceId))
                      .catch(() => [])
                : [];
        const ids = [
            sourceId,
            ...dataSources.map((ds) => ds.serverId).filter((id) => isOffered(excludedSet, id)),
        ];
        if (visible) {
            hideSources(ids);
        } else {
            showSources(ids);
        }
    }, [kind, visible, sourceId, queryClient, excludedSet, hideSources, showSources]);

    const warningIcon = warningTooltip && (
        <OcTooltip content={warningTooltip} uppercase={false}>
            <Box
                as="span"
                tabIndex={0}
                role="img"
                aria-label={warningTooltip}
                color="fg.muted"
                display="inline-flex"
                cursor="default"
                onClick={(e: MouseEvent) => e.stopPropagation()}
            >
                <FaTriangleExclamation size={12} />
            </Box>
        </OcTooltip>
    );

    return (
        <PanelCard
            title={sourceName}
            aria-description={inPinnedBlock ? t("filters.pinned") : undefined}
            titleContent={
                <HStack as="span" gap={1.5} display="inline-flex" flexWrap="wrap">
                    <span>{sourceName}</span>
                    {pinned && (
                        <Box
                            as="span"
                            role="img"
                            aria-label={t("filters.pinned")}
                            color="fg.muted"
                            display="inline-flex"
                        >
                            <TbPinFilled size={12} />
                        </Box>
                    )}
                    {warningIcon}
                </HStack>
            }
            icon={
                <>
                    {/* The spinner takes the icon's place and size, so the name and actions don't shift. */}
                    {showSpinner ? (
                        <Box
                            boxSize="4"
                            display="inline-flex"
                            alignItems="center"
                            justifyContent="center"
                        >
                            <Spinner size="xs" color="fg.muted" />
                        </Box>
                    ) : (
                        <Icon color={iconActive ? "active" : "fg.muted"}>
                            {kind === "layer" ? <TbStack2 size={16} /> : <TbServer size={16} />}
                        </Icon>
                    )}
                    {accessScope === "GLOBAL" && <GlobalScopeBadge />}
                </>
            }
            meta={visible && <>({sourceCount})</>}
            menu={{
                label: t("filters.sourceActions", { name: sourceName }),
                items: [
                    {
                        value: "toggle-text",
                        label: textVisible ? t("filters.hideText") : t("filters.showText"),
                        icon: <TextVisibilityIcon hidden={!textVisible} />,
                        onSelect: onToggleText,
                    },
                    {
                        value: "toggle-object-list",
                        label:
                            isExpanded && sourceCount > 0
                                ? t("filters.hideObjectList")
                                : t("filters.showObjectList"),
                        icon: <FaList size={16} />,
                        disabled: sourceCount === 0,
                        onSelect: () => setIsExpanded(!isExpanded),
                    },
                    canPin && {
                        value: "toggle-pin",
                        label: pinned ? t("filters.unpin") : t("filters.pin"),
                        icon: pinned ? <TbPinFilled size={16} /> : <TbPin size={16} />,
                        onSelect: () => togglePinnedSource(sourceId),
                    },
                ],
            }}
            actions={
                <OcTooltip
                    content={syncing ? syncingLabel : visible ? hideLabel : showLabel}
                    uppercase={false}
                >
                    <VisibilityToggle
                        visible={visible}
                        onVisibleChange={onToggle}
                        label={syncing ? syncingLabel : visible ? hideLabel : showLabel}
                        disabled={syncing}
                    />
                </OcTooltip>
            }
            body={isExpanded && sourceCount > 0 && <SourceElementList sourceId={sourceId} />}
            placement="below"
            open={kind === "layer" ? isNestedExpanded : groupsOpen}
            onOpenChange={kind === "layer" ? setNestedToggled : setGroupsOpen}
            toggleLabel={t(
                kind === "layer"
                    ? "filters.toggleLayerDataSourcesFor"
                    : "filters.toggleDataSourceObjectGroupsFor",
                { name: sourceName },
            )}
        >
            {/* One expression, so an empty slot is `null` and the chevron stays off (an array of
                falsy values would count as content). A row is a layer or a data source, never both. */}
            {hasNested
                ? shownNested.map((ds) => (
                      <SourceFilter
                          key={ds.serverId}
                          sourceId={ds.serverId}
                          sourceName={ds.serverName ?? ds.serverId}
                          kind="dataSource"
                      />
                  ))
                : hasGroups
                  ? objectGroups.map((group) => (
                        <ObjectGroupFilterRow key={group.id} sourceId={sourceId} group={group} />
                    ))
                  : null}
        </PanelCard>
    );
}
