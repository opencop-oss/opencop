// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Flex, Text, Circle, Icon, VStack } from "@chakra-ui/react";
import { FaHistory, FaMapMarkerAlt, FaPaintBrush, FaPlus, FaEdit } from "react-icons/fa";
import type { IconType } from "react-icons";
import { useTranslation } from "react-i18next";
import { formatRelativeTime } from "~/date.util";
import { useUserTimezone } from "~/features/preferences/use-user-timezone.hook";
import { formatKey, type HistoryEntry } from "./history.util";
import { ChangeValue } from "./ChangeValue";

const ACTION_CONFIG: Record<string, { icon: IconType; bgColor: string }> = {
    created: { icon: FaPlus, bgColor: "event.created" },
    moved: { icon: FaMapMarkerAlt, bgColor: "event.moved" },
    styled: { icon: FaPaintBrush, bgColor: "event.styled" },
    edited: { icon: FaEdit, bgColor: "event.edited" },
    default: { icon: FaHistory, bgColor: "event" },
};

const getActionConfig = (action: string) => ACTION_CONFIG[action] || ACTION_CONFIG.default;

export function HistoryEntryCard({ entry, isLast }: { entry: HistoryEntry; isLast: boolean }) {
    const { t } = useTranslation();
    const timezone = useUserTimezone();
    const actionConfig = getActionConfig(entry.action);

    return (
        <Flex gap={2} px="1">
            <VStack align="center" justify="center" width="16px" flexShrink={0} gap="1">
                <Circle
                    bg={actionConfig.bgColor}
                    flexShrink={0}
                    alignItems="center"
                    justifyContent="center"
                    w="14px"
                    h="14px"
                >
                    <Icon as={actionConfig.icon} color="white" boxSize="8px" />
                </Circle>
                {!isLast && <Flex width="2px" flex={1} bg="whiteAlpha.200" minHeight="12px" />}
            </VStack>

            <VStack gap="0" pb={isLast ? 0 : 2} flex={1} align="stretch" minW={0}>
                <Flex justify="space-between" align="baseline">
                    <Text fontSize="xs" fontWeight={600}>
                        {entry.description}
                    </Text>
                    <Text fontSize="2xs" color="fg.muted" flexShrink={0} ml={2}>
                        {formatRelativeTime(new Date(entry.timestamp), timezone)}
                    </Text>
                </Flex>
                <Text fontSize="2xs" color="fg.muted">
                    {t("timeline.by", { author: entry.author })}
                </Text>

                {entry.changes && Object.keys(entry.changes).length > 0 && (
                    <VStack
                        gap="1"
                        mt={1}
                        px={2}
                        py={1.5}
                        bg="glass.subtle"
                        borderRadius="sm"
                        align="stretch"
                    >
                        {Object.entries(entry.changes).map(([key, change]) => (
                            <VStack key={key} gap="0.5" align="stretch">
                                <Text fontSize="2xs" color="fg.muted" fontWeight={600}>
                                    {formatKey(key)}
                                </Text>
                                <Flex align="center" gap={1.5} flexWrap="wrap" fontSize="xs">
                                    <ChangeValue value={change.old} />
                                    <Text opacity={0.4}>→</Text>
                                    <ChangeValue value={change.new} />
                                </Flex>
                            </VStack>
                        ))}
                    </VStack>
                )}
            </VStack>
        </Flex>
    );
}
