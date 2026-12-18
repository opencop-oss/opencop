// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useTranslation } from "react-i18next";
import { OcSwitch, PanelField } from "@opencop/ui";
import { useMetric } from "../map/use-metric.hook";
import type { SettingRow } from "./settings-search.util";

function formatMetric(metric: string) {
    return metric.replace(/(Pf)/g, " per frame").replace(/Pct/, " %");
}

/** One toggle row per rendering metric; empty until the render metrics register. */
export function useMetricRows(): SettingRow[] {
    const { t } = useTranslation();
    const metrics = useMetric("render");
    if (!metrics) return [];

    return Object.entries(metrics).map(([key, value]) => {
        const label = formatMetric(key);
        return {
            id: `metric-${key}`,
            label,
            render: (label) => (
                <PanelField
                    label={label}
                    info={t(`mapSettings.metricDescriptions.${key}` as never)}
                >
                    <OcSwitch
                        label={label}
                        checked={value}
                        onCheckedChange={() => window.__metrics.toggle("render", key)}
                        variant="row"
                    />
                </PanelField>
            ),
        };
    });
}
