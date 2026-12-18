// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useTranslation } from "react-i18next";
import { MapStatusPill } from "../map/MapStatusPill";
import { LAYERS_AND_SOURCES_PANEL_ID, useFilterPanelStore } from "./filter-panel.store";
import { useHiddenObjectGroupCount } from "./use-hidden-object-group-count.hook";

/**
 * Floating pill shown above the map when Layers & Sources is closed but Object Groups are still
 * hidden, the way the Map Filter pill reports filters that are still on. Showing them again
 * clears every hidden group.
 */
export function HiddenObjectGroupsPopup() {
    const { t } = useTranslation();
    const { count, hidden } = useHiddenObjectGroupCount();
    const setHiddenObjectGroups = useFilterPanelStore((state) => state.setHiddenObjectGroups);

    return (
        <MapStatusPill
            panelId={LAYERS_AND_SOURCES_PANEL_ID}
            count={count}
            countLabel={t("filters.objectGroupsHidden", { count })}
            clearLabel={t("filters.showAllObjectGroups")}
            onClear={() => setHiddenObjectGroups(hidden, false)}
            dismissLabel={t("filter.dismiss")}
        />
    );
}
