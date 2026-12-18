// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Flex } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import {
    TbUsers,
    TbStack2,
    TbServer,
    TbPhoto,
    TbSpeakerphone,
    TbToggleRight,
    TbPlug,
    TbTransform,
    TbLicense,
} from "react-icons/tb";
import { Hub, HubCard } from "@opencop/ui";
import { BreadcrumbLayout } from "~/layouts/BreadcrumbLayout";
import { AdminBreadcrumbs } from "~/features/admin/AdminBreadcrumbs";
import { AdminBuildFooter } from "~/features/admin/AdminBuildFooter";
import { useLicenseDisplay } from "~/features/license/use-license-display.hook";
import { PluginsAttentionAlert } from "~/features/plugin-manager/PluginsAttentionAlert";

const cards = [
    { key: "users", titleKey: "adminNav.users" as const, icon: <TbUsers />, path: "/admin/users" },
    {
        key: "layers",
        titleKey: "adminNav.layers" as const,
        icon: <TbStack2 />,
        path: "/admin/layers",
    },
    {
        key: "data-sources",
        titleKey: "adminNav.dataSource" as const,
        icon: <TbServer />,
        path: "/admin/data-sources",
    },
    {
        key: "mappers",
        titleKey: "adminNav.mappers" as const,
        icon: <TbTransform />,
        path: "/admin/mappers",
    },
    {
        key: "imagery",
        titleKey: "adminNav.imagery" as const,
        icon: <TbPhoto />,
        path: "/admin/imagery",
    },
    {
        key: "banners",
        titleKey: "adminNav.banners" as const,
        icon: <TbSpeakerphone />,
        path: "/admin/banners",
    },
    {
        key: "runtime-features",
        titleKey: "adminNav.runtimeFeatures" as const,
        icon: <TbToggleRight />,
        path: "/admin/runtime-features",
    },
    {
        key: "plugins",
        titleKey: "adminNav.plugins" as const,
        icon: <TbPlug />,
        path: "/admin/plugins",
    },
];

/**
 * Shown only in builds with licensing. It looks the same in every license state: the build
 * footer's status line carries the state.
 */
const licenseCard = {
    key: "license",
    titleKey: "adminNav.license" as const,
    icon: <TbLicense />,
    path: "/admin/license",
};

export function AdminHubView() {
    return (
        <BreadcrumbLayout
            titleKey="adminPanel.title"
            defaultSubtitleKey="adminPanel.subtitleHub"
            componentName="AdminPanel"
            subNavigation={<AdminBreadcrumbs />}
        />
    );
}

export function AdminHubCards() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const licenseDisplay = useLicenseDisplay();
    const visibleCards = licenseDisplay.kind === "hidden" ? cards : [...cards, licenseCard];

    return (
        // A flex column, so the build footer's `mt="auto"` keeps it at the bottom of the viewport.
        <Flex direction="column" flex="1" minH="0" overflowY="auto" mx={-1} px={1} pb={4}>
            <PluginsAttentionAlert />
            <Hub>
                {visibleCards.map(({ key, titleKey, icon, path }) => (
                    <HubCard
                        key={key}
                        title={t(titleKey)}
                        icon={icon}
                        onClick={() => navigate(path)}
                    />
                ))}
            </Hub>
            <AdminBuildFooter />
        </Flex>
    );
}
