// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { IconButton } from "@chakra-ui/react";
import type { ReactNode } from "react";
import { usePanelSectionOpen } from "~/features/mapbar/panel-sections.store";
import { LAYERS_AND_SOURCES_PANEL_ID, type SortOrder } from "./filter-panel.store";
import {
    NoResults,
    PanelHint,
    PanelLoading,
    SortDirectionIcon,
    type PanelSearchProps,
    type SortDirection,
    type PanelSection,
} from "@opencop/ui";
import { useTranslation } from "react-i18next";
import { VisibilityMenu, type VisibilityMenuProps } from "./VisibilityMenu";

const SORT_DIRECTION: Record<SortOrder, SortDirection> = {
    none: false,
    "name-asc": "asc",
    "name-desc": "desc",
};

const SORT_LABEL_KEY = {
    asc: "filters.sortAscending",
    desc: "filters.sortDescending",
    none: "filters.sortUnsorted",
} as const;

interface FilterSectionOptions {
    id: string;
    label: string;
    /** The section's own search field, under its header. */
    search: PanelSearchProps;
    emptyMessage: string;
    isLoading: boolean;
    itemCount: number;
    /** The section's bulk show/hide menu. */
    visibility: VisibilityMenuProps;
    sortOrder: SortOrder;
    /** The sort button is a dead control when the list order is fixed by the active filter. */
    sortDisabled?: boolean;
    /** Open state used until the user has toggled the section; their choice is then persisted. */
    defaultExpanded?: boolean;
    onToggleSort: () => void;
    children: ReactNode;
}

/** A Layers & Sources list as a `PanelSections` entry: persisted open state, sort and bulk visibility. */
export function useFilterSection({
    id,
    label,
    search,
    emptyMessage,
    isLoading,
    itemCount,
    visibility,
    sortOrder,
    sortDisabled = false,
    defaultExpanded = true,
    onToggleSort,
    children,
}: FilterSectionOptions): PanelSection {
    const { t } = useTranslation();
    const [isExpanded, setExpanded] = usePanelSectionOpen(
        LAYERS_AND_SOURCES_PANEL_ID,
        id,
        defaultExpanded,
    );

    return {
        id,
        title: label,
        meta: isLoading ? undefined : itemCount,
        open: isExpanded,
        onOpenChange: setExpanded,
        actions: <VisibilityMenu {...visibility} />,
        search,
        searchActions: (
            <IconButton
                size="panelIcon"
                variant="toolbar"
                onClick={onToggleSort}
                disabled={sortDisabled}
                aria-label={t(SORT_LABEL_KEY[SORT_DIRECTION[sortOrder] || "none"], { name: label })}
            >
                <SortDirectionIcon direction={SORT_DIRECTION[sortOrder]} size={12} />
            </IconButton>
        ),
        children: isLoading ? (
            <PanelLoading h="200px" />
        ) : itemCount === 0 && !search.value ? (
            <PanelHint>{emptyMessage}</PanelHint>
        ) : (
            <>
                <NoResults show={itemCount === 0} />
                {itemCount > 0 && children}
            </>
        ),
    };
}
