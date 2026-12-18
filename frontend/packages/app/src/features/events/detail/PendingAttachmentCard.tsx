// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Center, HStack, IconButton, Spinner, Text, VStack } from "@chakra-ui/react";
import type { PendingFileAttachment } from "@opencop/api";
import { useTranslation } from "react-i18next";
import { FaTrash } from "react-icons/fa";
import { useState } from "react";
import { truncate } from "lodash";
import { ConfirmDialog } from "@opencop/ui";
import { formatBytes } from "~/format.util";
import { useAttachmentMutations } from "../use-attachment-mutations.hook";

const CONFIRM_LABEL_MAX_LENGTH = 60;

interface PendingAttachmentCardProps {
    attachment: PendingFileAttachment;
    sourceId: string;
    objectId: string;
    canDelete: boolean;
}

/** A file still on its way to storage: listed so everyone sees it coming, but not openable yet. */
export function PendingAttachmentCard({
    attachment,
    sourceId,
    objectId,
    canDelete,
}: PendingAttachmentCardProps) {
    const { t } = useTranslation();
    const [confirmOpen, setConfirmOpen] = useState(false);
    const { deleteAttachment } = useAttachmentMutations({ sourceId, objectId });
    const { originalFilename, sizeBytes } = attachment.record;

    return (
        <HStack
            gap="3"
            px="3"
            py="2.5"
            borderRadius="lg"
            border="1px dashed"
            borderColor="border.muted"
            bg="glass.subtle"
            width="full"
        >
            <Center flexShrink={0} boxSize="10" borderRadius="md" bg="bg.subtle">
                <Spinner size="sm" color="fg.muted" />
            </Center>
            <VStack align="start" flex={1} minW={0} gap="0.5">
                <Text fontSize="sm" fontWeight="medium" color="fg.muted" truncate maxW="full">
                    {originalFilename}
                </Text>
                <Text color="fg.muted" fontSize="xs">
                    {formatBytes(sizeBytes)} • {t("events.processing")}
                </Text>
                <Text color="fg.muted" fontSize="xs" opacity={0.8}>
                    {t("events.processingHint")}
                </Text>
            </VStack>
            {canDelete && (
                <>
                    <IconButton
                        size="xs"
                        variant="ghost"
                        color="fg.muted"
                        _hover={{ color: "red.fg" }}
                        aria-label={`${t("common:delete")} ${originalFilename}`}
                        onClick={() => setConfirmOpen(true)}
                    >
                        <FaTrash />
                    </IconButton>
                    <ConfirmDialog
                        open={confirmOpen}
                        onClose={() => setConfirmOpen(false)}
                        title={t("common:confirm")}
                        message={t("events.confirmDeleteAttachment", {
                            name: truncate(originalFilename, { length: CONFIRM_LABEL_MAX_LENGTH }),
                        })}
                        onConfirm={() => {
                            deleteAttachment(attachment.record.id);
                            setConfirmOpen(false);
                        }}
                    />
                </>
            )}
        </HStack>
    );
}
