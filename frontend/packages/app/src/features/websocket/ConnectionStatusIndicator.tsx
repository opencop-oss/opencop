// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Status, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { OcTooltip } from "@opencop/ui";
import {
    INTEGRATION_UNAVAILABLE,
    type ConnectionState,
    type ConnectionStateReason,
} from "@opencop/api";

/** The status square's palette and tooltip per connection state. */
const STATUS_MAP = {
    CONNECTED: { palette: "green", tooltipKey: "connection.active" },
    CONNECTING: { palette: "orange", tooltipKey: "connection.connecting" },
    FAILED: { palette: "red", tooltipKey: "connection.failed" },
    DISCONNECTED: { palette: "red", tooltipKey: "connection.disconnected" },
    STOPPED: { palette: "red", tooltipKey: "connection.stopped" },
    NEW: { palette: "gray", tooltipKey: "connection.notStarted" },
} as const;

const DEFAULT_STATUS = {
    palette: "gray",
    tooltipKey: "connection.unknown",
} as const;

function getStatusInfo(state: ConnectionState) {
    if (state in STATUS_MAP) {
        return STATUS_MAP[state as keyof typeof STATUS_MAP];
    }
    return DEFAULT_STATUS;
}

/** Tooltips for the bounded reasons Core reports beside a `FAILED` state. */
const REASON_TOOLTIP_KEYS = {
    [INTEGRATION_UNAVAILABLE]: "connection.integrationUnavailable",
} as const;

interface ConnectionStatusIndicatorProps {
    state: ConnectionState;
    /** Why the state is `FAILED`, when Core reported a reason; replaces the generic tooltip. */
    reason?: ConnectionStateReason | null;
    /** Whether to show the status text label (default: true) */
    showLabel?: boolean;
    /** Font size for the label (default: "sm") */
    labelSize?: "xs" | "sm" | "md";
}

/**
 * A connection's state as the theme's status square (Chakra `Status`) in the state's colour,
 * then the state's name, with what the state means in a tooltip. The name takes the colour of
 * where it sits, so it reads like the text around it; the status colour lives only in the square.
 */
export function ConnectionStatusIndicator({
    state,
    reason,
    showLabel = true,
    labelSize = "sm",
}: ConnectionStatusIndicatorProps) {
    const { t } = useTranslation();
    const { palette, tooltipKey } = getStatusInfo(state);
    // Core sends a reason only beside FAILED; a stale reason must not relabel another state.
    const reasonKey =
        state === "FAILED" && reason && Object.hasOwn(REASON_TOOLTIP_KEYS, reason)
            ? REASON_TOOLTIP_KEYS[reason as keyof typeof REASON_TOOLTIP_KEYS]
            : undefined;

    return (
        <OcTooltip content={t(reasonKey ?? tooltipKey)}>
            <Status.Root colorPalette={palette} cursor="default">
                <Status.Indicator />
                {showLabel && (
                    <Text fontSize={labelSize} color="inherit">
                        {state || "UNKNOWN"}
                    </Text>
                )}
            </Status.Root>
        </OcTooltip>
    );
}
