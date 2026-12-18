// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    Badge,
    Box,
    Checkbox,
    Field as ChakraField,
    HStack,
    Input,
    Stack,
    Text,
    VisuallyHidden,
} from "@chakra-ui/react";
import type { SettingsField, SettingsSection } from "@opencop/api";
import { InfoTooltip, INPUT_TEXT_INSET, OcSelect, OcSwitch } from "@opencop/ui";
import type { TFunction } from "i18next";
import { Controller, useFormContext, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import {
    controllingSwitch,
    DURATION_UNITS,
    formatDuration,
    fromDurationInput,
    isInlineSwitch,
    isSwitchOn,
    isKnownSettingKind,
    settingFormValue,
    settingViolation,
    settingViolationMessage,
    type SettingFieldFormValues,
    type DurationInput,
    type SettingFormValue,
    type SettingsSwitch,
} from "./connection-settings.model";

interface SettingFieldProps {
    section: SettingsSection;
    field: SettingsField;
    /**
     * Draws the setting on an existing connection, where it is read and edited in the same place:
     * the same boxes either way, so nothing moves when it becomes editable.
     */
    inPlace?: {
        readOnly: boolean;
        /** Whether the connection overrides this setting. */
        custom: boolean;
    };
}

/** The declared bounds of a NUMBER or DURATION setting, for the info icon beside its label. */
function rangeHint(field: SettingsField, t: TFunction): string | undefined {
    if (field.kind !== "NUMBER" && field.kind !== "DURATION") return undefined;
    const format = (bound: number | string) =>
        typeof bound === "string" ? formatDuration(bound) : String(bound);
    if (field.min !== undefined && field.max !== undefined) {
        return t("connectionSetup.settings.range", {
            min: format(field.min),
            max: format(field.max),
        });
    }
    if (field.min !== undefined)
        return t("connectionSetup.settings.rangeMin", { min: format(field.min) });
    if (field.max !== undefined)
        return t("connectionSetup.settings.rangeMax", { max: format(field.max) });
    return undefined;
}

/**
 * One declared setting as a form control chosen by its `kind`, registered at
 * `settings.<section>.<field>` and starting at the setting's default. Checks mirror Core's
 * per-setting rules; a kind newer than this build is shown as unsupported and never sent.
 * While the switch controlling it is off the control is disabled but keeps its value, and is
 * neither checked nor sent (see `changedSettings`). In the wizard a switch controlling only this
 * setting is drawn as a checkbox in front of its label (see `isInlineSwitch`). In place, a boolean
 * reads as Yes/No and no checkbox is drawn.
 */
export function SettingField({ section, field, inPlace }: SettingFieldProps) {
    const { t } = useTranslation();
    const { control, clearErrors } = useFormContext<SettingFieldFormValues>();
    const name = `settings.${section.name}.${field.name}` as const;
    const inputId = `connection-setting-${section.name}-${field.name}`;
    const toggle = controllingSwitch(section, field);
    const toggleValue = useWatch({
        control,
        // Watches itself when no switch controls it, which never reads as off.
        name: `settings.${section.name}.${toggle?.name ?? field.name}`,
    });
    const disabled = !!toggle && !isSwitchOn(toggle, toggleValue);
    const inlineToggle = !inPlace && toggle && isInlineSwitch(section, toggle) ? toggle : undefined;
    const readOnly = inPlace?.readOnly ?? false;
    const yesNo = [
        { label: t("common:yes"), value: "true" },
        { label: t("common:no"), value: "false" },
    ];

    if (!isKnownSettingKind(field)) {
        return (
            <ChakraField.Root>
                <ChakraField.Label>{field.label}</ChakraField.Label>
                <Text color="fg.muted" fontSize="sm">
                    {t("connectionSetup.unsupportedField")}
                </Text>
            </ChakraField.Root>
        );
    }

    const hint = rangeHint(field, t);
    return (
        <Controller
            control={control}
            name={name}
            defaultValue={settingFormValue(field)}
            rules={{
                validate: (value) => {
                    if (disabled || readOnly) return true;
                    const violation = settingViolation(field, value);
                    return violation ? settingViolationMessage(violation, field.label, t) : true;
                },
            }}
            render={({ field: controller, fieldState }) => {
                const invalid = fieldState.invalid && !disabled;
                // Clears a stale error per keystroke; `mode: "onBlur"` re-validates on blur.
                const change = (value: SettingFormValue) => {
                    clearErrors(name);
                    controller.onChange(value);
                };
                if (field.kind === "BOOLEAN" && !inPlace) {
                    // Outside Field.Root: its context would name the switch after a field label
                    // the switch does not render, hiding the switch's own label.
                    return (
                        <Stack gap={1}>
                            {field.controls?.length ? (
                                // A switch that enables other settings reads as a checkbox.
                                <SettingCheckbox
                                    label={field.label}
                                    checked={controller.value === true}
                                    onCheckedChange={(checked) => {
                                        change(checked);
                                        controller.onBlur();
                                    }}
                                />
                            ) : (
                                <OcSwitch
                                    ref={controller.ref}
                                    label={field.label}
                                    disabled={disabled}
                                    // Beside its label: across a full row the toggle would sit far from it.
                                    fullWidth={false}
                                    checked={controller.value === true}
                                    onCheckedChange={(checked) => {
                                        change(checked);
                                        controller.onBlur();
                                    }}
                                />
                            )}
                            {invalid && (
                                <Text color="fg.error" fontSize="sm">
                                    {fieldState.error?.message}
                                </Text>
                            )}
                        </Stack>
                    );
                }
                return (
                    // Disabled per control, not on Root: its context would also disable the
                    // checkbox that switches this setting back on.
                    <ChakraField.Root invalid={invalid} gap={inPlace ? 1 : undefined}>
                        {/* Indented by an input's border and padding, so the label lines up with its value's
                            text without the input reaching past the card's padding. */}
                        <HStack gap={1} ps={inPlace ? INPUT_TEXT_INSET : undefined}>
                            {inlineToggle && (
                                <InlineSwitch
                                    section={section.name}
                                    toggle={inlineToggle}
                                    controlledLabel={field.label}
                                />
                            )}
                            {/* A select is named by Field's context; overriding its trigger id
                                would unanchor the dropdown, which zag positions by that id. */}
                            <ChakraField.Label
                                htmlFor={
                                    (field.kind === "CHOICE" || field.kind === "BOOLEAN") &&
                                    !readOnly
                                        ? undefined
                                        : inputId
                                }
                            >
                                {field.label}
                            </ChakraField.Label>
                            {hint && (
                                <InfoTooltip
                                    content={hint}
                                    aria-label={t("connectionSetup.settings.rangeOf", {
                                        label: field.label,
                                    })}
                                />
                            )}
                            {inPlace?.custom && (
                                <Badge size="sm" colorPalette="brand">
                                    {t("dataSources.settingCustom")}
                                </Badge>
                            )}
                        </HStack>
                        <HStack w="full" gap={2}>
                            {(field.kind === "TEXT" ||
                                field.kind === "NUMBER" ||
                                ((field.kind === "CHOICE" || field.kind === "BOOLEAN") &&
                                    readOnly)) && (
                                <Input
                                    ref={controller.ref}
                                    id={inputId}
                                    name={controller.name}
                                    size={inPlace ? "compact" : undefined}
                                    variant={readOnly ? "readOnly" : undefined}
                                    readOnly={readOnly}
                                    tabIndex={readOnly ? -1 : undefined}
                                    disabled={disabled}
                                    inputMode={field.kind === "NUMBER" ? "decimal" : undefined}
                                    maxLength={field.kind === "TEXT" ? field.maxLength : undefined}
                                    value={
                                        typeof controller.value === "boolean"
                                            ? t(controller.value ? "common:yes" : "common:no")
                                            : typeof controller.value === "string"
                                              ? controller.value
                                              : ""
                                    }
                                    onChange={(event) => change(event.target.value)}
                                    onBlur={controller.onBlur}
                                />
                            )}
                            {field.kind === "CHOICE" && !readOnly && (
                                <OcSelect
                                    size={inPlace ? "compact" : undefined}
                                    items={field.options.map((option) => ({
                                        label: option,
                                        value: option,
                                    }))}
                                    value={
                                        typeof controller.value === "string" ? controller.value : ""
                                    }
                                    disabled={disabled}
                                    onValueChange={(value) => {
                                        change(value);
                                        controller.onBlur();
                                    }}
                                />
                            )}
                            {field.kind === "BOOLEAN" && !readOnly && (
                                <OcSelect
                                    size="compact"
                                    items={yesNo}
                                    value={String(controller.value === true)}
                                    disabled={disabled}
                                    onValueChange={(value) => {
                                        change(value === "true");
                                        controller.onBlur();
                                    }}
                                />
                            )}
                            {field.kind === "DURATION" && (
                                <DurationControl
                                    inputId={inputId}
                                    label={field.label}
                                    value={controller.value as DurationInput | undefined}
                                    inputRef={controller.ref}
                                    disabled={disabled}
                                    inPlace={!!inPlace}
                                    readOnly={readOnly}
                                    onChange={change}
                                    onBlur={controller.onBlur}
                                />
                            )}
                        </HStack>
                        <ChakraField.ErrorText>{fieldState.error?.message}</ChakraField.ErrorText>
                    </ChakraField.Root>
                );
            }}
        />
    );
}

interface SettingCheckboxProps {
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
    /** Shown beside the box; omitted when a label elsewhere names it. */
    label?: string;
}

/** The checkbox a switch that controls other settings is drawn as. */
function SettingCheckbox({ checked, onCheckedChange, label }: SettingCheckboxProps) {
    return (
        <Checkbox.Root
            size="sm"
            checked={checked}
            onCheckedChange={(details) => onCheckedChange(details.checked === true)}
        >
            <Checkbox.HiddenInput />
            {/* The admin tables' checkbox (ResourceTable): an outlined box with an active tick.
                Those inherit no palette, so their checked fill resolves to nothing; the wizard
                passes down brand, which would fill it, so the checked state is set here. */}
            <Checkbox.Control
                borderColor="slate.icon.primary"
                borderWidth="1.5px"
                _checked={{ bg: "transparent", borderColor: "slate.icon.primary" }}
            />
            {label && <Checkbox.Label fontSize="sm">{label}</Checkbox.Label>}
        </Checkbox.Root>
    );
}

interface InlineSwitchProps {
    section: string;
    toggle: SettingsSwitch;
    /** The visible label beside the box, which its accessible name must contain (WCAG 2.5.3). */
    controlledLabel: string;
}

/**
 * A switch drawn as a checkbox in front of the one setting it controls, registered at its own
 * `settings.<section>.<switch>` path. Its own Field.Root keeps the controlled setting's field
 * state (disabled, invalid, label ids) off the checkbox, and its visually hidden label is what
 * that root's `aria-labelledby` names.
 */
function InlineSwitch({ section, toggle, controlledLabel }: InlineSwitchProps) {
    const { control } = useFormContext<SettingFieldFormValues>();
    return (
        <Controller
            control={control}
            name={`settings.${section}.${toggle.name}`}
            defaultValue={toggle.default}
            render={({ field: controller }) => (
                <ChakraField.Root w="auto" flex="0 0 auto">
                    <ChakraField.Label
                        srOnly
                    >{`${toggle.label}: ${controlledLabel}`}</ChakraField.Label>
                    <SettingCheckbox
                        checked={controller.value === true}
                        onCheckedChange={(checked) => {
                            controller.onChange(checked);
                            controller.onBlur();
                        }}
                    />
                </ChakraField.Root>
            )}
        />
    );
}

interface DurationControlProps {
    inputId: string;
    label: string;
    value: DurationInput | undefined;
    inputRef: (element: HTMLInputElement | null) => void;
    disabled: boolean;
    /** Sizes it for a narrow column, as a setting read and edited in place is. */
    inPlace: boolean;
    readOnly: boolean;
    onChange: (value: DurationInput) => void;
    onBlur: () => void;
}

/** An amount and the unit it is in; the pair converts to ISO-8601 only when the request is built. */
function DurationControl({
    inputId,
    label,
    value,
    inputRef,
    disabled,
    inPlace,
    readOnly,
    onChange,
    onBlur,
}: DurationControlProps) {
    const { t } = useTranslation();
    const current = value ?? { amount: "", unit: "seconds" };
    if (inPlace && readOnly) {
        // Read as one value ("20 seconds"); it splits into an amount and a unit only while edited.
        const iso = fromDurationInput(current);
        return (
            <Input
                ref={inputRef}
                id={inputId}
                flex="0 0 11rem"
                size="compact"
                variant="readOnly"
                readOnly
                tabIndex={-1}
                disabled={disabled}
                value={
                    iso
                        ? formatDuration(iso)
                        : `${current.amount} ${t(`connectionSetup.settings.units.${current.unit}`)}`
                }
            />
        );
    }
    return (
        <HStack w="full" gap={2}>
            {/* The field's own label would otherwise name the unit too, through Field's context. */}
            <VisuallyHidden id={`${inputId}-unit`}>
                {t("connectionSetup.settings.unitOf", { label })}
            </VisuallyHidden>
            <Input
                ref={inputRef}
                id={inputId}
                inputMode="decimal"
                flex={inPlace ? "0 0 3.5rem" : "0 0 7rem"}
                size={inPlace ? "compact" : undefined}
                value={current.amount}
                disabled={disabled}
                onChange={(event) => onChange({ ...current, amount: event.target.value })}
                onBlur={onBlur}
            />
            {/* Sized to its longest unit. */}
            <Box flex={inPlace ? "0 0 7rem" : "0 0 8.5rem"} minW={0}>
                <OcSelect
                    size={inPlace ? "compact" : undefined}
                    items={DURATION_UNITS.map((unit) => ({
                        label: t(`connectionSetup.settings.units.${unit}`),
                        value: unit,
                    }))}
                    value={current.unit}
                    disabled={disabled}
                    onValueChange={(unit) => {
                        onChange({ ...current, unit: unit as DurationInput["unit"] });
                        onBlur();
                    }}
                    triggerProps={{ "aria-labelledby": `${inputId}-unit` }}
                />
            </Box>
        </HStack>
    );
}
