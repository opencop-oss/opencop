// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useTranslation } from "react-i18next";
import { MapStatusPill } from "../map/MapStatusPill";
import { MAP_FILTERS_PANEL_ID, useMapFilterStore } from "./map-filter.store";

/**
 * Floating pill shown above the map when the Map Filter panel is closed but filters are still
 * active, so a user cannot toggle filters on, close the panel, and forget the map is no longer
 * showing everything.
 */
export function MapFilterActivePopup() {
    const { t } = useTranslation();
    const activeCount = useMapFilterStore((s) => s.activeNames.length);
    const { clearActive } = useMapFilterStore((s) => s.actions);

    return (
        <MapStatusPill
            panelId={MAP_FILTERS_PANEL_ID}
            count={activeCount}
            countLabel={t("filter.filtersActive", { count: activeCount })}
            clearLabel={t("filter.clearFilters")}
            onClear={clearActive}
            dismissLabel={t("filter.dismiss")}
        />
    );
}
