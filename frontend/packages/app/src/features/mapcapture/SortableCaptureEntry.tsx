// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { SortableLayerEntry, type SortableLayerEntryProps } from "@opencop/ui";
import { useTranslation } from "react-i18next";

type SortableCaptureEntryProps = Omit<SortableLayerEntryProps, "dragAriaLabel"> & {
    captureName: string;
};

export function SortableCaptureEntry({ captureName, ...props }: SortableCaptureEntryProps) {
    const { t } = useTranslation();
    return (
        <SortableLayerEntry
            {...props}
            dragAriaLabel={t("mapCapture.dragToReorder", { name: captureName })}
        />
    );
}
