// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Divider, OverflowContainer, OverflowPopover } from "@opencop/ui";
import { Fragment, type ReactElement, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
    slotKey,
    useToolbarClusters,
    type ToolbarSlot,
} from "~/features/contributions/toolbar-item-registry";
import { ToolbarSlotButton } from "./ToolbarSlotButton";
import { useToolButtonState } from "./use-tool-button-state.hook";

/**
 * The toolbar after its first separator, as `TOOLBAR_LAYOUT` resolves it: each cluster after a
 * divider, in the layout's order, with an overflow menu. The default layout has one, the draw
 * strip.
 */
export function ToolPicker(): ReactElement {
    const { t } = useTranslation();
    const {
        toolsDisabled,
        activeDrawId: activeToolId,
        isHistorical,
        handleToolClick,
    } = useToolButtonState();
    const [, ...clusters] = useToolbarClusters();

    function renderSlot(
        slot: ToolbarSlot,
        opts?: { compact?: boolean; onAfterSelect?: () => void },
    ): ReactNode {
        return (
            <ToolbarSlotButton
                key={slotKey(slot)}
                slot={slot}
                size={opts?.compact ? "xs" : undefined}
                activeToolId={activeToolId}
                disabled={toolsDisabled}
                historical={isHistorical}
                onSelect={(id) => {
                    handleToolClick(id);
                    opts?.onAfterSelect?.();
                }}
            />
        );
    }

    return (
        <>
            {clusters.map((slots) => (
                // A cluster after a separator is never empty: the layout drops a separator
                // with nothing after it.
                <Fragment key={slotKey(slots[0]!)}>
                    <Divider orientation="vertical" borderWidth="1px" height="1.5em" />
                    <OverflowContainer
                        items={slots}
                        renderItem={(slot) => renderSlot(slot)}
                        renderOverflow={(hidden) => (
                            <OverflowPopover
                                label={t("toolbar.moreTools", "More tools")}
                                renderItems={(close) =>
                                    hidden.map((slot) =>
                                        renderSlot(slot, { compact: true, onAfterSelect: close }),
                                    )
                                }
                            />
                        )}
                        gap="0"
                        alignItems="center"
                        flex="1"
                    />
                </Fragment>
            ))}
        </>
    );
}
