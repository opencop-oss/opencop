// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, chakra, Collapsible, useSlotRecipe } from "@chakra-ui/react";
import { useState, type ReactElement, type ReactNode } from "react";
import { FaChevronDown } from "react-icons/fa";

export interface FieldSectionProps {
    title: string;
    /** Shown at the right of the heading while open. */
    aside?: ReactNode;
    defaultOpen?: boolean;
    /** Holds it open and its heading inert, as while its fields are being edited. */
    forceOpen?: boolean;
    children: ReactNode;
}

/**
 * A titled group of a drawer's fields, drawn by the theme's `fieldGroups` recipe: a chevron that
 * folds it and an uppercase heading, with no line under the heading, and the fields indented to
 * sit under the heading's text. `FieldGroups` lays out several from data.
 * The heading is an `h4`, under the drawer panel's `h3` title, so each group can be found by
 * heading navigation.
 */
export function FieldSection({
    title,
    aside,
    defaultOpen = true,
    forceOpen = false,
    children,
}: FieldSectionProps): ReactElement {
    const [open, setOpen] = useState(defaultOpen);
    const shown = forceOpen || open;
    const styles = useSlotRecipe({ key: "fieldGroups" })();
    return (
        <Collapsible.Root
            open={shown}
            onOpenChange={(details) => setOpen(details.open)}
            disabled={forceOpen}
        >
            <Box css={styles.header}>
                <chakra.h4 css={styles.heading}>
                    <Collapsible.Trigger
                        // zag marks a disabled trigger with `data-disabled` only.
                        aria-disabled={forceOpen || undefined}
                        css={styles.trigger}
                    >
                        <Collapsible.Indicator css={styles.indicator}>
                            <FaChevronDown aria-hidden />
                        </Collapsible.Indicator>
                        {title}
                    </Collapsible.Trigger>
                </chakra.h4>
                {shown && aside}
            </Box>
            <Collapsible.Content css={styles.content}>{children}</Collapsible.Content>
        </Collapsible.Root>
    );
}
