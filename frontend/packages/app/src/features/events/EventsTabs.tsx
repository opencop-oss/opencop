// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, Tabs } from "@chakra-ui/react";
import { OcTooltip } from "@opencop/ui";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { IoMdText } from "react-icons/io";
import { MdOutlineAccessTimeFilled, MdPermMedia } from "react-icons/md";
import { RiInformationFill } from "react-icons/ri";
import type { EventsTab } from "./events-tab.util";

interface TabDef {
    id: EventsTab;
    labelKey: "events.info" | "events.media" | "events.remarks" | "events.history";
    icon: ReactNode;
}

const TABS: TabDef[] = [
    { id: "information", labelKey: "events.info", icon: <RiInformationFill /> },
    { id: "media", labelKey: "events.media", icon: <MdPermMedia /> },
    { id: "remarks", labelKey: "events.remarks", icon: <IoMdText /> },
    { id: "history", labelKey: "events.history", icon: <MdOutlineAccessTimeFilled /> },
];

/**
 * The event detail's icon-only tab strip, drawn on the header's bottom rule like browser tabs:
 * each unselected tab carries its piece of the rule, and the selected one is outlined on three
 * sides and open at the bottom into the content. Each trigger is named by its tab and shows that
 * name on hover. Must render inside the `Tabs.Root` that owns the selected tab.
 */
export function EventsTabs() {
    const { t } = useTranslation();

    return (
        <Tabs.List
            aria-label={t("events.detailTabs")}
            gap="0"
            // Chakra's list is at least `--tabs-height` tall, which lifted the tabs off the rule.
            minH="0"
            alignItems="flex-end"
            borderBottomWidth="0"
            pointerEvents="auto"
        >
            {TABS.map((tab) => (
                // OcTooltip on a wrapper: its trigger id would replace the tab's, which Ark navigates by.
                <OcTooltip key={tab.id} content={t(tab.labelKey)}>
                    <Box as="span" display="inline-flex">
                        <Tabs.Trigger
                            value={tab.id}
                            aria-label={t(tab.labelKey)}
                            h="6"
                            w="8"
                            minW="8"
                            bg="transparent"
                            px="0"
                            justifyContent="center"
                            fontSize="sm"
                            color="fg.muted"
                            borderWidth="1px"
                            borderColor="transparent"
                            borderBottomColor="border.muted"
                            borderTopRadius="sm"
                            borderBottomRadius="0"
                            _hover={{ color: "active" }}
                            _selected={{
                                color: "active",
                                borderColor: "border.muted",
                                borderBottomColor: "transparent",
                            }}
                        >
                            {tab.icon}
                        </Tabs.Trigger>
                    </Box>
                </OcTooltip>
            ))}
        </Tabs.List>
    );
}
