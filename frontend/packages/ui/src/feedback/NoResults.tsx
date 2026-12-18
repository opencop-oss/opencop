// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, type TextProps } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { PanelHint } from "./PanelHint.tsx";

export interface NoResultsProps extends TextProps {
    /** The search left nothing to show. */
    show: boolean;
}

/**
 * "No results" under a searched list. The status region stays mounted while the text comes and
 * goes, so screen readers announce it when a search empties the list.
 */
export function NoResults({ show, ...textProps }: NoResultsProps) {
    const { t } = useTranslation();
    return (
        <Box role="status" w="full">
            {show && <PanelHint {...textProps}>{t("common:noResults")}</PanelHint>}
        </Box>
    );
}
