// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { HStack, NumberInput, Text } from "@chakra-ui/react";
import { clamp } from "lodash";
import { useTranslation } from "react-i18next";
import { OcSlider, PanelField } from "@opencop/ui";
import { ZOOM_MAX, ZOOM_MIN } from "~/features/map/core/slices/view/view-url.util";
import {
    DEFAULT_TEXT_ZOOM_THRESHOLD,
    useMapSettingsStore,
} from "~/features/map/map-settings.store";

const STEP = 0.1;

/** Below this, culling more text onto the screen at once risks stuttery map movement. */
const PERFORMANCE_WARNING_THRESHOLD = DEFAULT_TEXT_ZOOM_THRESHOLD;

export function TextZoomThresholdControl({ label }: { label: string }) {
    const { t } = useTranslation();
    const value = useMapSettingsStore((s) => s.textZoomThreshold);

    // A change here costs the same as the symbolSize slider next door, so, like
    // that slider, this commits on every tick.
    const commit = (next: number) => useMapSettingsStore.getState().setTextZoomThreshold(next);

    const handleNumberInputChange = (details: { valueAsNumber: number }) => {
        if (!Number.isFinite(details.valueAsNumber)) return;
        const snapped = Math.round(details.valueAsNumber / STEP) * STEP;
        commit(clamp(Number(snapped.toFixed(1)), ZOOM_MIN, ZOOM_MAX));
    };

    const showWarning = value < PERFORMANCE_WARNING_THRESHOLD;

    return (
        <PanelField
            label={label}
            layout="stacked"
            // A slider and a number input: each names itself.
            field={false}
            hint={
                // Stays mounted so the live region announces the warning; empty takes no space.
                <Text
                    id="text-zoom-threshold-warning"
                    textStyle="xs"
                    color="fg.warning"
                    aria-live="polite"
                >
                    {showWarning &&
                        t("mapSettings.textZoomThresholdWarning", {
                            threshold: PERFORMANCE_WARNING_THRESHOLD,
                        })}
                </Text>
            }
        >
            <HStack w="full" gap="3">
                <OcSlider
                    ariaLabel={label}
                    min={ZOOM_MIN}
                    max={ZOOM_MAX}
                    step={STEP}
                    value={value}
                    onChange={commit}
                    thumbProps={{ index: 0, "aria-describedby": "text-zoom-threshold-warning" }}
                    rootProps={{ flex: "1", h: "6" }}
                />
                {/* A separate always-visible field rather than OcSlider's own
                `editable` (click-to-reveal): this value has a warning threshold
                attached, so it needs to stay legible without a click. */}
                <NumberInput.Root
                    size="row"
                    variant="flushed"
                    value={String(value)}
                    min={ZOOM_MIN}
                    max={ZOOM_MAX}
                    step={STEP}
                    onValueChange={handleNumberInputChange}
                >
                    <NumberInput.Input
                        aria-label={t("mapSettings.textZoomThresholdExact")}
                        aria-describedby="text-zoom-threshold-warning"
                    />
                </NumberInput.Root>
            </HStack>
        </PanelField>
    );
}
