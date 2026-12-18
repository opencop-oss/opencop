// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, Float } from "@chakra-ui/react";
import { OcTooltip } from "@opencop/ui";
import { useTranslation } from "react-i18next";
import { TbLockFilled } from "react-icons/tb";

/**
 * A small, solid blue lock on a row's icon marking a locked Object Group. The lock and colour are the
 * Private scope marker's (`ScopeIndicator`); the placement is `GlobalScopeBadge`'s.
 */
export function LockedBadge() {
    const { t } = useTranslation();
    return (
        <Float placement="top-end" offsetX="3px" offsetY="1px">
            <OcTooltip content={t("dataSources.objectGroups.locked")} uppercase={false}>
                <Box
                    as="span"
                    role="img"
                    aria-label={t("dataSources.objectGroups.locked")}
                    color="blue.500"
                    // Opaque backing so the icon beneath does not show through the lock.
                    bg="bg"
                    rounded="full"
                    p="1px"
                    display="inline-flex"
                    cursor="default"
                >
                    <TbLockFilled size={12} aria-hidden />
                </Box>
            </OcTooltip>
        </Float>
    );
}
