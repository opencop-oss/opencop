// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, Button, Textarea, VStack } from "@chakra-ui/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { OcTooltip } from "@opencop/ui";
import { useToast } from "~/features/notifications/use-toast.hook";

export function CreateRemark({
    addRemark,
}: {
    addRemark: ({ content }: { content: string }) => void;
}) {
    const { t } = useTranslation();
    const { showToast } = useToast();
    const [text, setText] = useState("");

    return (
        <VStack align="end" w="full" gap="1" px="1.5" pt="1">
            <Textarea
                size="panel"
                fontSize="xs"
                rows={2}
                borderRadius="sm"
                placeholder={t("events.addRemarkPlaceholder")}
                minLength={1}
                value={text}
                onChange={(v) => setText(v.currentTarget.value)}
            />
            <OcTooltip
                content={t("events.addRemarkDisabledTooltip", {
                    defaultValue: "enter text to add a remark",
                })}
                disabled={text.length > 0}
            >
                <Box as="span" display="inline-block">
                    <Button
                        size="panel"
                        variant="solid"
                        colorPalette="brand"
                        onClick={async () => {
                            try {
                                await addRemark({ content: text });
                                showToast({
                                    type: "success",
                                    title: t("events.addRemarkPosted"),
                                });
                            } catch {
                                showToast({
                                    type: "error",
                                    title: t("events.addRemarkFailed"),
                                });
                            }
                            setText("");
                        }}
                        w="fit-content"
                        disabled={text.length === 0}
                    >
                        {t("events.addRemark")}
                    </Button>
                </Box>
            </OcTooltip>
        </VStack>
    );
}
