// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, Center, Image, type BoxProps } from "@chakra-ui/react";
import type { ReactElement } from "react";
import { useMilStdEditor } from "./MilStdEditorContext";

/**
 * A live preview of a code being edited, drawn by the plugin's own preview. It renders a code
 * the operator is still typing, so there is no element to look up.
 */
export function SIDCImage({
    sidc,
    alt = "",
    ...rest
}: {
    sidc: string;
    /** Text alternative; empty when a surrounding control already names the image. */
    alt?: string;
} & BoxProps): ReactElement {
    const src = useMilStdEditor().preview(sidc);
    return (
        <Box {...rest}>
            <Center bg={rest.bg} w="full" h="full" borderRadius="5%" p="5%">
                {src && <Image src={src} alt={alt} boxSize="full" objectFit="contain" />}
            </Center>
        </Box>
    );
}
