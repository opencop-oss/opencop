// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Field, IconButton, Text } from "@chakra-ui/react";
import { useState, type ReactElement } from "react";
import { LuCircleAlert } from "react-icons/lu";
import { OcTooltip } from "../overlays/OcTooltip.tsx";

/**
 * A field's validation message as a red icon after its label, showing the message in a tooltip on
 * hover, focus or click. The message is also the field's error text for screen readers, so inside
 * a `Field.Root` the control is described by it; `linked` is false outside one.
 */
export function PanelFieldError({
    message,
    linked,
}: {
    message: string;
    linked: boolean;
}): ReactElement {
    const [open, setOpen] = useState(false);

    return (
        <>
            <OcTooltip
                content={message}
                uppercase={false}
                open={open}
                onOpenChange={(e) => setOpen(e.open)}
                closeOnClick={false}
                contentProps={{ color: "fg.error" }}
            >
                <IconButton
                    aria-label={message}
                    variant="plain"
                    size="2xs"
                    minW="4"
                    h="4"
                    flexShrink={0}
                    color="fg.error"
                    onClick={(e) => {
                        // A click inside a label or a clickable row must not also activate it.
                        e.preventDefault();
                        e.stopPropagation();
                        setOpen((was) => !was);
                    }}
                >
                    <LuCircleAlert />
                </IconButton>
            </OcTooltip>
            {linked ? (
                <Field.ErrorText srOnly>{message}</Field.ErrorText>
            ) : (
                <Text srOnly>{message}</Text>
            )}
        </>
    );
}
