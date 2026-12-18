// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Alert } from "@chakra-ui/react";
import { EditorShell } from "@opencop/mil-std-core/editor";
import { useTranslation } from "react-i18next";
import { EditorKit } from "./EditorKit";

export interface ReadOnlyNoticeProps {
    /**
     * Why the element's code cannot be edited: `"not-found"` — a code outside this tool's
     * capability; `"legacy-2525c"` —
     * a MIL-STD-2525C code the tool draws but edits only as a 20-digit SIDC; `"not-in-catalog"`
     * — an SIDC the tool draws that its catalog does not hold, so it cannot edit it.
     */
    reason: "not-found" | "legacy-2525c" | "not-in-catalog";
}

const NOTICE_KEYS = {
    "not-found": "mil-symbols:symbolWizard.notFoundReadOnly",
    "legacy-2525c": "mil-symbols:symbolWizard.legacy2525cReadOnly",
    "not-in-catalog": "mil-symbols:symbolWizard.notInCatalogReadOnly",
} as const satisfies Record<ReadOnlyNoticeProps["reason"], string>;

/**
 * Shown in place of the SIDC editor when the element's code cannot be edited here.
 * Read-only by design: editing would overwrite a code the tool does not understand,
 * and the tool offers no repair.
 */
export function ReadOnlyNotice({ reason }: ReadOnlyNoticeProps) {
    const { t } = useTranslation();

    return (
        <EditorKit>
            <EditorShell title={t("mil-symbols:symbolWizard.symbolEditor")} showPreview={false}>
                <Alert.Root status="info" size="sm" w="full">
                    <Alert.Indicator />
                    <Alert.Content>
                        <Alert.Description fontSize="sm">
                            {t(NOTICE_KEYS[reason])}
                        </Alert.Description>
                    </Alert.Content>
                </Alert.Root>
            </EditorShell>
        </EditorKit>
    );
}
