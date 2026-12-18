// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Circle, VisuallyHidden, type CircleProps } from "@chakra-ui/react";

export interface ActiveDotProps extends CircleProps {
    /** Text for screen readers, which can't see the dot. Omit where the state is named elsewhere. */
    label?: string;
}

/** The small accent dot marking something as on. */
export function ActiveDot({ label, ...props }: ActiveDotProps) {
    return (
        <>
            <Circle size="6px" bg="active" flexShrink={0} aria-hidden {...props} />
            {label && <VisuallyHidden>{label}</VisuallyHidden>}
        </>
    );
}
