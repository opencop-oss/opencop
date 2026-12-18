// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Flex } from "@chakra-ui/react";
import { PanelHeader } from "@opencop/ui";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { HiddenObjectGroupsNotice } from "~/features/filters/HiddenObjectGroupsNotice";

interface EventsListLayoutProps {
    /** The header's search line. */
    controls?: ReactNode;
    /** Lines under the header, one per child, such as tabs and a toolbar. */
    subheader?: ReactNode;
    children: ReactNode;
}

/** Shared list chrome for the default search list and lasso result list. */
export function EventsListLayout({ controls, subheader, children }: EventsListLayoutProps) {
    const { t } = useTranslation();

    return (
        <Flex direction="column" width="100%" height="100%" minH="0" gap="2">
            <PanelHeader title={t("selectionPanel.eventsList")} searchField={controls} />
            <HiddenObjectGroupsNotice />
            {subheader && (
                <Flex direction="column" gap="1" px="1" flexShrink={0}>
                    {subheader}
                </Flex>
            )}
            <Flex direction="column" flex="1" minH="0">
                {children}
            </Flex>
        </Flex>
    );
}
