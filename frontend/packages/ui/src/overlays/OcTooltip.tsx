// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Tooltip as ChakraTooltip, Portal } from "@chakra-ui/react";
import * as React from "react";

export interface OcTooltipProps extends ChakraTooltip.RootProps {
    portalled?: boolean;
    portalRef?: React.RefObject<HTMLElement>;
    content: React.ReactNode;
    contentProps?: ChakraTooltip.ContentProps;
    positionerProps?: React.ComponentProps<typeof ChakraTooltip.Positioner>;
    /** Renders the trigger alone, with no tooltip around it. */
    disabled?: boolean;
    /**
     * Keeps the tooltip around the trigger but never opens it. Unlike `disabled`, switching it
     * leaves the trigger mounted, so it can change while the trigger is hovered or focused.
     */
    inactive?: boolean;
    uppercase?: boolean;
}

export function OcTooltip({
    ref,
    children,
    disabled,
    inactive,
    portalled = true,
    content,
    contentProps,
    positionerProps,
    portalRef,
    openDelay = 300,
    uppercase = true,
    ...rest
}: OcTooltipProps & { ref?: React.Ref<HTMLDivElement> }) {
    if (disabled) return children;

    return (
        <ChakraTooltip.Root openDelay={openDelay} disabled={inactive} {...rest}>
            <ChakraTooltip.Trigger asChild>{children}</ChakraTooltip.Trigger>
            <Portal disabled={!portalled} container={portalRef}>
                <ChakraTooltip.Positioner zIndex={9999} {...positionerProps}>
                    <ChakraTooltip.Content
                        ref={ref}
                        bg="bg.glass"
                        fontWeight="bold"
                        backdropFilter="blur(4px)"
                        borderWidth="1px"
                        borderColor="border"
                        borderRadius="sm"
                        color="fg.muted"
                        {...contentProps}
                    >
                        {uppercase ? content?.toString().toUpperCase() : content}
                    </ChakraTooltip.Content>
                </ChakraTooltip.Positioner>
            </Portal>
        </ChakraTooltip.Root>
    );
}
