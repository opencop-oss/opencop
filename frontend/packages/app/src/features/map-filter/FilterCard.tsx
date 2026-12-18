// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useMapFilterStore, type MapFilter } from "./map-filter.store";
import { useTranslation } from "react-i18next";
import { useHistoricalMode } from "../historical/data-plane/historical.store";
import { DeleteIconButton, EditIconButton, OcSwitch, PanelCard, OcTooltip } from "@opencop/ui";
import type { ReactNode } from "react";

export type FilterCardProps = {
    activate: () => void;
    deactivate: () => void;
    edit: () => void;
    remove: () => void;
    filter: MapFilter;
};

export function FilterCard({ filter, activate, deactivate, edit, remove }: FilterCardProps) {
    const { t } = useTranslation();
    const activeNames = useMapFilterStore((s) => s.activeNames);
    const isActive = activeNames.includes(filter.name);
    const isHistorical = useHistoricalMode() === "historical";

    const combine = filter.combine === "ALL" ? t("filter.all") : t("filter.any");
    const conditions = t("filter.conditionCount", { count: filter.predicates.length });

    return (
        <PanelCard
            title={filter.name}
            titleTooltip={`${filter.name} · ${combine} · ${conditions}`}
            buttons={
                <>
                    <HistoryLock locked={isHistorical}>
                        <EditIconButton
                            label={t("filter.editNamed", { name: filter.name })}
                            onClick={edit}
                            disabled={isHistorical}
                        />
                    </HistoryLock>
                    <HistoryLock locked={isHistorical}>
                        <DeleteIconButton
                            label={t("filter.removeFilter")}
                            onClick={remove}
                            disabled={isHistorical}
                        />
                    </HistoryLock>
                </>
            }
            actions={
                <HistoryLock locked={isHistorical}>
                    <OcSwitch
                        checked={isActive}
                        label={t("filter.activateNamed", { name: filter.name })}
                        disabled={isHistorical}
                        onCheckedChange={(checked) => (checked ? activate() : deactivate())}
                        variant="row"
                    />
                </HistoryLock>
            }
        />
    );
}

/** Explains, on hover, why a control is disabled while the map shows history. */
function HistoryLock({ locked, children }: { locked: boolean; children: ReactNode }) {
    const { t } = useTranslation();
    return (
        <OcTooltip content={t("filter.unavailableInHistory")} uppercase={false} disabled={!locked}>
            {children}
        </OcTooltip>
    );
}
