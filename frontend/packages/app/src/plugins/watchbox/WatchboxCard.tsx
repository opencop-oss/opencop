// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, Icon, IconButton, Stack, Text, VisuallyHidden } from "@chakra-ui/react";
import { DeleteIconButton, OcSwitch, PanelCard, type PanelCardProps } from "@opencop/ui";
import { LuBell, LuBellOff } from "react-icons/lu";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { Watchbox, WatchboxAlertingStatus } from "./watchbox.model";

/** Spelled out rather than interpolated: a template-literal key is invisible to the extractor. */
const statusKey = {
    ACTIVE: "watchbox:statuses.ACTIVE",
    DEGRADED: "watchbox:statuses.DEGRADED",
    FAILED: "watchbox:statuses.FAILED",
    DISABLED: "watchbox:statuses.DISABLED",
} as const satisfies Record<WatchboxAlertingStatus, string>;

// ACTIVE is only rendered for read-only viewers (see showStatusLabel below), but the map stays
// exhaustive so a new WatchboxAlertingStatus can't be added without TypeScript flagging a
// missing color here.
const statusTextColor = {
    ACTIVE: "fg.muted",
    DEGRADED: "type.warning",
    FAILED: "type.error",
    DISABLED: "fg.muted",
} as const satisfies Record<WatchboxAlertingStatus, string>;

/** The row's status dot; decorative, since the status text or the switch carries the state. */
const statusDotColor = {
    ACTIVE: "type.success",
    DEGRADED: "type.warning",
    FAILED: "type.error",
    DISABLED: "fg.muted",
} as const satisfies Record<WatchboxAlertingStatus, string>;

export type WatchboxCardProps = {
    watchbox: Watchbox;
    onDeleteClick: () => void;
    onToggleEnabled: (enabled: boolean) => void;
    /** Whether this user has muted alert toasts for this watchbox — a personal
     *  preference, independent of server-side capabilities. */
    isMuted: boolean;
    onToggleMuted: (muted: boolean) => void;
    togglePending?: boolean;
    /** Opens this watchbox's detail view. */
    open: () => void;
} & Omit<
    PanelCardProps,
    // The card fills these itself; a caller can't replace them.
    | "title"
    | "open"
    | "onActivate"
    | "activateLabel"
    | "icon"
    | "meta"
    | "titleTooltip"
    | "buttons"
    | "actions"
>;

export function WatchboxCard({
    watchbox,
    onDeleteClick,
    onToggleEnabled,
    isMuted,
    onToggleMuted,
    togglePending = false,
    open,
    ...rest
}: WatchboxCardProps) {
    const { t } = useTranslation();
    const switchRef = useRef<HTMLInputElement>(null);
    const wasTogglePendingRef = useRef(togglePending);
    useEffect(() => {
        // Chromium blurs a focused control as soon as it becomes disabled. This switch survives
        // the patch, so restore focus to the control the user activated when the request settles.
        if (wasTogglePendingRef.current && !togglePending) switchRef.current?.focus();
        wasTogglePendingRef.current = togglePending;
    }, [togglePending]);
    const canPatch = watchbox.capabilities?.canPatch ?? false;
    // The switch already says active/disabled by its position, so those labels would just repeat
    // it when canPatch. Without the switch, the label is the only visible status indicator;
    // DEGRADED/FAILED are operational-health states the switch can't express, so they always show.
    const showStatusLabel =
        !canPatch ||
        (watchbox.alertingStatus !== "ACTIVE" && watchbox.alertingStatus !== "DISABLED");
    // Preserve the status context main added to the detail opener without duplicating visible
    // labels beside the switch. Static rows expose the same information in their accessible name.
    const openLabel = canPatch
        ? undefined
        : [
              watchbox.name,
              t(watchbox.enabled ? "watchbox:enabled" : "watchbox:disabled"),
              t(statusKey[watchbox.alertingStatus]),
          ].join(" ");
    const muteLabel = t(isMuted ? "watchbox:unmute" : "watchbox:mute");

    // The row is one line: status and muted stay visible inline; the rest moves to the tooltip.
    const meta = (showStatusLabel || isMuted) && (
        <>
            {showStatusLabel && (
                <Text as="span" color={statusTextColor[watchbox.alertingStatus]}>
                    {t(statusKey[watchbox.alertingStatus])}
                </Text>
            )}
            {isMuted && (
                <Text as="span" color="inherit" ml={showStatusLabel ? "1.5" : undefined}>
                    <Icon
                        as={LuBellOff}
                        aria-hidden
                        focusable={false}
                        boxSize="3"
                        verticalAlign="-0.125em"
                    />
                    <VisuallyHidden>{t("watchbox:muted")}</VisuallyHidden>
                </Text>
            )}
        </>
    );
    const tooltipDetail = [
        t(statusKey[watchbox.alertingStatus]),
        isMuted && t("watchbox:muted"),
        t("watchbox:conditionCount", { count: watchbox.filter.predicates.length }),
    ]
        .filter(Boolean)
        .join(" · ");
    const titleTooltip = (
        <Stack gap="0.5" maxW="64">
            <Text fontWeight="600">{watchbox.name}</Text>
            <Text>{tooltipDetail}</Text>
            {watchbox.description && <Text>{watchbox.description}</Text>}
        </Stack>
    );

    return (
        <PanelCard
            title={watchbox.name}
            onActivate={open}
            activateLabel={openLabel}
            icon={
                <Box
                    aria-hidden
                    boxSize="1.5"
                    borderRadius="full"
                    bg={statusDotColor[watchbox.alertingStatus]}
                />
            }
            meta={meta}
            titleTooltip={titleTooltip}
            // Mute is a personal, client-only preference, so it is always offered even when
            // Delete is hidden. Three actions or fewer stay inline; there is no "…" menu.
            buttons={
                <>
                    <IconButton
                        size="panelIcon"
                        variant="toolbar"
                        aria-label={muteLabel}
                        onClick={() => onToggleMuted(!isMuted)}
                    >
                        {isMuted ? <LuBell size={13} /> : <LuBellOff size={13} />}
                    </IconButton>
                    {watchbox.capabilities?.canDelete && (
                        <DeleteIconButton label={t("watchbox:delete")} onClick={onDeleteClick} />
                    )}
                </>
            }
            actions={
                canPatch && (
                    <OcSwitch
                        ref={switchRef}
                        checked={watchbox.enabled}
                        label={t("watchbox:toggle", { name: watchbox.name })}
                        onCheckedChange={onToggleEnabled}
                        disabled={togglePending}
                        variant="row"
                    />
                )
            }
            {...rest}
        />
    );
}
