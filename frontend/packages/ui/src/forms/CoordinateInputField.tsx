// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Field, HStack, Input, Text, type InputProps } from "@chakra-ui/react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { useDisplayPreferences } from "../preferences/DisplayPreferencesContext.tsx";
import { CoordFormatSelect } from "./CoordFormatSelect.tsx";
import { PanelField } from "./PanelField.tsx";

export interface CoordinateInputFieldProps extends InputProps {
    label: string;
    error?: boolean;
    showFormatSelector?: boolean;
    /** Puts the label and the field on one line, as `PanelField` does in map-panel forms. */
    inline?: boolean;
}

/**
 * A labelled coordinate input, with an optional format picker that changes the
 * operator's coordinate format. Pair it with {@link useCoordinateInput}.
 */
export function CoordinateInputField({
    label,
    error,
    showFormatSelector = false,
    inline = false,
    ...inputProps
}: CoordinateInputFieldProps) {
    const { t } = useTranslation();
    const { coordFormat, setCoordFormat } = useDisplayPreferences();

    const errorId = useId();
    const formatSelect = showFormatSelector && (
        <CoordFormatSelect
            value={coordFormat}
            onChange={setCoordFormat}
            variant={inline ? "panel" : "inline"}
        />
    );
    const field = (
        <HStack w="full" alignItems="stretch" gap="1.5">
            <Input
                flex="1"
                minW="0"
                {...inputProps}
                placeholder={t("ui:coordinates.placeholder")}
            />
            {formatSelect}
        </HStack>
    );
    const errorText = error && (
        <Field.ErrorText>{t("ui:coordinates.invalidCoordinate")}</Field.ErrorText>
    );

    if (inline) {
        // Only the input is in a Field: a Select inside one takes the field's control id for its
        // hidden <select>, which would collide with the input's.
        return (
            <PanelField
                controlWidth="wide"
                field={false}
                label={label}
                inset={false}
                hint={
                    error && (
                        <Text id={errorId} fontSize="xs" color="fg.error">
                            {t("ui:coordinates.invalidCoordinate")}
                        </Text>
                    )
                }
            >
                <HStack w="full" alignItems="stretch" gap="1.5">
                    <Field.Root flex="1" minW="0" invalid={error}>
                        <Input
                            {...inputProps}
                            aria-label={label}
                            aria-describedby={error ? errorId : undefined}
                            placeholder={t("ui:coordinates.placeholder")}
                        />
                    </Field.Root>
                    {formatSelect}
                </HStack>
            </PanelField>
        );
    }

    return (
        <Field.Root w="full" invalid={error}>
            <Field.Label color="fg.muted" textStyle="xs">
                {label}
            </Field.Label>
            {field}
            {errorText}
        </Field.Root>
    );
}
