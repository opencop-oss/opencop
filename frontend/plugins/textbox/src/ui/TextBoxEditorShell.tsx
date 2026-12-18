// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, IconButton, VStack } from "@chakra-ui/react";
import { COLLAPSED_PANEL_HEIGHT, Panel, PanelHeader, OcTooltip } from "@opencop/ui";
import { type ReactElement, type ReactNode, useCallback, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronDown, LuChevronRight } from "react-icons/lu";

interface TextBoxEditorShellProps {
    title: string;
    children: ReactNode;
}

/** Collapsible chrome. No auto-hide-on-leave: it holds a focused text field. */
export function TextBoxEditorShell({ title, children }: TextBoxEditorShellProps): ReactElement {
    const { t } = useTranslation();
    const [open, setOpen] = useState(true);
    const bodyId = useId();
    const toggle = useCallback(() => setOpen((previous) => !previous), []);
    const toggleLabel = open ? t("textbox:editorPanel.collapse") : t("textbox:editorPanel.expand");

    return (
        <Panel
            w="xs"
            h={open ? "auto" : COLLAPSED_PANEL_HEIGHT}
            alignSelf="start"
            overflow="hidden"
            pointerEvents="auto"
        >
            <Box flexShrink={0} p="1" cursor="pointer" onClick={toggle}>
                <PanelHeader
                    title={title}
                    actions={
                        <OcTooltip content={toggleLabel}>
                            <IconButton
                                aria-expanded={open}
                                aria-controls={bodyId}
                                aria-label={toggleLabel}
                                variant="toolbar"
                                size="panelIcon"
                                onClick={(event) => {
                                    event.stopPropagation();
                                    toggle();
                                }}
                            >
                                {open ? <LuChevronDown /> : <LuChevronRight />}
                            </IconButton>
                        </OcTooltip>
                    }
                />
            </Box>

            {open && (
                <VStack id={bodyId} align="stretch" w="full" gap="2" px="2.5" pt="1" pb="2.5">
                    {children}
                </VStack>
            )}
        </Panel>
    );
}
