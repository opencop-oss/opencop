// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Text, type TextProps } from "@chakra-ui/react";

/** A muted note in a map panel: an empty state, a "no results", a prerequisite to set up first. */
export function PanelHint(props: TextProps) {
    return <Text fontSize="xs" color="fg.muted" px="1.5" py="1" {...props} />;
}
