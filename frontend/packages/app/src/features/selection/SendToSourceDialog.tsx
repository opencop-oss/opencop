// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { Dialog, Field, Text, VisuallyHidden } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { MyDataSource } from "@opencop/api";
import { BaseDialog, DialogActions, OcDialogHeader, OcCombobox } from "@opencop/ui";

interface SendToSourceDialogProps {
    open: boolean;
    onClose: () => void;
    /** Data sources the user may send to. */
    targetSources: readonly MyDataSource[];
    /** How many checked elements the send covers, as of when the dialog opened. */
    count: number;
    /**
     * How many of those came from each source (keyed by `Element.source`), as of when the dialog
     * opened. Sending an element back to the source it came from is allowed but warned about.
     */
    countBySource: Readonly<Record<string, number>>;
    /**
     * Why the send is no longer allowed, when permissions change while the dialog is open.
     * Disables Confirm and is shown in the dialog, so a confirm that would do nothing can't be
     * pressed.
     */
    disabledReason?: string;
    isSending: boolean;
    onConfirm: (target: MyDataSource) => void;
    /** Element to focus after the dialog closes. Falls back to the opening control. */
    finalFocusEl?: () => HTMLElement | null;
}

/**
 * Picks the data source the checked elements are sent to, and confirms the send. The chosen
 * source is local state and is reset only when the component remounts.
 */
export function SendToSourceDialog({
    open,
    onClose,
    targetSources,
    count,
    countBySource,
    disabledReason,
    isSending,
    onConfirm,
    finalFocusEl,
}: SendToSourceDialogProps) {
    const { t } = useTranslation();
    const [targetId, setTargetId] = useState("");

    const options = targetSources.map((source) => ({
        label: source.serverName,
        value: source.serverId,
    }));
    // Looked up in the live list, so a source the user lost access to while the dialog was open
    // stops being a valid choice instead of being sent to.
    const target = targetSources.find((source) => source.serverId === targetId);
    // Send is disabled for this, so say why rather than greying out silently.
    const unavailableReason =
        targetId !== "" && !target ? t("selectionPanel.sendChosenSourceUnavailable") : undefined;
    const blockReason = disabledReason ?? unavailableReason;
    const sameSourceCount = target ? (countBySource[target.serverId] ?? 0) : 0;
    const sameSourceNote =
        target && sameSourceCount > 0
            ? t("selectionPanel.sendDialogSameSourceNote", {
                  count: sameSourceCount,
                  source: target.serverName,
              })
            : "";

    const handleClose = () => {
        if (isSending) return;
        onClose();
    };

    return (
        <BaseDialog
            open={open}
            onClose={handleClose}
            variant="admin"
            size="sm"
            finalFocusEl={finalFocusEl}
        >
            <OcDialogHeader title={t("selectionPanel.sendDialogTitle")} />

            <Dialog.Body>
                <Text>{t("selectionPanel.sendDialogMessage", { count })}</Text>
                <Text mt={2} fontSize="sm" color="fg.muted">
                    {t("selectionPanel.sendDialogFormatNote")}
                </Text>
                {/* Always mounted: a live region only reliably announces a change inside a node that
                    is already in the DOM, and the visible notes mount with their text in place.
                    Picking a destination or losing permission otherwise disables Confirm or adds a
                    warning silently. */}
                <VisuallyHidden role="status">{blockReason ?? sameSourceNote}</VisuallyHidden>
                {blockReason !== undefined && (
                    <Text mt={2} fontSize="sm" color="fg.error">
                        {blockReason}
                    </Text>
                )}
                <Field.Root mt={4}>
                    <Field.Label>{t("selectionPanel.sendTargetLabel")}</Field.Label>
                    <OcCombobox
                        items={options}
                        value={targetId}
                        onValueChange={(value) => setTargetId(Array.isArray(value) ? "" : value)}
                        placeholder={t("selectionPanel.sendTargetPlaceholder")}
                        emptyMessage={t("common:noResults")}
                        disabled={isSending}
                    />
                </Field.Root>
                {sameSourceNote && (
                    <Text mt={2} fontSize="sm" color="fg.warning">
                        {sameSourceNote}
                    </Text>
                )}
            </Dialog.Body>

            <DialogActions
                onClose={handleClose}
                closeDisabled={isSending}
                onAction={() => target && onConfirm(target)}
                actionLabel={t("selectionPanel.sendConfirm")}
                loading={isSending}
                loadingText={t("selectionPanel.sendConfirm")}
                disabled={!target || count === 0 || blockReason !== undefined}
            />
        </BaseDialog>
    );
}
