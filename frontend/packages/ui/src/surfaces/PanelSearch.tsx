// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, HStack, type StackProps } from "@chakra-ui/react";
import type { ReactNode } from "react";
import { present } from "./slot.util.ts";
import { SearchInput } from "../data/SearchInput.tsx";

export interface PanelSearchProps {
    value: string;
    onChange: (value: string) => void;
    /** Also the field's accessible name, unless `label` gives one. */
    placeholder?: string;
    label?: string;
    maxLength?: number;
}

/**
 * A compact map-panel search field: small, and it grows only to a readable width rather than
 * across the whole row.
 */
export function PanelSearch({ value, onChange, placeholder, label, maxLength }: PanelSearchProps) {
    return (
        <Box w="52" maxW="full" minW="0" flexShrink={1}>
            <SearchInput
                value={value}
                onChange={onChange}
                placeholder={placeholder}
                label={label}
                maxLength={maxLength}
                size="xs"
                fill
            />
        </Box>
    );
}

export interface PanelSearchRowProps extends Omit<StackProps, "children"> {
    /** The search field: a `PanelSearch`, or a panel's own field. */
    field: ReactNode;
    /** Controls right beside the field, such as a Create or Sort button. */
    actions?: ReactNode;
}

/** A search field with its actions beside it: the search line of a panel header or a section. */
export function PanelSearchRow({ field, actions, ...rest }: PanelSearchRowProps) {
    return (
        <HStack gap="1.5" w="full" {...rest}>
            {field}
            {present(actions) && (
                <HStack gap="1" flexShrink={0}>
                    {actions}
                </HStack>
            )}
        </HStack>
    );
}
