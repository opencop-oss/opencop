// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { HStack, NumberInput, Text } from "@chakra-ui/react";
import { OcSlider } from "./OcSlider.tsx";

function clampOpacity(opacity: number): number {
    return Math.min(100, Math.max(0, Math.round(opacity)));
}

export interface LayerOpacityControlProps {
    value: number;
    onChange: (value: number) => void;
    label: string;
    inputAriaLabel?: string;
    /** Dims and locks the control, e.g. while its layer is hidden and opacity has no effect. */
    disabled?: boolean;
}

/** A compact opacity row: label, a short slider, then the numeric value and "%". */
export function LayerOpacityControl({
    value,
    onChange,
    label,
    inputAriaLabel,
    disabled = false,
}: LayerOpacityControlProps) {
    const [draftOpacity, setDraftOpacity] = useState(String(value));
    const [focused, setFocused] = useState(false);

    const displayValue = focused ? draftOpacity : String(value);

    function handleFocus() {
        setFocused(true);
        setDraftOpacity(String(value));
    }

    function handleBlur() {
        setFocused(false);
        const parsed = Number(draftOpacity);
        if (!Number.isFinite(parsed)) {
            setDraftOpacity(String(value));
            return;
        }
        const next = clampOpacity(parsed);
        onChange(next);
        setDraftOpacity(String(next));
    }

    return (
        <HStack w="full" align="center" gap="2" opacity={disabled ? 0.5 : 1}>
            <Text fontSize="xs" fontWeight="500" color="fg.muted" minW="12" flexShrink={0}>
                {label}
            </Text>
            <OcSlider
                min={0}
                max={100}
                step={1}
                value={value}
                onChange={(v) => onChange(clampOpacity(v))}
                ariaLabel={inputAriaLabel ?? label}
                // Capped so the value sits beside the track instead of at the row's far end.
                rootProps={{ flex: "0 1 160px", minW: "16", h: "6", disabled }}
            />
            <HStack gap="1" flexShrink={0}>
                <NumberInput.Root
                    size="xs"
                    value={displayValue}
                    min={0}
                    max={100}
                    step={1}
                    w="12"
                    disabled={disabled}
                    onValueChange={(details) => {
                        setDraftOpacity(details.value);
                        if (Number.isFinite(details.valueAsNumber)) {
                            onChange(clampOpacity(details.valueAsNumber));
                        }
                    }}
                    onFocus={handleFocus}
                    onBlur={handleBlur}
                >
                    <NumberInput.Input
                        h="6"
                        textAlign="center"
                        fontSize="xs"
                        aria-label={inputAriaLabel ?? label}
                    />
                </NumberInput.Root>
                <Text fontSize="xs" color="fg.muted">
                    %
                </Text>
            </HStack>
        </HStack>
    );
}
