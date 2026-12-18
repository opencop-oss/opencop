// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box } from "@chakra-ui/react";
import { CrosshairIcon } from "@opencop/ui";
import type { ReactElement } from "react";

export function MapCrosshair(): ReactElement {
    return (
        <Box
            position="absolute"
            top="50%"
            left="50%"
            transform="translate(-50%, -50%)"
            pointerEvents="none"
            zIndex={2}
            color="white"
            opacity={0.9}
        >
            <CrosshairIcon size={24} strokeWidth={1} outlined />
        </Box>
    );
}
