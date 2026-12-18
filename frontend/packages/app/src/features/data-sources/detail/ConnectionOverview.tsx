// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, Field, HStack, Input, Text } from "@chakra-ui/react";
import type { AccessMode, ConnectionSetup, DataSourcePatch, TransportType } from "@opencop/api";
import { zodResolver } from "@hookform/resolvers/zod";
import { findLastIndex } from "lodash";
import {
    type DetailTableRow,
    FieldGroups,
    InfoTooltip,
    INPUT_TEXT_INSET,
    OcSelect,
    type OcSelectItem,
} from "@opencop/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ReactElement, ReactNode } from "react";
import { Controller, useForm, useWatch, type SubmitHandler } from "react-hook-form";
import { useTranslation } from "react-i18next";
import z from "zod";
import { DrawerEditActions } from "~/features/drawers/DrawerEditActions";
import { useDrawerBusy } from "~/features/drawers/DrawerContext";
import {
    buildAccessChange,
    effectiveMapperId,
    selectableMapperIds,
} from "../connection-setup/connection-access.model";
import { accessReads, accessWrites } from "../connection-setup/protocol-setup.model";
import { connectionEgressMapperId } from "../data-resources.util";
import { accessModeUnavailableReason, getAccessModeOptions } from "../data-source-access.policy";
import { getConnectionEditError } from "../data-source-errors";
import { dataSourceMutations } from "../data-sources.queries";
import { OVERVIEW_EDIT_KEYS, OVERVIEW_GROUPS, overviewGroup } from "./connection-overview.util";
import { useConnectionAccessOptions } from "./use-connection-access-options.hook";

interface ConnectionOverviewProps {
    id: string;
    name: string;
    access: AccessMode;
    defaultVisible: boolean;
    transportType: TransportType;
    /** The connection's setup; undefined while it loads, null for one that has none. */
    setup: ConnectionSetup | null | undefined;
    /** Name of the mapper the connection decodes with, when it resolves. */
    mapperName?: string;
    /** Name of the mapper the connection writes with, when it resolves. */
    egressMapperName?: string;
    /** The overview as it reads; the rows keyed in `OVERVIEW_EDIT_KEYS` turn into inputs. */
    rows: DetailTableRow[];
    editing: boolean;
    /** Called on successful save or cancel, to leave edit mode. */
    onDone: () => void;
}

const connectionEditSchema = z.object({
    name: z.string().trim().min(1),
    access: z.enum(["R", "W", "RW"] satisfies AccessMode[]),
    defaultVisible: z.boolean(),
    mapperId: z.string(),
    egressMapperId: z.string(),
});

type ConnectionEditFormValues = z.infer<typeof connectionEditSchema>;

/**
 * Pulled back by the inset `DetailTable`'s `inputHeight` gives values, so a `compact` input's
 * text sits where the read value's text did, at the 32px height that option gives each value.
 */
function InPlace({ children }: { children: ReactNode }): ReactElement {
    return (
        <Box w={`calc(100% + ${INPUT_TEXT_INSET})`} ms={`-${INPUT_TEXT_INSET}`}>
            {children}
        </Box>
    );
}

/**
 * A connection's overview in folding sections (connection, configuration, activity; see
 * `overviewGroup`), Activity folded at first,
 * read and edited in place: editing turns its name, access, mappers and visibility into inputs
 * where they sit, and leaves every other row as it reads. Name and
 * visibility save as metadata; access and mappers save through the configuration endpoint, which
 * applies them without a restart, and only when one of them changed. Until the integration's rules
 * load, access and mappers stay as they read.
 */
export function ConnectionOverview({
    id,
    name,
    access: storedAccess,
    defaultVisible,
    transportType,
    setup,
    mapperName,
    egressMapperName,
    rows,
    editing,
    onDone,
}: ConnectionOverviewProps): ReactElement {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const { mutate: edit, isPending } = useMutation(dataSourceMutations.edit(queryClient));
    // The result callbacks below are observer-bound, so the drawer must stay open until the save
    // settles or a failure loses its only place to be reported.
    useDrawerBusy(isPending);
    const storedMapperId = setup?.mapperId ?? "";
    const storedEgressMapperId = connectionEgressMapperId(setup) ?? "";
    const { control, register, handleSubmit, reset, setError, clearErrors, formState } =
        useForm<ConnectionEditFormValues>({
            resolver: zodResolver(connectionEditSchema),
            // `values`, not `defaultValues`: the connection detail can arrive after the form opens.
            values: {
                name,
                access: storedAccess,
                defaultVisible,
                mapperId: storedMapperId,
                egressMapperId: storedEgressMapperId,
            },
            // `keepErrors`: a save's refetch re-syncs `values`, which would wipe the error it reported.
            resetOptions: { keepDirtyValues: true, keepErrors: true },
        });
    const [access, chosenMapperId, chosenEgressMapperId] = useWatch({
        control,
        name: ["access", "mapperId", "egressMapperId"],
    });

    const accessOptions = useConnectionAccessOptions({
        setup,
        transportType,
        storedAccess,
        enabled: editing,
    });
    const allowedModes = accessOptions.options?.modes;
    const editable = !!allowedModes;
    const reads = accessReads(access);
    const writes = accessWrites(access);

    const mapperIds = selectableMapperIds(accessOptions.permittedMapperIds, storedMapperId);
    const egressIds = selectableMapperIds(accessOptions.permittedEgressIds, storedEgressMapperId);
    const mapperId = effectiveMapperId(chosenMapperId, mapperIds);
    const egressMapperId = effectiveMapperId(chosenEgressMapperId, egressIds);
    const mapperItems: OcSelectItem[] = mapperIds.map((value) => ({
        value,
        label:
            accessOptions.mapperProfiles.find((mapper) => mapper.id === value)?.name ??
            (value === storedMapperId && mapperName ? mapperName : value),
    }));
    const egressItems: OcSelectItem[] = egressIds.map((value) => ({
        value,
        label:
            accessOptions.egressProfiles.find((mapper) => mapper.id === value)?.name ??
            (value === storedEgressMapperId && egressMapperName ? egressMapperName : value),
    }));

    const { dirtyFields, errors } = formState;
    const accessChanged =
        !!dirtyFields.access ||
        (reads && !!dirtyFields.mapperId) ||
        (writes && !!dirtyFields.egressMapperId);
    const hasSubmittableChanges = dirtyFields.name || dirtyFields.defaultVisible || accessChanged;

    const finish = () => {
        // Back to the latest record's values. `reset` inherits `resetOptions`, which would keep the
        // edits and errors being thrown away.
        reset(undefined, { keepDirtyValues: false, keepErrors: false });
        onDone();
    };

    const onSubmit: SubmitHandler<ConnectionEditFormValues> = (data) => {
        if (!hasSubmittableChanges) return;
        if (accessChanged) {
            const selectionRequired = t("connectionSetup.selectionRequired");
            if (reads && !mapperId) setError("mapperId", { message: selectionRequired });
            if (writes && !egressMapperId) {
                setError("egressMapperId", { message: selectionRequired });
            }
            if ((reads && !mapperId) || (writes && !egressMapperId)) return;
        }
        const metadata: DataSourcePatch = {
            ...(dirtyFields.name && { name: data.name }),
            ...(dirtyFields.defaultVisible && { defaultVisible: data.defaultVisible }),
        };

        edit(
            {
                id,
                metadata: Object.keys(metadata).length > 0 ? metadata : undefined,
                accessChange: accessChanged
                    ? buildAccessChange(data.access, mapperId, egressMapperId)
                    : undefined,
            },
            {
                onSuccess: finish,
                onError: (error) => {
                    const rejection = getConnectionEditError(error, t);
                    if (rejection) {
                        setError(rejection.field ?? "root", { message: rejection.message });
                    }
                },
            },
        );
    };

    const mappersLoadFailed = t("connectionSetup.mappersLoadFailed");
    const mapperLabel = t("admin.mapper");
    const egressLabel = t("connectionSetup.egressMapper");
    const accessLabel = t("admin.accessMode");
    const unavailableReasons = allowedModes
        ? getAccessModeOptions(t).flatMap(
              (option) =>
                  accessModeUnavailableReason(option.value, { transportType, allowedModes }, t) ??
                  [],
          )
        : [];

    const mapperSelect = (
        field: "mapperId" | "egressMapperId",
        label: string,
        items: OcSelectItem[],
        value: string,
        failed: boolean,
        empty: string,
        placeholder: string,
    ) => (
        <Controller
            control={control}
            name={field}
            render={({ field: controller }) => (
                <Field.Root invalid={!!errors[field]}>
                    <InPlace>
                        <OcSelect
                            size="compact"
                            items={items}
                            value={value}
                            onValueChange={(next) => {
                                controller.onChange(next);
                                clearErrors(field);
                            }}
                            placeholder={placeholder}
                            emptyMessage={failed ? mappersLoadFailed : empty}
                            triggerProps={{ "aria-label": label }}
                        />
                    </InPlace>
                    <Field.ErrorText>{errors[field]?.message}</Field.ErrorText>
                </Field.Root>
            )}
        />
    );

    const notUsed = <Text color="fg.muted">{t("dataSources.mapperNotUsed")}</Text>;
    const editors: Partial<Record<string, { label?: ReactNode; value: ReactNode }>> = editing
        ? {
              [OVERVIEW_EDIT_KEYS.name]: {
                  value: (
                      <Field.Root invalid={!!errors.name}>
                          <InPlace>
                              <Input
                                  size="compact"
                                  aria-label={t("common:name")}
                                  {...register("name")}
                                  placeholder={t("admin.enterServerName")}
                              />
                          </InPlace>
                          <Field.ErrorText>{t("common:fieldRequired")}</Field.ErrorText>
                      </Field.Root>
                  ),
              },
              [OVERVIEW_EDIT_KEYS.defaultVisible]: {
                  value: (
                      <Controller
                          control={control}
                          name="defaultVisible"
                          render={({ field }) => (
                              <InPlace>
                                  <OcSelect
                                      size="compact"
                                      items={[
                                          {
                                              value: "visible",
                                              label: t("drawerSections.mapVisibilityVisible"),
                                          },
                                          {
                                              value: "hidden",
                                              label: t("drawerSections.mapVisibilityHidden"),
                                          },
                                      ]}
                                      value={field.value ? "visible" : "hidden"}
                                      onValueChange={(next) => field.onChange(next === "visible")}
                                      triggerProps={{
                                          "aria-label": t("drawerSections.mapVisibility"),
                                      }}
                                  />
                              </InPlace>
                          )}
                      />
                  ),
              },
              ...(editable && {
                  [OVERVIEW_EDIT_KEYS.access]: {
                      label: (
                          <HStack as="span" gap={1}>
                              <span>{accessLabel}</span>
                              {unavailableReasons.length > 0 && (
                                  <InfoTooltip
                                      content={unavailableReasons.join(" ")}
                                      aria-label={t("common:aboutX", { title: accessLabel })}
                                  />
                              )}
                          </HStack>
                      ),
                      value: (
                          <Controller
                              control={control}
                              name="access"
                              render={({ field }) => (
                                  <InPlace>
                                      <OcSelect
                                          size="compact"
                                          items={getAccessModeOptions(t).map((option) => ({
                                              value: option.value,
                                              label: option.label,
                                              disabled: !allowedModes.includes(option.value),
                                          }))}
                                          value={field.value}
                                          onValueChange={(next) => field.onChange(next)}
                                          triggerProps={{ "aria-label": accessLabel }}
                                      />
                                  </InPlace>
                              )}
                          />
                      ),
                  },
                  [OVERVIEW_EDIT_KEYS.mapper]: {
                      label: (
                          <HStack as="span" gap={1}>
                              <span>{mapperLabel}</span>
                              {reads && (
                                  <InfoTooltip
                                      content={t("dataSources.mapperChangeTiming")}
                                      aria-label={t("common:aboutX", { title: mapperLabel })}
                                  />
                              )}
                          </HStack>
                      ),
                      value: reads
                          ? mapperSelect(
                                "mapperId",
                                mapperLabel,
                                mapperItems,
                                mapperId,
                                accessOptions.mappersFailed,
                                t("connectionSetup.noMappers"),
                                t("connectionSetup.chooseMapper"),
                            )
                          : notUsed,
                  },
                  [OVERVIEW_EDIT_KEYS.egressMapper]: {
                      value: writes
                          ? mapperSelect(
                                "egressMapperId",
                                egressLabel,
                                egressItems,
                                egressMapperId,
                                accessOptions.egressMappersFailed,
                                t("connectionSetup.noEgressMappers"),
                                t("connectionSetup.chooseEgressMapper"),
                            )
                          : notUsed,
                  },
              }),
          }
        : {};

    // A mode can need a mapper the source doesn't read or write with yet; its row joins the others.
    const shown = [...rows];
    const mapperRows: [string, string, boolean][] = [
        [OVERVIEW_EDIT_KEYS.mapper, mapperLabel, reads],
        [OVERVIEW_EDIT_KEYS.egressMapper, egressLabel, writes],
    ];
    if (editing && editable) {
        for (const [key, label, needed] of mapperRows) {
            if (!needed || shown.some((row) => row.key === key)) continue;
            const after = findLastIndex(
                shown,
                (row) =>
                    row.key === OVERVIEW_EDIT_KEYS.mapper || row.key === OVERVIEW_EDIT_KEYS.access,
            );
            shown.splice(after + 1, 0, { key, label, value: null });
        }
    }

    const displayed = shown.map((row) => {
        const editor = editors[row.key];
        return editor
            ? { key: row.key, label: editor.label ?? row.label, value: editor.value }
            : row;
    });

    return (
        <form noValidate onSubmit={handleSubmit(onSubmit)}>
            <FieldGroups
                inputHeight
                groups={OVERVIEW_GROUPS.map((group) => {
                    // Activity holds nothing to edit, so it keeps its fold while editing.
                    const holdsEditableRows = group.key !== "activity";
                    return {
                        key: group.key,
                        title: t(group.titleKey),
                        rows: displayed.filter((row) => overviewGroup(row.key) === group.key),
                        defaultOpen: holdsEditableRows,
                        forceOpen: editing && holdsEditableRows,
                    };
                })}
            />
            {errors.root && (
                <Field.Root invalid mt={2}>
                    <Field.ErrorText>{errors.root.message}</Field.ErrorText>
                </Field.Root>
            )}
            {editing && (
                <DrawerEditActions
                    onCancel={finish}
                    loading={isPending}
                    canSave={!!hasSubmittableChanges}
                />
            )}
        </form>
    );
}
