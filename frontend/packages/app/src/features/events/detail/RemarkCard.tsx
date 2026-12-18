// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, Editable, HStack, IconButton, Text, useEditable } from "@chakra-ui/react";
import { DateTime } from "luxon";
import { DeleteIconButton } from "@opencop/ui";
import { useAuth } from "~/features/auth/AuthContext";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { eventMutations } from "../events.queries";
import { LuCheck, LuPencilLine, LuX } from "react-icons/lu";
import { useTranslation } from "react-i18next";
import type { Remark } from "@opencop/api";
import { useToast } from "~/features/notifications/use-toast.hook";
import { useEffect } from "react";
import { useUserTimezone } from "~/features/preferences/use-user-timezone.hook";

export function RemarkCard({ remark, sourceId }: { remark: Remark; sourceId: string }) {
    const { t } = useTranslation();
    const { user } = useAuth();
    const timezone = useUserTimezone();
    const client = useQueryClient();
    const { mutateAsync: updateRemark } = useMutation(
        eventMutations.remarks.update(client, sourceId, remark.objectId),
    );
    const { mutateAsync: deleteRemark } = useMutation(
        eventMutations.remarks.delete(client, sourceId, remark.objectId),
    );
    const editable = useEditable({ defaultValue: remark.content });
    const { showToast } = useToast();
    useEffect(() => {
        if (remark.content !== editable.value) editable.setValue(remark.content);
        // useEditable doesn't not memoize editable, so this will happen every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [remark]);

    const isAuthor = !!remark.contact && user?.user.id === remark.contact.userId;

    const onDelete = async () => {
        try {
            await deleteRemark({ id: remark.id });
            showToast({ type: "success", title: t("events.deleteRemarkSuccess") });
        } catch {
            showToast({ type: "error", title: t("events.deleteRemarkFailed") });
        }
    };

    return (
        <Box
            w="full"
            px="1.5"
            py="1"
            borderBottomWidth="1px"
            borderColor="border.muted"
            _hover={{ bg: "bg.interactive" }}
        >
            <Editable.Root
                value={editable.value}
                edit={editable.editing}
                disabled={!isAuthor}
                activationMode="none"
                onValueChange={(details) => editable.setValue(details.value)}
                onValueCommit={async (details) => {
                    try {
                        await updateRemark({ id: remark.id, content: details.value });
                        showToast({
                            type: "success",
                            title: t("events.editRemarkSuccess"),
                        });
                    } catch {
                        showToast({
                            type: "error",
                            title: t("events.editRemarkFailed"),
                        });
                    }
                }}
                display="flex"
                flexDir="column"
                gap="0.5"
            >
                <HStack w="full" align="center" justify="space-between" gap="2" minH="5">
                    <HStack gap="2" minW={0} align="baseline">
                        <Text fontSize="xs" fontWeight="600" color="bg.contrast" truncate>
                            {remark.contact?.username}
                        </Text>
                        <Text fontSize="2xs" color="fg.muted" flexShrink={0}>
                            {t(remark.updatedAt ? "events.editedAt" : "events.postedAt", {
                                time: DateTime.fromMillis(remark.updatedAt ?? remark.createdAt)
                                    .setZone(timezone)
                                    .toLocaleString(DateTime.DATETIME_SHORT),
                            })}
                        </Text>
                    </HStack>
                    {isAuthor && (
                        <Editable.Control display="flex" gap="0.5" flexShrink={0}>
                            {editable.editing ? (
                                <>
                                    <IconButton
                                        size="panelIcon"
                                        variant="toolbar"
                                        aria-label={t("common:cancel")}
                                        onClick={editable.cancel}
                                    >
                                        <LuX size={12} />
                                    </IconButton>
                                    <IconButton
                                        size="panelIcon"
                                        variant="toolbar"
                                        aria-label={t("common:save")}
                                        onClick={editable.submit}
                                    >
                                        <LuCheck size={12} />
                                    </IconButton>
                                </>
                            ) : (
                                <>
                                    <IconButton
                                        size="panelIcon"
                                        variant="toolbar"
                                        aria-label={t("common:edit")}
                                        onClick={editable.edit}
                                    >
                                        <LuPencilLine size={12} />
                                    </IconButton>
                                    <DeleteIconButton
                                        label={t("common:delete")}
                                        onClick={onDelete}
                                    />
                                </>
                            )}
                        </Editable.Control>
                    )}
                </HStack>
                <Editable.Preview
                    w="full"
                    p="0"
                    fontSize="xs"
                    color="fg"
                    whiteSpace="pre-wrap"
                    _hover={{ bg: "none" }}
                />
                <Editable.Textarea w="full" fontSize="xs" px="1.5" py="1" />
            </Editable.Root>
        </Box>
    );
}
