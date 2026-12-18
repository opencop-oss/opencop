// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, Button, type ButtonProps } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FaPlus } from "react-icons/fa";
import { OcTooltip } from "@opencop/ui";
import { useToolSession } from "@opencop/tools";

export type WatchboxCreateButtonProps = Pick<
    ButtonProps,
    "size" | "variant" | "colorPalette" | "borderRadius" | "px" | "fontSize" | "color"
>;

/**
 * The one "start a watchbox draw" control. Reads the watchbox tool's scoped
 * session, which the watchbox panel's registration opens to it, so it
 * disables for the reasons a toolbar tool button does (historical mode,
 * another tool's edit, another tool's draft in flight) and reports the same
 * historical tooltip. It diverges from the toolbar's click rule in one
 * place: the toolbar disables a tool's own button once its draft is in
 * flight (switching tools must not abandon one — Escape does that), but this
 * is the dedicated cancel affordance for watchbox's own draw, so it stays
 * enabled and cancels it.
 */
export function WatchboxCreateButton(props: WatchboxCreateButtonProps) {
    const { t } = useTranslation();
    const session = useToolSession();
    const isDrawing = session.phase === "draw";
    const disabled = !isDrawing && session.activationBlocked !== null;
    const label = isDrawing ? t("watchbox:cancelDrawing") : t("watchbox:create");

    function handleClick() {
        if (isDrawing) {
            session.cancel();
            return;
        }
        if (disabled) return;
        session.activate();
    }

    const showHistoricalReason = session.activationBlocked === "historical" && !isDrawing;

    return (
        <OcTooltip
            content={t("watchbox:drawDisabledHistorical")}
            uppercase={false}
            disabled={!showHistoricalReason}
        >
            {/* A disabled button emits no pointer events, so the tooltip's own
                trigger would never fire for a keyboard user tabbing to it — the
                span is what the tab order and the tooltip actually attach to.
                Same shape as DrawerToolbarButton.tsx. */}
            <Box as="span" tabIndex={disabled ? 0 : -1} display="inline-flex">
                <Button {...props} onClick={handleClick} disabled={disabled}>
                    {!isDrawing && <FaPlus />}
                    {label}
                </Button>
            </Box>
        </OcTooltip>
    );
}
