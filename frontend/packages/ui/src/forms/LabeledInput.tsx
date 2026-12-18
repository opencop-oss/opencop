// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Field } from "@chakra-ui/react";
import type { ReactNode } from "react";

/** `asChild` is withheld: the field renders a label, its control and error text, not one child. */
export interface LabeledInputProps extends Omit<Field.RootProps, "children" | "asChild"> {
    /**
     * The control the label names. Chakra's `Field` wires the label and error to a form
     * control (an input or select); any other child gets no association and must name
     * itself.
     */
    children?: ReactNode;
    label: string;
    /** Shown under the control while `invalid`. */
    errorText?: ReactNode;
}

/**
 * A compact form field: a small muted label over its control, with error text below it.
 * A form control takes its accessible name from the label. Every other `Field.Root` prop
 * (`invalid`, `required`, `disabled`, layout) passes through; it fills its container's
 * width unless told otherwise.
 */
export function LabeledInput({ children, label, errorText, ...rootProps }: LabeledInputProps) {
    return (
        <Field.Root w="full" minW="0" {...rootProps}>
            <Field.Label color="fg.muted" textStyle="xs" lineHeight="short" whiteSpace="normal">
                {label}
            </Field.Label>
            {children}
            {errorText && <Field.ErrorText textStyle="xs">{errorText}</Field.ErrorText>}
        </Field.Root>
    );
}
