// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Flex, Text, Box, VStack, VisuallyHidden } from "@chakra-ui/react";
import {
    FaBell,
    FaCheckDouble,
    FaSquare,
    FaLayerGroup,
    FaEnvelope,
    FaEnvelopeOpen,
} from "react-icons/fa";
import {
    useDropNotifications,
    type MapPing,
} from "~/features/notifications/DropNotificationsContext";
import {
    OcIconButton,
    scrollbarStyles,
    PanelHeader,
    PanelCard,
    TacticalText,
    OcTooltip,
    NoResults,
} from "@opencop/ui";
import { useNotificationPreferencesStore } from "./notification-preferences.store";
import { Link } from "react-router";
import { NotificationType } from "@opencop/api";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useViewActions } from "../map/core/slices/view/view.hook";
import { useMap } from "react-map-gl/maplibre";
import { matchesSearch } from "@opencop/utils";

export function NotificationList() {
    const { t } = useTranslation();
    const mapRef = useMap();
    const { flyTo } = useViewActions();

    function handlePingClick(ping: MapPing | undefined): void {
        if (!ping || !mapRef.current?.getMap()) return;
        flyTo({
            pitch: ping.pitch,
            bearing: ping.bearing,
            zoom: ping.zoom,
            center: ping.center,
        });
    }

    const { dropNotifications, markAsRead, markAllAsRead, notificationRefs } =
        useDropNotifications();
    const showImmediately = useNotificationPreferencesStore((s) => s.showImmediately);
    const { toggleShowImmediately } = useNotificationPreferencesStore((s) => s.actions);
    const [search, setSearch] = useState("");
    const visibleNotifications = dropNotifications.filter(
        ({ title, message }) => matchesSearch(title, search) || matchesSearch(message, search),
    );

    const getTypeColor = (type: string) => {
        return `type.${type}` as const;
    };

    const formatTime = (timestamp: Date) => {
        const now = new Date();
        const diff = now.getTime() - timestamp.getTime();
        const minutes = Math.floor(diff / 60000);
        const hours = Math.floor(minutes / 60);
        const days = Math.floor(hours / 24);

        if (minutes < 1) return t("notifications.justNow");
        if (minutes < 60) return t("notifications.minutesAgo", { minutes });
        if (hours < 24) return t("notifications.hoursAgo", { hours });
        return t("notifications.daysAgo", { days });
    };

    return (
        <>
            <VStack gap="2" width="100%" align="stretch">
                <PanelHeader
                    title={t("notifications.title")}
                    search={{
                        value: search,
                        onChange: setSearch,
                        placeholder: t("notifications.searchPlaceholder"),
                    }}
                    actions={
                        <>
                            <OcTooltip content={t("notifications.showImmediately")}>
                                <OcIconButton
                                    onClick={toggleShowImmediately}
                                    aria-label={t("notifications.showImmediately")}
                                    color={showImmediately ? "active" : undefined}
                                    filter={
                                        showImmediately
                                            ? "drop-shadow(1px 1px 4px currentColor)"
                                            : undefined
                                    }
                                >
                                    <FaBell size={14} />
                                </OcIconButton>
                            </OcTooltip>
                            {dropNotifications.length > 0 && (
                                <OcTooltip content={t("notifications.markAllAsRead")}>
                                    <OcIconButton
                                        onClick={markAllAsRead}
                                        aria-label={t("notifications.markAllAsRead")}
                                    >
                                        <FaCheckDouble size={16} />
                                    </OcIconButton>
                                </OcTooltip>
                            )}
                        </>
                    }
                />

                <Flex
                    direction="column"
                    gap="1"
                    overflowY="auto"
                    flex="1"
                    minHeight="0"
                    css={scrollbarStyles}
                >
                    {dropNotifications.length === 0 ? (
                        <Flex
                            p="2"
                            direction="column"
                            alignItems="center"
                            justifyContent="space-between"
                            gap="1"
                        >
                            <Text fontSize="md" fontWeight="500">
                                {t("notifications.noNotifications")}
                            </Text>
                            <Text fontSize="sm">{t("notifications.allCaughtUp")}</Text>
                        </Flex>
                    ) : (
                        <>
                            <NoResults show={visibleNotifications.length === 0} />
                            {visibleNotifications.map((dropNotification) => (
                                <PanelCard
                                    key={dropNotification.id}
                                    ref={(el: HTMLDivElement | null) => {
                                        if (el) {
                                            notificationRefs.current.set(dropNotification.id, el);
                                        } else {
                                            notificationRefs.current.delete(dropNotification.id);
                                        }
                                    }}
                                    role="article"
                                    aria-label={
                                        !dropNotification.read
                                            ? t("notifications.unreadNotification")
                                            : t("notifications.readNotification")
                                    }
                                    title={dropNotification.title}
                                    titleContent={
                                        <Text
                                            as="span"
                                            fontWeight={!dropNotification.read ? "bold" : "normal"}
                                        >
                                            <VisuallyHidden>
                                                {!dropNotification.read
                                                    ? t("notifications.unread")
                                                    : t("notifications.read")}
                                            </VisuallyHidden>
                                            {dropNotification.title}
                                        </Text>
                                    }
                                    highlighted={!dropNotification.read}
                                    opacity={dropNotification.read ? 0.75 : 1}
                                    onActivate={() => markAsRead(dropNotification.id)}
                                    icon={
                                        <Box
                                            color={getTypeColor(dropNotification.type)}
                                            filter="drop-shadow(0px 0px 4px currentColor)"
                                        >
                                            <FaSquare size={6} />
                                        </Box>
                                    }
                                    actions={
                                        <Box
                                            color={dropNotification.read ? "fg.muted" : "active"}
                                            filter={
                                                dropNotification.read
                                                    ? undefined
                                                    : "drop-shadow(0px 0px 4px currentColor)"
                                            }
                                            aria-hidden="true"
                                        >
                                            {dropNotification.read ? (
                                                <FaEnvelopeOpen size={12} />
                                            ) : (
                                                <FaEnvelope size={12} />
                                            )}
                                        </Box>
                                    }
                                    description={
                                        <VStack align="stretch" gap="0.5">
                                            <Text
                                                fontSize="xs"
                                                fontFamily="body"
                                                color="bg.contrast"
                                            >
                                                {dropNotification.message}
                                            </Text>
                                            <Flex justify="space-between" align="center" gap="2">
                                                <TacticalText fontWeight="normal" color="fg.muted">
                                                    {formatTime(dropNotification.timestamp)}
                                                </TacticalText>
                                                {(dropNotification.notificationType ===
                                                    NotificationType.LAYER_ACCESS ||
                                                    dropNotification.notificationType ===
                                                        NotificationType.LAYER_SOURCE) && (
                                                    <Link
                                                        to="/layers"
                                                        style={{ textDecoration: "none" }}
                                                    >
                                                        <TacticalText
                                                            fontWeight="bold"
                                                            color="active"
                                                            _hover={{ textDecoration: "underline" }}
                                                            display="flex"
                                                            alignItems="center"
                                                            gap="1"
                                                        >
                                                            <FaLayerGroup size={10} />
                                                            {t("notifications.viewLayers")}
                                                        </TacticalText>
                                                    </Link>
                                                )}
                                            </Flex>
                                            {dropNotification.mapPing && (
                                                <TacticalText
                                                    as="button"
                                                    fontWeight="bold"
                                                    color="active"
                                                    textAlign="start"
                                                    cursor="pointer"
                                                    _hover={{ textDecoration: "underline" }}
                                                    onClick={() =>
                                                        handlePingClick(dropNotification.mapPing)
                                                    }
                                                >
                                                    {t("notifications.viewPing", {
                                                        lat: dropNotification.mapPing.center[0],
                                                        lon: dropNotification.mapPing.center[1],
                                                    })}{" "}
                                                    →
                                                </TacticalText>
                                            )}
                                        </VStack>
                                    }
                                />
                            ))}
                        </>
                    )}
                </Flex>
            </VStack>
        </>
    );
}
