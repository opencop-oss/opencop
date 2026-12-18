// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useMemo, useState, type ReactNode } from "react";
import {
    Box,
    Button,
    Checkbox,
    Combobox,
    Flex,
    HStack,
    Icon,
    Input,
    Text,
    VStack,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import * as Yup from "yup";
import { LuTriangleAlert } from "react-icons/lu";
import { ApiError, getErrorMessage, type EventDetails } from "@opencop/api";
import {
    COLLAPSIBLE_SECTION_LIST_CSS,
    CollapsibleSections,
    Section,
    ConfirmDialog,
    OcDateTimePicker,
    OcTooltip,
    PanelField,
} from "@opencop/ui";
import { LayerComboBox } from "~/features/layers/LayerComboBox";
import { DateTime } from "luxon";
import { useEventsEditingStore, useEventsEditingActions } from "../events-editing.store";
import { MoveRebroadcastError, useEventSave } from "../use-event-save.hook";
import { useToast } from "~/features/notifications/use-toast.hook";
import { useQuery } from "@tanstack/react-query";
import { layerQueries } from "~/features/layers/layers.queries";
import { cancel } from "~/features/map/interaction-runtime/session/commands";
import { useDismissedDialogs } from "~/features/preferences/use-dismissed-dialogs.hook";
import { useUserTimezone } from "~/features/preferences/use-user-timezone.hook";
import { usePickedElement } from "~/features/map/use-picked-element.hook";
import { GeometryEditForms } from "./GeometryEditForms";
import { defaultStale, localEventSource, neverStale } from "@opencop/elements";
import { AttributesEditor } from "./AttributesEditor";
import { useSourcesWithState } from "@opencop/ingest";
import { getAllowedEventSourceIds } from "../event-edit-source.util";
import type { Editability } from "~/features/map/editability";
import Logger from "js-logger";
import { useInteractionRuntime } from "~/features/map/interaction-runtime/RuntimeContext";

const logger = Logger.get("events");

/** A field's label, styled like `PanelField`'s. */
/**
 * A section of the form, as in the event's Info tab; its rows sit in by the same amount as the
 * Info tab's label/value rows.
 */
function FormSection({ heading, children }: { heading: string; children: ReactNode }) {
    return (
        <Section heading={heading}>
            <VStack w="full" align="stretch" gap="2" px="1.5">
                {children}
            </VStack>
        </Section>
    );
}

/** A label beside its control, as in the other map-panel forms; an error sits by the label, notes under it. */
function FormRow({
    label,
    error,
    below,
    children,
}: {
    label: string;
    error?: string;
    below?: ReactNode;
    children: ReactNode;
}) {
    return (
        <PanelField controlWidth="wide" label={label} error={error} inset={false} hint={below}>
            <Box w="full">{children}</Box>
        </PanelField>
    );
}

const HIDDEN_LAYER_DISMISS_ID = "events/hiddenLayerBroadcast";
// The picker sizes its calendar button from the input's size, so `compact` (a button size too) won't do.
const COMPACT_PICKER_INPUT = { size: "panel", variant: "flushed" } as const;
const PENDING_ATTR_FIELDS = new Set(["pendingAttrName", "pendingAttrValue"]);

function createEventEditSchema(allowedSourceIds: string[], t: TFunction, requireSource: boolean) {
    return Yup.object().shape(
        {
            // A remote event must always resolve to a source: clearing the
            // combobox emits "", which would otherwise slip past the oneOf guard
            // below and turn the save into a silent local no-op.
            source: (requireSource
                ? Yup.string().required(t("events.sourceLayerRequired"))
                : Yup.string()
            ).when({
                is: (val: string) => val && val !== "local",
                then: (schema) => schema.oneOf(allowedSourceIds, t("events.invalidSourceLayer")),
            }),
            displayName: Yup.string()
                .trim()
                .min(1, t("events.nameRequired"))
                .max(50, t("events.nameMaxLength")),
            timestampz: Yup.object().shape({
                time: Yup.number().positive(t("events.invalidTime")),
                start: Yup.number().positive(t("events.invalidStartTime")),
                stale: Yup.number().positive(t("events.invalidStaleTime")),
            }),
            pendingAttrName: Yup.string().when("pendingAttrValue", {
                is: (val: string) => val && val.trim().length > 0,
                then: (schema) => schema.trim().min(1, t("events.nameRequired")),
            }),
            pendingAttrValue: Yup.string().when("pendingAttrName", {
                is: (val: string) => val && val.trim().length > 0,
                then: (schema) => schema.trim().min(1, t("events.valueRequired")),
            }),
            attributes: Yup.lazy((obj) =>
                Yup.object(
                    Object.fromEntries(
                        Object.keys((obj as Record<string, unknown>) ?? {}).map((key) => [
                            key,
                            Yup.string().trim().min(1, t("events.valueRequired")),
                        ]),
                    ),
                ),
            ),
        },
        [["pendingAttrName", "pendingAttrValue"]],
    );
}

interface EventEditFormProps {
    details: EventDetails;
    editability: Editability;
}

export function EventEditForm({ details, editability }: EventEditFormProps) {
    const interaction = useInteractionRuntime();
    const { t } = useTranslation();
    const { showToast } = useToast();
    const timezone = useUserTimezone();
    const overlay = useEventsEditingStore((s) => s.overlay);
    const touchedFields = useEventsEditingStore((s) => s.touchedFields);
    const isNew = useEventsEditingStore((s) => s.isNew);
    const defaultLayerId = useEventsEditingStore((s) => s.defaultLayerId);
    const { setField, deleteField, markTouched, unmarkTouched, setDefaultLayerId } =
        useEventsEditingActions();
    const { data: layers } = useQuery(layerQueries.myList());
    const [isSaving, setIsSaving] = useState(false);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const disabledSources = new Set(useSourcesWithState("disabled"));
    const { isDismissed, dismiss } = useDismissedDialogs();
    const pickedElement = usePickedElement();

    // Small change for now I think, component could use some re-organization in the future (along with calendar probably).
    const [never, setNever] = useState<boolean>(details.timestampz.stale === neverStale);

    // An event that already lives on a remote source keeps that source unless the
    // user opts into a move: without the opt-in, changing the field would silently
    // relocate the event on save. A move needs a route to delete the old copy
    // through *and* broadcast permission on this user — data-source events carry
    // a mutation target for property edits while `canBroadcast` stays false, so
    // checking the route alone would offer them a move the model forbids.
    const { mutationTarget } = editability;
    const isRemote = details.source !== localEventSource;
    const [move, setMove] = useState<boolean>(false);
    const canMove = isRemote && !!mutationTarget && editability.canBroadcast;
    // Whether the layer field itself is unlocked — distinct from the permission
    // flag `Editability.canBroadcast` above.
    const isLayerFieldEditable = !isRemote || move;

    const save = useEventSave(mutationTarget, move);

    // Pending "add attribute" row — local state, validated via Yup
    const [pendingAttrName, setPendingAttrName] = useState("");
    const [pendingAttrValue, setPendingAttrValue] = useState("");

    // Merge overlay on top of details for display and validation. The overlay is sparse —
    // it only carries `attributes` once the user edits them — so prefer the overlay's
    // attributes when present (reflecting in-progress add/delete/value edits) and fall back
    // to the committed event's attributes otherwise.
    const source = useMemo(() => {
        if (!overlay) return details;
        const overlayAttributes = overlay.attributes as Record<string, unknown> | undefined;
        return {
            ...details,
            ...overlay,
            attributes: overlayAttributes ?? details.attributes ?? {},
        } as EventDetails;
    }, [details, overlay]);

    const layerIds = useMemo(() => (layers ?? []).map((l) => l.layerId), [layers]);
    const allowedSourceIds = useMemo(
        () => getAllowedEventSourceIds(layerIds, details.source, isRemote),
        [isRemote, details.source, layerIds],
    );

    // Validate the entire form including the pending attribute row
    const validationErrors = useMemo(() => {
        if (!overlay) return {};
        const errors: Record<string, string> = {};
        const schema = createEventEditSchema(allowedSourceIds, t, isRemote);
        const toValidate = { ...source, pendingAttrName, pendingAttrValue };
        try {
            schema.validateSync(toValidate, { abortEarly: false });
        } catch (err) {
            if (err instanceof Yup.ValidationError) {
                if (err.inner) {
                    err.inner.forEach((e) => {
                        if (e.path) errors[e.path] = e.message;
                    });
                } else if (err.path) {
                    errors[err.path] = err.message;
                }
            }
        }
        return errors;
    }, [overlay, source, allowedSourceIds, t, isRemote, pendingAttrName, pendingAttrValue]);

    // Pending attribute errors only block save once their field has been
    // touched — this prevents the form from going invalid the instant the
    // user starts typing in one add-row field. Committed attribute errors
    // (from Yup.lazy) always block save immediately.
    const isFormValid = Object.keys(validationErrors).every(
        (key) => PENDING_ATTR_FIELDS.has(key) && !touchedFields.has(key),
    );

    const visibleErrors = Object.fromEntries(
        Object.entries(validationErrors).filter(([key]) => touchedFields.has(key)),
    );

    const selectedLayerId = source.source === "local" ? null : source.source;
    const isTargetLayerHidden = selectedLayerId ? disabledSources.has(selectedLayerId) : false;

    const staleStartTime = useMemo(
        () =>
            details.timestampz.stale == null
                ? undefined
                : DateTime.fromMillis(details.timestampz.stale, { zone: timezone }),
        [details.timestampz.stale, timezone],
    );
    const startStartTime = useMemo(
        () =>
            details.timestampz.start == null
                ? DateTime.now().setZone(timezone)
                : DateTime.fromMillis(details.timestampz.start, { zone: timezone }),
        [details.timestampz.start, timezone],
    );

    const stalePickerStartTime = useMemo(
        () =>
            !staleStartTime || staleStartTime.toMillis() === neverStale
                ? DateTime.fromMillis(defaultStale(), { zone: timezone })
                : staleStartTime,
        [staleStartTime, timezone],
    );
    // Domain floor ("not before now"), not a calendar bound — and not threaded
    // into `startTime`, so recomputing it on every render never moves the start time.
    const staleMin = DateTime.now();

    // Hint under the combobox for the locked / optional states. The move
    // consequence hint renders under the checkbox that triggers it instead —
    // once the field is unlocked, no hint sits between field and checkbox.
    const layerHint = !isLayerFieldEditable
        ? null
        : isRemote
          ? null
          : t("events.broadcastLayerHint");

    const doSave = async () => {
        setIsSaving(true);
        try {
            // A move is not a delete followed by a save: `useEventSave` owns both
            // halves so the delete is scoped to the server (the element has to
            // survive locally for the re-broadcast to re-key and re-select it)
            // and a failure anywhere aborts the whole save.
            await save();
            showToast({
                type: "success",
                title: t("events.eventSaved"),
                description: t("events.eventSavedDesc"),
            });
        } catch (error) {
            // Real API failures surface the server's message; internal invariant
            // errors (e.g. "No geojson to save") stay out of the UI behind a
            // translated generic fallback. Raw error is kept for DEV diagnosis.
            if (import.meta.env.DEV) logger.error("[events] save failed", error);
            showToast({
                type: "error",
                title: t("events.saveFailed"),
                description:
                    // A failed move already committed its delete — the message
                    // must say the event is gone from its old layer, not imply
                    // the save changed nothing.
                    error instanceof MoveRebroadcastError
                        ? t("events.moveRebroadcastFailed")
                        : error instanceof ApiError
                          ? getErrorMessage(error, t("events.failedToSave"))
                          : t("events.failedToSave"),
            });
        } finally {
            setIsSaving(false);
        }
    };

    const handleSave = () => {
        // Auto-commit the pending add row if both fields have content.
        // The user may type name + value and click Save without pressing
        // Enter or +. Since the overlay is read via getState() at save
        // time, this synchronous write is visible to the save callback.
        const trimmedName = pendingAttrName.trim();
        const trimmedValue = pendingAttrValue.trim();
        if (trimmedName && trimmedValue) {
            const currentAttrs =
                (useEventsEditingStore.getState().overlay?.attributes as Record<string, unknown>) ??
                (source.attributes as Record<string, unknown>) ??
                {};
            setField(["attributes"], { ...currentAttrs, [trimmedName]: trimmedValue });
            setPendingAttrName("");
            setPendingAttrValue("");
        }

        if (isTargetLayerHidden && !isDismissed(HIDDEN_LAYER_DISMISS_ID)) {
            setConfirmOpen(true);
            return;
        }
        doSave();
    };

    return (
        <>
            <ConfirmDialog
                open={confirmOpen}
                onClose={() => setConfirmOpen(false)}
                onConfirm={() => {
                    setConfirmOpen(false);
                    doSave();
                }}
                title={t("events.hiddenLayerConfirmTitle")}
                message={t("events.hiddenLayerConfirmMessage", {
                    layerName:
                        (layers ?? []).find((l) => l.layerId === selectedLayerId)?.layerName ??
                        selectedLayerId,
                })}
                confirmLabel={t("events.hiddenLayerConfirmAction")}
                isDestructive={false}
                dismissible
                onDismiss={() => dismiss(HIDDEN_LAYER_DISMISS_ID)}
            />
            <Flex direction="column" w="full" h="full">
                <CollapsibleSections>
                    {/* The same sections as the event's Info tab. */}
                    <VStack
                        gap="0"
                        w="full"
                        flex="1"
                        overflowY="auto"
                        pb="2"
                        align="stretch"
                        css={COLLAPSIBLE_SECTION_LIST_CSS}
                    >
                        <FormSection heading={t("events.identity")}>
                            {/* Display Name */}
                            <FormRow
                                label={t("events.displayName")}
                                error={visibleErrors.displayName}
                            >
                                <Input
                                    size="panel"
                                    variant="flushed"
                                    color="bg.contrast"
                                    placeholder={details.displayName}
                                    defaultValue={details.displayName}
                                    onChange={(e) => {
                                        markTouched("displayName");
                                        setField(["displayName"], e.target.value);
                                    }}
                                    disabled={isSaving}
                                />
                            </FormRow>

                            {/* Broadcast Layer */}
                            <FormRow
                                label={t("events.broadcastLayer")}
                                error={visibleErrors.source}
                                below={
                                    <>
                                        {visibleErrors.source ? null : isTargetLayerHidden ? (
                                            <HStack gap="1" mt="1" align="start">
                                                <Icon color="fg.warning" mt="0.5">
                                                    <LuTriangleAlert size={12} />
                                                </Icon>
                                                <Text color="fg.warning" fontSize="xs">
                                                    {t("events.hiddenLayerWarning")}
                                                </Text>
                                            </HStack>
                                        ) : layerHint ? (
                                            <Text fontSize="xs" opacity={0.5} mt="1">
                                                {layerHint}
                                            </Text>
                                        ) : null}
                                        {isNew && (
                                            <OcTooltip
                                                uppercase={false}
                                                contentProps={{ maxW: "xs", fontWeight: "normal" }}
                                                content={t("events.defaultLayerTooltip")}
                                            >
                                                <Checkbox.Root
                                                    size="xs"
                                                    mt="2"
                                                    checked={
                                                        !!selectedLayerId &&
                                                        selectedLayerId === defaultLayerId
                                                    }
                                                    disabled={isSaving || !selectedLayerId}
                                                    onCheckedChange={(v) =>
                                                        setDefaultLayerId(
                                                            v.checked ? selectedLayerId : null,
                                                        )
                                                    }
                                                >
                                                    <Checkbox.HiddenInput />
                                                    <Checkbox.Control />
                                                    <Checkbox.Label>
                                                        {t("events.defaultLayer")}
                                                    </Checkbox.Label>
                                                </Checkbox.Root>
                                            </OcTooltip>
                                        )}
                                        {canMove && (
                                            <>
                                                <Checkbox.Root
                                                    size="xs"
                                                    mt="2"
                                                    checked={move}
                                                    disabled={isSaving}
                                                    onCheckedChange={(v) => {
                                                        const checked = !!v.checked;
                                                        setMove(checked);
                                                        // Unchecking re-locks the field, so drop any
                                                        // target the user picked while it was open —
                                                        // a leftover override would otherwise ride
                                                        // along into the patch as a bogus source.
                                                        if (!checked) {
                                                            deleteField(["source"]);
                                                            unmarkTouched(["source"]);
                                                        }
                                                    }}
                                                >
                                                    <Checkbox.HiddenInput />
                                                    <Checkbox.Control />
                                                    <Checkbox.Label>
                                                        {t("events.moveToLayer")}
                                                    </Checkbox.Label>
                                                </Checkbox.Root>
                                                <Text fontSize="xs" opacity={0.5} mt="1">
                                                    {t("events.layerMoveHint")}
                                                </Text>
                                            </>
                                        )}
                                    </>
                                }
                            >
                                <LayerComboBox
                                    // Remount on lock-state change: the internal input text does not
                                    // re-sync when the value is reset programmatically (unchecking the
                                    // move box), which left a locked field rendering blank.
                                    key={isLayerFieldEditable ? "unlocked" : "locked"}
                                    storageKey="events:recent-layers"
                                    size="panel"
                                    variant="flushed"
                                    value={source.source === "local" ? "" : source.source}
                                    onValueChange={(v) => {
                                        markTouched("source");
                                        setField(["source"], v);
                                    }}
                                    disabled={isSaving || !isLayerFieldEditable}
                                    renderItem={(item) => (
                                        <Combobox.ItemText>
                                            {item.label}
                                            {disabledSources.has(item.value) && (
                                                <Text
                                                    as="span"
                                                    fontSize="2xs"
                                                    color="fg.warning"
                                                    ml="1"
                                                >
                                                    ({t("common:hidden")})
                                                </Text>
                                            )}
                                        </Combobox.ItemText>
                                    )}
                                />
                            </FormRow>
                        </FormSection>

                        {pickedElement && (
                            <FormSection heading={t("events.coordinates")}>
                                <GeometryEditForms
                                    element={pickedElement}
                                    editability={editability}
                                />
                            </FormSection>
                        )}

                        <FormSection heading={t("events.timestamps")}>
                            {/* Start Time */}
                            <FormRow label={t("events.startTime")}>
                                <OcDateTimePicker
                                    disabled={isSaving}
                                    inputProps={COMPACT_PICKER_INPUT}
                                    min={DateTime.local(2020, 1, 1)}
                                    max={DateTime.local(2100, 1, 1)}
                                    startTime={startStartTime}
                                    onChange={(date) =>
                                        setField(["timestampz", "start"], date.toMillis())
                                    }
                                    timezone={timezone}
                                />
                            </FormRow>

                            {/* Stale Time */}
                            <FormRow
                                label={t("events.staleTime")}
                                below={
                                    <>
                                        <Checkbox.Root
                                            size="xs"
                                            checked={never}
                                            onCheckedChange={(v) => {
                                                if (v.checked) {
                                                    setField(["timestampz", "stale"], neverStale);
                                                } else {
                                                    setField(
                                                        ["timestampz", "stale"],
                                                        defaultStale(),
                                                    );
                                                }
                                                setNever(v.checked as boolean);
                                            }}
                                        >
                                            <Checkbox.HiddenInput />
                                            <Checkbox.Control />
                                            <Checkbox.Label>
                                                {t("events.neverGoesStale")}
                                            </Checkbox.Label>
                                        </Checkbox.Root>
                                    </>
                                }
                            >
                                <Box>
                                    <OcDateTimePicker
                                        key={never ? "disabled" : "active"}
                                        inputProps={COMPACT_PICKER_INPUT}
                                        min={staleMin}
                                        max={DateTime.local(2100, 1, 1)}
                                        startTime={stalePickerStartTime}
                                        disabled={never}
                                        onChange={(date) => {
                                            setField(["timestampz", "stale"], date.toMillis());
                                        }}
                                        timezone={timezone}
                                    />
                                </Box>
                            </FormRow>
                        </FormSection>

                        <FormSection heading={t("events.attributes")}>
                            <AttributesEditor
                                attributes={(source.attributes as Record<string, unknown>) ?? {}}
                                attributeErrors={validationErrors}
                                pendingName={pendingAttrName}
                                pendingValue={pendingAttrValue}
                                onPendingNameChange={setPendingAttrName}
                                onPendingValueChange={setPendingAttrValue}
                                pendingNameError={visibleErrors.pendingAttrName}
                                pendingValueError={visibleErrors.pendingAttrValue}
                                onMarkTouched={markTouched}
                            />
                        </FormSection>
                    </VStack>
                </CollapsibleSections>

                {/* Sticky Save/Cancel */}
                <HStack w="full" pt="2" flexShrink={0}>
                    <Button
                        onClick={() => cancel(interaction)}
                        variant="outline"
                        size="panel"
                        flex="1"
                    >
                        {t("common:cancel")}
                    </Button>
                    <Button
                        onClick={handleSave}
                        variant="solid"
                        colorPalette="brand"
                        size="panel"
                        flex="1"
                        loading={isSaving}
                        disabled={!isFormValid}
                    >
                        {t("common:save")}
                    </Button>
                </HStack>
            </Flex>
        </>
    );
}
