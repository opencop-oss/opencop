// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { CheckboxRootProps } from "@ark-ui/react";
import { Checkbox } from "@chakra-ui/react";

export type FilterCheckboxProps = {
    value: boolean;
    onChange?: (value: boolean) => void;
    /** Already translated. */
    label: string;
} & Omit<CheckboxRootProps, "value" | "onChange">;

export function FilterCheckbox({ value, onChange, label, ...rest }: FilterCheckboxProps) {
    return (
        <Checkbox.Root
            {...rest}
            size="xs"
            checked={value}
            onCheckedChange={onChange ? (d) => onChange(!!d.checked) : undefined}
        >
            <Checkbox.HiddenInput />
            <Checkbox.Control />
            <Checkbox.Label color="slate.text.muted">{label}</Checkbox.Label>
        </Checkbox.Root>
    );
}
