// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, Field, Flex, Text, useFieldContext, type FlexProps } from "@chakra-ui/react";
import type { ReactNode } from "react";
import { InfoTooltip } from "./InfoTooltip.tsx";
import { PanelFieldError } from "./PanelFieldError.tsx";
import { PANEL_FIELD_INSET, panelLabelProps } from "./panel-field.const.ts";

/** Control cell widths, so the controls in a form line up down the column. */
const CONTROL_WIDTHS = { wide: "56", narrow: "36" } as const;

export interface PanelFieldProps extends Omit<FlexProps, "children" | "inset"> {
    /** The setting's visible name; it also names the control (see `field`). */
    label: string;
    /** Explanation shown in a tooltip on an info icon beside the label. */
    info?: string;
    /** The info icon's accessible name. Defaults to `label`. */
    infoLabel?: string;
    /** Inline detail at the label line's end when stacked, such as a slider's current value. */
    labelEnd?: ReactNode;
    /**
     * The control's validation message, shown by a red icon after the label on hover, focus or
     * click. Marks the row's own field invalid.
     */
    error?: string;
    /** A note under the control, such as a warning. */
    hint?: ReactNode;
    /**
     * Indents the field one step past a `PanelSections` header's title, as a child of the section,
     * with the control lined up under the header's actions. Turn it off where the field sits among
     * plain form fields. Defaults to on.
     */
    inset?: boolean;
    /**
     * Where the control sits: `inline` (default) at the row's end at its own width, `fill`
     * stretched across the rest of the row, `stacked` under the label at full width.
     */
    layout?: "inline" | "fill" | "stacked";
    /**
     * Fixes the control cell's width so a form's controls line up: `wide` for form fields,
     * `narrow` for a setting row's select.
     */
    controlWidth?: keyof typeof CONTROL_WIDTHS;
    /**
     * Makes the row a `Field.Root`, so the label names the control. Turn it off for a row that
     * holds more than one control (two controls in one field share its id), and name those
     * controls yourself. Inside an existing `Field.Root` the row uses that field. Defaults to on.
     */
    field?: boolean;
    children: ReactNode;
}

/**
 * One labelled setting row in a map panel: label (and info) on the left, control on the right,
 * or the control under the label when stacked. The label is the field's `<label>`, with its
 * required indicator, so the control needs no repeated `aria-label`.
 */
export function PanelField({
    label,
    info,
    infoLabel,
    labelEnd,
    error,
    hint,
    inset = true,
    layout = "inline",
    controlWidth,
    field = true,
    children,
    ...rest
}: PanelFieldProps) {
    const outerField = useFieldContext();
    const labelled = field || !!outerField;
    const fill = layout === "fill";

    const labelEl = (
        // Inline, the label side takes the row's spare width and gives way first on a narrow row.
        <Flex
            align="center"
            gap="1"
            minW={0}
            flex={layout === "inline" ? "1 1 auto" : undefined}
            flexShrink={fill ? 0 : undefined}
        >
            {labelled ? (
                <Field.Label {...panelLabelProps} truncate>
                    {label}
                    <Field.RequiredIndicator />
                </Field.Label>
            ) : (
                <Text {...panelLabelProps} truncate>
                    {label}
                </Text>
            )}
            {info && (
                <InfoTooltip
                    aria-label={infoLabel ?? label}
                    content={
                        <Box maxW="250px" whiteSpace="pre-line">
                            {info}
                        </Box>
                    }
                />
            )}
            {error && <PanelFieldError message={error} linked={labelled} />}
        </Flex>
    );

    const line =
        layout === "stacked" ? (
            <Flex direction="column" w="full" gap="1">
                <Flex align="center" justify="space-between" gap="2" minH="5">
                    {labelEl}
                    {labelEnd}
                </Flex>
                {children}
            </Flex>
        ) : (
            <Flex align="center" justify="space-between" gap="3" minH="6" w="full">
                {labelEl}
                <Flex
                    flex={fill ? "1" : undefined}
                    // A fixed-width control cell gives way on a narrow panel rather than overflow.
                    flexShrink={fill ? undefined : controlWidth ? 1 : 0}
                    w={controlWidth ? CONTROL_WIDTHS[controlWidth] : undefined}
                    minW={0}
                    justify="end"
                    align="center"
                    gap="2"
                >
                    {children}
                </Flex>
            </Flex>
        );

    return (
        <Flex
            direction="column"
            w="full"
            gap="1"
            pl={inset ? PANEL_FIELD_INSET : "0"}
            pr={inset ? "2" : "0"}
            {...rest}
        >
            {/* Only the label and control form the field: a hint's own controls (a checkbox under
                the row) must not take the field's id and label. */}
            {field && !outerField ? (
                <Field.Root w="full" gap="0" invalid={!!error}>
                    {line}
                </Field.Root>
            ) : (
                line
            )}
            {hint}
        </Flex>
    );
}
