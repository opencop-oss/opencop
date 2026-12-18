// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, Float } from "@chakra-ui/react";
import { OcTooltip } from "@opencop/ui";
import { useTranslation } from "react-i18next";
import { FaGlobe } from "react-icons/fa6";

/** A small globe on a row's icon marking something shared with everyone (global scope). */
export function GlobalScopeBadge() {
    const { t } = useTranslation();
    return (
        <Float placement="top-end" offsetX="0" offsetY="2px">
            <OcTooltip content={t("adminLayers.scopeGlobal")} uppercase={false}>
                <Box
                    as="span"
                    role="img"
                    aria-label={t("adminLayers.scopeGlobal")}
                    color="type.success"
                    display="inline-flex"
                    cursor="default"
                >
                    <FaGlobe size={9} aria-hidden />
                </Box>
            </OcTooltip>
        </Float>
    );
}
