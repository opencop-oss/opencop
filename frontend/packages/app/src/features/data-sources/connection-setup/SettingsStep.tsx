// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Button, Fieldset, Grid, HStack, Stack, Text } from "@chakra-ui/react";
import type { SettingsField, SettingsSection } from "@opencop/api";
import { OcSwitch } from "@opencop/ui";
import { partition } from "lodash";
import { useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { SettingField } from "./SettingField";
import {
    formatSettingValue,
    isInlineSwitch,
    isKnownSettingKind,
    settingFormValue,
} from "./connection-settings.model";
import type { ConnectionSetupFormValues } from "./use-connection-setup.hook";

interface SettingsStepProps {
    sections: readonly SettingsSection[];
}

/**
 * The integration's declared settings, one group per section in Core's order. A section stays on
 * its defaults, and sends nothing, until the user turns on Customize; turning it off again puts
 * the section back on its defaults. Only settings changed from their default are sent.
 */
export function SettingsStep({ sections }: SettingsStepProps) {
    const { t } = useTranslation();
    return (
        <Stack p={2} gap={5}>
            <Text color="fg.muted" fontSize="sm">
                {t("connectionSetup.settings.hint")}
            </Text>
            {sections.map((section) => (
                <SettingsSectionGroup key={section.name} section={section} />
            ))}
        </Stack>
    );
}

function SettingsSectionGroup({ section }: { section: SettingsSection }) {
    const { t } = useTranslation();
    const { control, getValues, setValue, clearErrors } =
        useFormContext<ConnectionSetupFormValues>();
    // In the form, not local state, so Review knows which sections were customized.
    const customizedSections = useWatch({ control, name: "customizedSections" });
    const customized = customizedSections.includes(section.name);
    const [showDefaults, setShowDefaults] = useState(false);

    const customize = (on: boolean) => {
        if (!on) {
            // Off means "use the defaults": drop the section's edits so none of them is sent.
            for (const field of section.fields) {
                const value = settingFormValue(field);
                if (value !== undefined) setValue(`settings.${section.name}.${field.name}`, value);
            }
            clearErrors(`settings.${section.name}`);
        }
        const others = getValues("customizedSections").filter((name) => name !== section.name);
        setValue("customizedSections", on ? [...others, section.name] : others);
    };

    return (
        <Fieldset.Root>
            <HStack justify="space-between" align="center">
                <Fieldset.Legend fontWeight="semibold">{section.label}</Fieldset.Legend>
                <HStack gap={2}>
                    <Text fontSize="sm" color="fg.muted" aria-hidden>
                        {t("connectionSetup.settings.customize")}
                    </Text>
                    <OcSwitch
                        label={t("connectionSetup.settings.customizeSection", {
                            section: section.label,
                        })}
                        srOnlyLabel
                        fullWidth={false}
                        checked={customized}
                        onCheckedChange={customize}
                    />
                </HStack>
            </HStack>
            {customized ? (
                <SectionFields section={section} />
            ) : (
                <Fieldset.Content>
                    <HStack gap={2}>
                        <Text fontSize="sm" color="fg.muted">
                            {t("connectionSetup.settings.usingDefaults")}
                        </Text>
                        <Button
                            variant="plain"
                            size="xs"
                            colorPalette="brand"
                            px={0}
                            aria-expanded={showDefaults}
                            onClick={() => setShowDefaults(!showDefaults)}
                        >
                            {showDefaults
                                ? t("connectionSetup.settings.hideDefaults")
                                : t("connectionSetup.settings.showDefaults")}
                        </Button>
                    </HStack>
                    {showDefaults && <SectionDefaults section={section} />}
                </Fieldset.Content>
            )}
        </Fieldset.Root>
    );
}

/** Two columns from `md` up, shared by a section's switch row and its other settings so they align. */
const SECTION_COLUMNS = { base: "1fr", md: "1fr 1fr" };

/**
 * The section's switches in a row at the top, then its other settings, both two to a row in the
 * same columns: a switch sits above the setting declared in its position below it (TAK's ping and
 * reconnect switches above their thresholds).
 */
function SectionFields({ section }: { section: SettingsSection }) {
    // A switch controlling a single setting is drawn inside that setting, as a checkbox.
    const [switches, others] = partition(
        section.fields.filter((field) => !isInlineSwitch(section, field)),
        (field) => field.kind === "BOOLEAN",
    );
    return (
        <Fieldset.Content>
            <FieldGrid section={section} fields={switches} />
            <FieldGrid section={section} fields={others} />
        </Fieldset.Content>
    );
}

function FieldGrid({ section, fields }: { section: SettingsSection; fields: SettingsField[] }) {
    if (fields.length === 0) return null;
    return (
        <Grid templateColumns={SECTION_COLUMNS} gap={3} alignItems="start">
            {fields.map((field) => (
                <SettingField key={field.name} section={section} field={field} />
            ))}
        </Grid>
    );
}

/** Each setting's default, read-only, as a label and value. */
function SectionDefaults({ section }: { section: SettingsSection }) {
    const { t } = useTranslation();
    const flag = (value: boolean) => t(value ? "common:yes" : "common:no");
    return (
        <Grid
            role="list"
            aria-label={t("connectionSetup.settings.defaultsOf", { section: section.label })}
            templateColumns={SECTION_COLUMNS}
            columnGap={6}
            rowGap={1}
        >
            {section.fields.filter(isKnownSettingKind).map((field) => (
                <Text key={field.name} role="listitem" fontSize="sm">
                    <Text as="span" color="fg.muted">
                        {field.label}:
                    </Text>{" "}
                    {formatSettingValue(field, field.default, flag)}
                </Text>
            ))}
        </Grid>
    );
}
