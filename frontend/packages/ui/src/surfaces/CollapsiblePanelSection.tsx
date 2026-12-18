// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    Box,
    Collapsible,
    useControllableState,
    type BoxProps,
    type CollapsibleRootProps,
} from "@chakra-ui/react";
import { useId, type ReactNode } from "react";
import { PanelSectionHeader } from "./PanelSectionHeader.tsx";

export interface CollapsiblePanelSectionProps extends Omit<
    CollapsibleRootProps,
    "title" | "open" | "defaultOpen" | "onOpenChange" | "children"
> {
    /** The section's name, shown upper-cased in the header band. */
    title: string;
    /** A count or short tag after the title. */
    meta?: ReactNode;
    /** Controls at the right of the header. */
    actions?: ReactNode;
    /** Drives the section from outside; omit to let it track its own state. */
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
    /** Props for the box around the content, such as its padding. */
    contentProps?: BoxProps;
    children: ReactNode;
}

/**
 * One collapsible section under a map-panel header band. Collapsing hides the content rather than
 * unmounting it, so form state inside survives.
 */
export function CollapsiblePanelSection({
    title,
    meta,
    actions,
    open: openProp,
    defaultOpen = true,
    onOpenChange,
    contentProps,
    children,
    ...rest
}: CollapsiblePanelSectionProps) {
    const contentId = useId();
    const [open, setOpen] = useControllableState({
        value: openProp,
        defaultValue: defaultOpen,
        onChange: onOpenChange,
    });

    return (
        <Collapsible.Root open={open} ids={{ content: contentId }} {...rest}>
            <PanelSectionHeader
                title={title}
                meta={meta}
                actions={actions}
                open={open}
                onToggle={() => setOpen(!open)}
                contentId={contentId}
            />
            <Collapsible.Content>
                <Box {...contentProps}>{children}</Box>
            </Collapsible.Content>
        </Collapsible.Root>
    );
}
