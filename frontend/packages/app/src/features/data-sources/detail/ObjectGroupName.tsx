// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Text } from "@chakra-ui/react";
import type { ReactElement } from "react";

interface ObjectGroupNameProps {
    name: string;
}

/**
 * A group's name, isolated from the text around it. Names are not unique and may contain
 * bidirectional-text characters (an override can reorder what follows it), so the name sits
 * in its own `<bdi>` and the neighbouring label, marker and count stay where they are.
 * A long name wraps rather than truncates, so the whole of it stays readable from the keyboard.
 * It takes the colour of the row it sits in: the theme gives every `Text` its own colour, which
 * would otherwise hide a row set muted.
 */
export function ObjectGroupName({ name }: ObjectGroupNameProps): ReactElement {
    return (
        <Text as="span" minW={0} overflowWrap="anywhere" color="inherit">
            <bdi>{name}</bdi>
        </Text>
    );
}
