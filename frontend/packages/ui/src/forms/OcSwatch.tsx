// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    Box,
    ColorPicker,
    ColorPickerChannelSlider,
    HStack,
    parseColor,
    Portal,
    VStack,
    type ColorPickerRootProps,
} from "@chakra-ui/react";
import { type ReactElement } from "react";

const COLOR_PICKER_Z_INDEX = 9999;

/** The compact field: an underline only, like a `row`-size flushed `OcSelect`. */
const COMPACT_CONTROL_PROPS = {
    borderWidth: "0",
    borderBottomWidth: "1px",
    borderColor: "border",
    borderRadius: "0",
    px: "1",
    gap: "1.5",
} as const;

/** The compact swatch: no button-sized box, placed after the value. */
const COMPACT_TRIGGER_PROPS = { minW: "0", minH: "0", px: "0", order: 1 } as const;

export interface OcSwatchProps {
    defaultValue?: string;
    value?: string;
    onChange?: (color: string) => void;
    rootProps?: ColorPickerRootProps;
    alpha?: boolean;
    label?: string;
    /** The 24px underlined look of a `row`-size flushed `OcSelect`, for setting rows in dense panels. */
    compact?: boolean;
}

export function OcSwatch({
    value,
    defaultValue,
    onChange,
    compact = false,
    ...rest
}: OcSwatchProps): ReactElement {
    return (
        <ColorPicker.Root
            w="full"
            h={compact ? "6" : "10"}
            defaultValue={defaultValue ? parseColor(defaultValue) : undefined}
            value={value ? parseColor(value) : undefined}
            format="rgba"
            onValueChange={(e) => {
                if (onChange) onChange(e.value.toString("hexa"));
            }}
            gap="1"
            {...rest.rootProps}
        >
            <ColorPicker.Control {...(compact && COMPACT_CONTROL_PROPS)}>
                <ColorPicker.Trigger
                    aria-label={rest.label}
                    // Compact: a small swatch after the value, with no button-sized box around it.
                    {...(compact && COMPACT_TRIGGER_PROPS)}
                    css={{
                        "& .colorPicker__swatch": {
                            w: compact ? "3" : "4",
                            h: compact ? "3" : "4",
                            borderRadius: "sm",
                            border: "none",
                        },
                    }}
                />
                <ColorPicker.Input
                    w="full"
                    h="full"
                    fontSize={compact ? "sm" : undefined}
                    ps={compact ? "0" : undefined}
                    pe={compact ? "0" : undefined}
                    css={{ "&:focus, &:focus-visible": { outline: "none", boxShadow: "none" } }}
                />
            </ColorPicker.Control>
            <Portal>
                <Box position="relative" zIndex={COLOR_PICKER_Z_INDEX}>
                    <ColorPicker.Positioner>
                        <ColorPicker.Content>
                            <ColorPicker.Area />
                            <HStack>
                                <ColorPicker.EyeDropper size="sm" variant="outline" />
                                <VStack w="full">
                                    <ColorPickerChannelSlider w="full" channel="hue" />
                                    {rest.alpha && (
                                        <ColorPickerChannelSlider w="full" channel="alpha" />
                                    )}
                                </VStack>
                                <ColorPicker.ValueSwatch />
                            </HStack>
                            <ColorPicker.Input w="full" />
                        </ColorPicker.Content>
                    </ColorPicker.Positioner>
                </Box>
            </Portal>
        </ColorPicker.Root>
    );
}
