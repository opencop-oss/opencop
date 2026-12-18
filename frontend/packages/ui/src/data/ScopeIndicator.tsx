// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Flex, Text, VisuallyHidden } from "@chakra-ui/react";
import { FaGlobe } from "react-icons/fa6";
import { TbLock } from "react-icons/tb";
import { OcTooltip } from "../overlays/OcTooltip.tsx";
import { useTranslation } from "react-i18next";

/**
 * Who can see a resource, such as a layer or a map tile: everyone (`GLOBAL`) or only its
 * owner (`PRIVATE`). The api's scope unions are the same; restated because `@opencop/ui`
 * cannot import the data plane.
 */
export type ScopeIndicatorScope = "PRIVATE" | "GLOBAL";

export interface ScopeIndicatorProps {
    scope: ScopeIndicatorScope;
    iconOnly?: boolean;
    iconSize?: number;
}

/**
 * Renders an access scope as an icon + label using the app's color palette tokens —
 * globe for GLOBAL, lock for PRIVATE.
 * Pass `iconOnly` to render just the GLOBAL globe (nothing for other scopes) with a
 * hover tooltip. A tooltip only exposes its text while hovered or focused, so the
 * globe also carries a visually hidden scope label: the scope stays in the accessible
 * name of whatever contains the icon, including rows that never take focus.
 * Pass `iconSize` to override the icon size in `iconOnly` mode (default 14).
 */
export function ScopeIndicator({ scope, iconOnly, iconSize = 14 }: ScopeIndicatorProps) {
    const { t } = useTranslation();
    const isGlobal = scope === "GLOBAL";

    if (iconOnly) {
        if (!isGlobal) return null;
        return (
            <OcTooltip content={t("ui:scope.global", "Global")} uppercase={false}>
                <Flex
                    as="span"
                    color="type.success"
                    display="inline-flex"
                    alignItems="center"
                    cursor="default"
                >
                    <FaGlobe size={iconSize} />
                    <VisuallyHidden>{t("ui:scope.global", "Global")}</VisuallyHidden>
                </Flex>
            </OcTooltip>
        );
    }

    const icon = (
        <Flex
            as="span"
            color={isGlobal ? "type.success" : "blue.500"}
            display="inline-flex"
            alignItems="center"
        >
            {isGlobal ? <FaGlobe size={11} /> : <TbLock size={11} />}
        </Flex>
    );

    return (
        <Flex as="span" align="center" gap="3px" display="inline-flex">
            {icon}
            {/* Takes the colour of where it sits (a drawer's value, a table's cell); the theme's
                `text` recipe would otherwise force the foreground colour. */}
            <Text as="span" fontSize="sm" color="inherit">
                {isGlobal ? t("ui:scope.global", "Global") : t("ui:scope.private", "Private")}
            </Text>
        </Flex>
    );
}
