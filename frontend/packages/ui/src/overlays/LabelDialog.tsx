// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Field, Input } from "@chakra-ui/react";
import { useRef } from "react";
import { FormDialog } from "./FormDialog";

export interface LabelDialogProps {
    open: boolean;
    onClose: () => void;
    /** Called with the text as typed; empty when the operator left it blank. */
    onSubmit: (label: string) => void;
    label: string;
    onLabelChange: (label: string) => void;
    title: string;
    /** Names the text field. */
    fieldLabel: string;
    placeholder?: string;
    helperText?: string;
    /** Defaults to the host's "Save". */
    submitLabel?: string;
}

/** The text a `LabelDialog` shows, for a component that opens one on the caller's behalf. */
export type LabelDialogText = Pick<
    LabelDialogProps,
    "title" | "fieldLabel" | "placeholder" | "helperText" | "submitLabel"
>;

/** Asks for one line of text, such as a name for a saved item, in a small form dialog. */
export function LabelDialog({
    open,
    onClose,
    onSubmit,
    label,
    onLabelChange,
    title,
    fieldLabel,
    placeholder,
    helperText,
    submitLabel,
}: LabelDialogProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    return (
        <FormDialog
            open={open}
            onClose={onClose}
            onSubmit={() => onSubmit(label)}
            title={title}
            submitLabel={submitLabel}
            size="sm"
            initialFocusEl={() => inputRef.current}
        >
            <Field.Root>
                <Field.Label>{fieldLabel}</Field.Label>
                <Input
                    ref={inputRef}
                    value={label}
                    onChange={(e) => onLabelChange(e.target.value)}
                    placeholder={placeholder}
                />
                {helperText && <Field.HelperText>{helperText}</Field.HelperText>}
            </Field.Root>
        </FormDialog>
    );
}
