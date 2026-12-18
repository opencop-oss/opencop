// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Icon } from "@chakra-ui/react";
import { useCallback, useMemo, useState } from "react";
import { TbFolder, TbFolderOpen } from "react-icons/tb";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { uniq } from "lodash";
import { PanelCard, VisibilityToggle } from "@opencop/ui";
import type { AccessScope } from "@opencop/api";
import { useFilterPanelActions } from "./filter-panel.actions";
import { useFilterPanelStore } from "./filter-panel.store";
import { SourceFilter } from "./SourceFilter";
import { isOffered } from "./panel-exclusion.util";
import { usePanelExcludedIds } from "./use-panel-excluded-ids.hook";
import { layerQueries } from "~/features/layers/layers.queries";
import type { MyLayerGroup } from "~/features/layer-groups/layer-groups.queries";
import { GlobalScopeBadge } from "./GlobalScopeBadge";

interface LayerGroupFilterProps {
    group: MyLayerGroup;
    /** Layers rendered under the group, narrowed by the active search. */
    layers: { layerId: string; layerName: string; accessScope?: AccessScope }[];
    /** Every offered member layer; the group eye toggles all of them, whatever the search shows. Defaults to `layers`. */
    toggleLayerIds?: string[];
    defaultExpanded?: boolean;
    searchTerm?: string;
}

export function LayerGroupFilter({
    group,
    layers,
    toggleLayerIds,
    defaultExpanded = false,
    searchTerm,
}: LayerGroupFilterProps) {
    const { t } = useTranslation();
    // `defaultExpanded` tracks the live search; a manual toggle takes over from then on.
    const [toggled, setToggled] = useState<boolean | null>(null);
    const isExpanded = toggled ?? defaultExpanded;

    const layerIds = useMemo(() => layers.map((l) => l.layerId), [layers]);
    const memberLayerIds = toggleLayerIds ?? layerIds;

    const isGroupHidden = useFilterPanelStore((state) =>
        state.hiddenLayerGroups.includes(group.id),
    );
    const visible = !isGroupHidden;

    const { hideLayerGroup, showLayerGroup } = useFilterPanelActions();

    const queryClient = useQueryClient();
    const excludedSet = usePanelExcludedIds();

    // Data sources are fetched per layer, so resolve them at click time rather than eagerly for
    // every member layer; layers whose lookup fails still toggle.
    const onToggleVisibility = useCallback(async () => {
        const results = await Promise.allSettled(
            memberLayerIds.map((id) => queryClient.ensureQueryData(layerQueries.dataSources(id))),
        );
        const dataSourceIds = results.flatMap((r) =>
            r.status === "fulfilled"
                ? r.value.map((ds) => ds.serverId).filter((id) => isOffered(excludedSet, id))
                : [],
        );
        const ids = uniq([...memberLayerIds, ...dataSourceIds]);
        if (visible) {
            hideLayerGroup(group.id, ids);
        } else {
            showLayerGroup(group.id, ids);
        }
    }, [
        visible,
        group.id,
        memberLayerIds,
        queryClient,
        excludedSet,
        hideLayerGroup,
        showLayerGroup,
    ]);

    const hideLabel = t("filters.hideLayerGroup");
    const showLabel = t("filters.showLayerGroup");

    return (
        <PanelCard
            title={group.name}
            icon={
                <>
                    <Icon color={isExpanded ? "active" : "fg.muted"}>
                        {isExpanded ? <TbFolderOpen size={16} /> : <TbFolder size={16} />}
                    </Icon>
                    {group.accessScope === "GLOBAL" && <GlobalScopeBadge />}
                </>
            }
            meta={<>({layers.length})</>}
            actions={
                <VisibilityToggle
                    visible={visible}
                    onVisibleChange={onToggleVisibility}
                    label={visible ? hideLabel : showLabel}
                />
            }
            placement="below"
            open={isExpanded}
            onOpenChange={setToggled}
        >
            {layers.length > 0 &&
                layers.map((layer) => (
                    <SourceFilter
                        key={layer.layerId}
                        sourceId={layer.layerId}
                        sourceName={layer.layerName}
                        accessScope={layer.accessScope}
                        kind="layer"
                        searchTerm={searchTerm}
                    />
                ))}
        </PanelCard>
    );
}
