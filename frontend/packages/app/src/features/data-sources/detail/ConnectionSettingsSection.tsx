// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Alert, Box, Field, Grid, Stack, Text } from "@chakra-ui/react";
import { ApiError, type DataSourceInfo, type SettingsSection } from "@opencop/api";
import { DrawerSectionHeader, FieldSection } from "@opencop/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import { FormProvider, useForm, useFormState, type FieldPath } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { FaPencilAlt } from "react-icons/fa";
import { DrawerEditActions } from "~/features/drawers/DrawerEditActions";
import { useDrawerBusy } from "~/features/drawers/DrawerContext";
import { DrawerToolbarButton } from "~/features/drawers/DrawerToolbarButton";
import {
    INVALID_SETTINGS_CODE,
    localizedSettingRejection,
    settingsDefaults,
    settingsErrorTarget,
    settingsReplacement,
    type SettingFieldFormValues,
} from "../connection-setup/connection-settings.model";
import { SettingField } from "../connection-setup/SettingField";
import { ConnectionConfigurationError, getConnectionEditError } from "../data-source-errors";
import { dataSourceMutations } from "../data-sources.queries";

interface ConnectionSettingsProps {
    connection: DataSourceInfo;
    sections: SettingsSection[];
    canEdit: boolean;
    archived: boolean;
    onLockedChange: (locked: boolean) => void;
}

/**
 * A connection's settings, read and edited in one layout: editing unlocks the fields where they
 * are, so nothing moves. Saving replaces all of the connection's overrides.
 */
export function ConnectionSettings({
    connection,
    sections,
    canEdit,
    archived,
    onLockedChange,
}: ConnectionSettingsProps): ReactElement {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const [editing, setEditing] = useState(false);
    const { mutate: configure, isPending } = useMutation(
        dataSourceMutations.configureSettings(queryClient),
    );
    useDrawerBusy(isPending);
    const form = useForm<SettingFieldFormValues>({
        // `values`, not `defaultValues`: the fields stay mounted while the record refreshes.
        values: {
            settings: settingsDefaults(sections, connection.settings),
        },
        // `keepErrors`: a save's refetch re-syncs `values`, which would wipe the error it reported.
        resetOptions: { keepDirtyValues: true, keepErrors: true },
        mode: "onBlur",
        reValidateMode: "onBlur",
    });
    const { handleSubmit, reset, setError, setFocus, formState } = form;

    // Reports the lock from the editing state, and releases it if this unmounts mid-edit (the
    // drawer closes, or the section swaps to its load error), so the drawer is never left locked.
    useEffect(() => {
        onLockedChange(editing);
        return () => onLockedChange(false);
    }, [editing, onLockedChange]);
    const finish = () => {
        // Back to the latest record's values. `reset` inherits `resetOptions`, which would keep the
        // edits and errors being thrown away.
        reset(undefined, { keepDirtyValues: false, keepErrors: false });
        setEditing(false);
    };

    /** Lands each violation on its setting; one naming no setting shows below the sections. */
    const showRejection = (error: unknown) => {
        const details =
            error instanceof ApiError && error.body.code === INVALID_SETTINGS_CODE
                ? (error.body.details ?? [])
                : [];
        const unplaced: string[] = [];
        let first: FieldPath<SettingFieldFormValues> | undefined;
        for (const detail of details) {
            if (!detail.message) continue;
            const target = settingsErrorTarget(sections, detail.target);
            if (!target) {
                unplaced.push(detail.message);
                continue;
            }
            const path = `settings.${target.section}.${target.field}` as const;
            const message =
                localizedSettingRejection(sections, target, detail, t) ?? detail.message;
            setError(path, { type: "server", message });
            first ??= path;
        }
        if (first) setFocus(first);
        if (unplaced.length > 0) setError("root", { message: unplaced.join(" ") });
        if (first || unplaced.length > 0) return;
        const rejection = getConnectionEditError(new ConnectionConfigurationError(error), t);
        if (rejection) setError("root", { message: rejection.message });
    };

    const onSubmit = handleSubmit((values) => {
        configure(
            {
                id: connection.id,
                change: {
                    settings: settingsReplacement(sections, values.settings, connection.settings),
                },
            },
            { onSuccess: finish, onError: showRejection },
        );
    });

    return (
        <FormProvider {...form}>
            <form noValidate onSubmit={onSubmit}>
                <ConnectionSettingsHeader
                    actions={
                        editing || archived ? undefined : (
                            <DrawerToolbarButton
                                label={t("dataSources.settingsEdit")}
                                icon={<FaPencilAlt />}
                                disabled={!canEdit}
                                disabledReason={t("dataSources.ownerOnlyEdit")}
                                onClick={() => setEditing(true)}
                            />
                        )
                    }
                />
                <Stack gap={4}>
                    {connection.settingsStatus === "REJECTED" && (
                        <Alert.Root status="warning">
                            <Alert.Indicator />
                            <Alert.Content>
                                <Alert.Title>{t("dataSources.settingsRejected")}</Alert.Title>
                                {connection.settingsViolations?.map((violation) => (
                                    <Alert.Description key={violation.target ?? violation.message}>
                                        {violation.message}
                                    </Alert.Description>
                                ))}
                            </Alert.Content>
                        </Alert.Root>
                    )}
                    {sections.map((section) => (
                        <ConnectionSettingsGroup
                            key={section.name}
                            connection={connection}
                            section={section}
                            editing={editing}
                        />
                    ))}
                    {formState.errors.root && (
                        <Field.Root invalid>
                            <Field.ErrorText>{formState.errors.root.message}</Field.ErrorText>
                        </Field.Root>
                    )}
                    {/* Below the sections, so the fields above stay put when editing starts. */}
                    {editing && (
                        <DrawerEditActions
                            onCancel={finish}
                            loading={isPending}
                            canSave={formState.isDirty}
                        />
                    )}
                </Stack>
            </form>
        </FormProvider>
    );
}

/** The section's heading, with room for the actions that sit on its row. */
export function ConnectionSettingsHeader({ actions }: { actions?: ReactNode }): ReactElement {
    const { t } = useTranslation();
    return (
        <Box mb={3}>
            <DrawerSectionHeader
                title={t("dataSources.settingsHeading")}
                description={t("dataSources.settingsDescription")}
                // Overhangs the row, so the title sits where other sections' do and the fields stay
                // put when editing hides the pencil.
                actions={actions && <Box my={-2}>{actions}</Box>}
            />
        </Box>
    );
}

/**
 * One section's settings as values. A switch that turns other settings on is left out: it is kept
 * as stored, and a setting it has switched off reads as disabled. Editing unlocks the rest; only
 * values that differ from their default are saved. A folded section stays folded while editing
 * unless Core rejects one of its settings.
 */
function ConnectionSettingsGroup({
    connection,
    section,
    editing,
}: {
    connection: DataSourceInfo;
    section: SettingsSection;
    editing: boolean;
}): ReactElement {
    const { t } = useTranslation();
    const { errors } = useFormState<SettingFieldFormValues>();
    const overrides = connection.settings?.[section.name];
    const customized = section.fields.some((field) => overrides?.[field.name] !== undefined);
    // Switches that control other settings are set only at creation, so they're left out here.
    const fields = section.fields.filter(
        (field) => !(field.kind === "BOOLEAN" && field.controls?.length),
    );
    return (
        <FieldSection
            title={section.label}
            // A fold survives editing, but never hides a setting Core rejected.
            forceOpen={editing && !!errors.settings?.[section.name]}
            aside={
                <Text color="fg.muted" fontSize="xs">
                    {t(
                        customized
                            ? "dataSources.settingsCustomized"
                            : "dataSources.settingsUsingDefaults",
                    )}
                </Text>
            }
        >
            <Grid
                templateColumns={{
                    base: "minmax(0, 1fr)",
                    md: `repeat(${fields.length < 3 ? 2 : 3}, minmax(0, 1fr))`,
                }}
                columnGap={5}
                rowGap={1.5}
                alignItems="start"
            >
                {fields.map((field) => (
                    <SettingField
                        key={field.name}
                        section={section}
                        field={field}
                        inPlace={{
                            readOnly: !editing,
                            custom: overrides?.[field.name] !== undefined,
                        }}
                    />
                ))}
            </Grid>
        </FieldSection>
    );
}
