// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { OcTooltip, type DetailTableRow } from "@opencop/ui";
import { useTranslation } from "react-i18next";
import { MAP_VISIBILITY_ROW_KEY } from "./map-visibility.const";

/**
 * An entity's "Map visibility" overview row: whether it is shown on the map the first time a user
 * sees it, as a word. The row only reads; changing the value is an edit form's job.
 */
export function useMapVisibilityRow(visible: boolean): DetailTableRow {
    const { t } = useTranslation();
    return {
        key: MAP_VISIBILITY_ROW_KEY,
        label: (
            <OcTooltip content={t("common:defaultVisibleTooltip")} uppercase={false}>
                <span tabIndex={0} style={{ cursor: "help" }}>
                    {t("drawerSections.mapVisibility")}
                </span>
            </OcTooltip>
        ),
        value: visible
            ? t("drawerSections.mapVisibilityVisible")
            : t("drawerSections.mapVisibilityHidden"),
    };
}
