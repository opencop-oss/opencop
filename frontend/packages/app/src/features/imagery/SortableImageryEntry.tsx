// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from "react";
import { DateTime } from "luxon";
import { SortableLayerEntry } from "@opencop/ui";
import { useTranslation } from "react-i18next";
import { FaImages } from "react-icons/fa6";
import { OverlayRow } from "~/features/overlays/OverlayRow";
import { ImageryTimeControls } from "./ImageryTimeControls";

interface SortableImageryEntryProps {
    id: string;
    name: string;
    kindLabel: string;
    nameTooltip?: ReactNode;
    opacity: number;
    visible: boolean;
    /** Locks the eye and opacity while terrain is drawn. */
    suspended: boolean;
    onOpacityChange: (value: number) => void;
    onVisibleChange: (visible: boolean) => void;
    hasTimeControls: boolean;
    time: string | null;
    timeMin: DateTime | null;
    timeMax: DateTime | null;
    step: string | null;
    onTimeChange: (time: string | null) => void;
    detailsOpen: boolean;
    onDetailsOpenChange: (v: boolean) => void;
}

export function SortableImageryEntry({
    id,
    name,
    kindLabel,
    nameTooltip,
    opacity,
    visible,
    suspended,
    onOpacityChange,
    onVisibleChange,
    hasTimeControls,
    time,
    timeMin,
    timeMax,
    step,
    onTimeChange,
    detailsOpen,
    onDetailsOpenChange,
}: SortableImageryEntryProps) {
    const { t } = useTranslation();

    return (
        <SortableLayerEntry id={id} dragAriaLabel={t("imagery.overlay.dragToReorder")}>
            {(handle) => (
                <OverlayRow
                    name={name}
                    icon={<FaImages size={13} />}
                    meta={kindLabel}
                    titleTooltip={nameTooltip}
                    visible={visible}
                    onVisibleChange={onVisibleChange}
                    opacity={opacity}
                    onOpacityChange={onOpacityChange}
                    opacityLabel={t("imagery.overlay.opacity")}
                    suspended={suspended}
                    handle={handle}
                    open={detailsOpen}
                    onOpenChange={onDetailsOpenChange}
                >
                    {hasTimeControls && (
                        <ImageryTimeControls
                            name={name}
                            time={time}
                            timeMin={timeMin}
                            timeMax={timeMax}
                            step={step}
                            onTimeChange={onTimeChange}
                        />
                    )}
                </OverlayRow>
            )}
        </SortableLayerEntry>
    );
}
