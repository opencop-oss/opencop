// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, VStack } from "@chakra-ui/react";
import { PanelField, Section, type PanelFieldProps } from "@opencop/ui";
import type { ReactElement, ReactNode } from "react";

/**
 * A titled section of a MIL-STD editor. In the editor panel it is a collapsible header band, its
 * rows inset like the other map-panel forms'. Other tool editors compose `Section` directly.
 */
export function EditorSection({
    heading,
    children,
}: {
    heading: string;
    children: ReactNode;
}): ReactElement {
    return (
        <Section heading={heading}>
            <VStack w="full" align="stretch" gap="2" px="1.5">
                {children}
            </VStack>
        </Section>
    );
}

/**
 * A MIL-STD editor row: a label beside its control, the control in the form's wide column, as in
 * the map-panel forms. Other tool editors compose `PanelField` directly.
 */
export function EditorField({
    children,
    ...rest
}: Omit<PanelFieldProps, "controlWidth" | "inset">): ReactElement {
    return (
        <PanelField controlWidth="wide" inset={false} {...rest}>
            <Box w="full" minW="0">
                {children}
            </Box>
        </PanelField>
    );
}
