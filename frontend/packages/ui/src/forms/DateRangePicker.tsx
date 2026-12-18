// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    Box,
    Button,
    HStack,
    Input,
    Popover,
    Portal,
    VisuallyHidden,
    VStack,
} from "@chakra-ui/react";
import { DateTime } from "luxon";
import { useId, useMemo, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { MdCalendarMonth } from "react-icons/md";
import { formatRangeBounds } from "./date-range-picker.util";
import { OcDateTimePicker } from "./OcDateTimePicker";
import { OcInputLabel } from "./OcInputLabel";

const POPOVER_Z_INDEX = 1500;

// Presets seed concrete timestamps at click time — they don't auto-refresh.
const QUICK_SELECTS = [
    { hours: 1, i18nKey: "ui:dateRangePicker.preset1h", fallback: "Last hour" },
    { hours: 6, i18nKey: "ui:dateRangePicker.preset6h", fallback: "Last 6 hours" },
    { hours: 24, i18nKey: "ui:dateRangePicker.preset24h", fallback: "Last 24 hours" },
    { hours: 168, i18nKey: "ui:dateRangePicker.preset7d", fallback: "Last 7 days" },
    { hours: 720, i18nKey: "ui:dateRangePicker.preset30d", fallback: "Last 30 days" },
] as const;

export interface DateRangePickerProps {
    /** The range's start, ISO-8601, or null while none is chosen. */
    from: string | null;
    /** The range's end, ISO-8601, or null while none is chosen. */
    to: string | null;
    /**
     * Called with both bounds, ISO-8601, whenever a quick select or either field sets them. A
     * typed Start or End is reported only once the other bound is set, so a caller starting at
     * `null` gets its first range from a quick select.
     */
    onChange: (from: string, to: string) => void;
    /** IANA timezone the trigger and fields show times in. Defaults to the browser's. */
    timezone?: string;
    /**
     * A limit on the pair that the caller enforces, such as a longest allowed range; omitted
     * while the range is within it. Shown under the field the operator edited last, so it
     * appears once, marks the trigger invalid, and is the trigger's accessible description, so the
     * reason is available while the popover is closed. The picker itself never clamps a range.
     */
    rangeError?: string;
}

/**
 * A date range: a read-only trigger showing `start -> end`, opening a popover with Quick select
 * (each preset sets concrete times ending now, and closes the popover) and Custom (typeable start
 * and end fields that apply as they change). Start must precede end; any other limit is the
 * caller's, passed as `rangeError`. Fields are mounted afresh on each open, so an abandoned
 * invalid entry doesn't come back.
 *
 * Only past ranges can be chosen: neither field accepts a time later than when the popover
 * opened, nor one more than 10 years back, and every quick select is "last N hours", ending now.
 */
export function DateRangePicker({
    from,
    to,
    onChange,
    timezone,
    rangeError,
}: DateRangePickerProps): ReactElement {
    const { t } = useTranslation();
    const zone = timezone ?? "local";
    const [open, setOpen] = useState(false);
    // The fields' upper bound. Refreshed on each open, so a quick select made late in a long
    // session (which ends at click time) isn't later than the bound; held between opens so
    // OcDateTimePicker's `maxDt` memo stays stable while the popover is up.
    const [openedAt, setOpenedAt] = useState(() => DateTime.now());
    const errorId = useId();
    // Route `rangeError` to only the side the operator just touched,
    // avoiding a duplicate error on the other input.
    const [lastEdited, setLastEdited] = useState<"start" | "end" | null>(null);

    const fromDate = useMemo(
        () => (from ? DateTime.fromISO(from, { zone }) : undefined),
        [from, zone],
    );
    const toDate = useMemo(() => (to ? DateTime.fromISO(to, { zone }) : undefined), [to, zone]);
    // Calendar UI floor only — not a domain rule. 10 years keeps "prev month"
    // from scrolling toward year 1900.
    const pickerLowerBound = useMemo(() => DateTime.utc().minus({ years: 10 }), []);

    // Hard min/max enforce only the calendar floor and Start ≤ End. A caller's
    // limit is deliberately NOT clamped here — silent clamping is opaque to
    // operators. Instead it surfaces via `rangeError`, which paints the trigger
    // border red.
    const startAfterEnd = t(
        "ui:dateRangePicker.errorStartAfterEnd",
        "Start must be before end time.",
    );
    const endBeforeStart = t(
        "ui:dateRangePicker.errorEndBeforeStart",
        "End time must be after start time.",
    );

    // The picker doesn't know about the caller's limit; push it in via
    // `customError`, but only on the input the operator just edited.
    const startRangeError = rangeError && lastEdited === "start" ? rangeError : undefined;
    const endRangeError = rangeError && lastEdited === "end" ? rangeError : undefined;

    const { startLabel, endLabel } = useMemo(
        () => formatRangeBounds(from, to, zone),
        [from, to, zone],
    );

    const triggerText = useMemo(() => {
        if (startLabel && endLabel) return `${startLabel} -> ${endLabel}`;
        return t("ui:dateRangePicker.ariaLabel", "Select date range");
    }, [startLabel, endLabel, t]);

    const setOpenState = (next: boolean) => {
        if (next && !open) setOpenedAt(DateTime.now());
        setOpen(next);
    };

    const applyQuickSelect = (hours: number) => {
        const nowDt = DateTime.utc();
        const fromIso = nowDt.minus({ hours }).toISO();
        const toIso = nowDt.toISO();
        if (fromIso && toIso) onChange(fromIso, toIso);
        setOpen(false);
    };

    return (
        <Popover.Root
            open={open}
            onOpenChange={(e) => setOpenState(e.open)}
            positioning={{ placement: "bottom-start" }}
            modal={false}
            autoFocus={false}
            // Re-mount on each open so abandoned invalid input buffers in
            // the typeable pickers don't reappear on reopen.
            unmountOnExit
        >
            <Box pos="relative" w="17rem">
                <Popover.Trigger asChild>
                    <Input
                        readOnly
                        cursor="pointer"
                        size="xs"
                        bg="bg"
                        pl="7"
                        pr="2"
                        value={triggerText}
                        onClick={() => setOpenState(true)}
                        aria-haspopup="dialog"
                        aria-expanded={open}
                        aria-label={t("ui:dateRangePicker.ariaLabel", "Select date range")}
                        aria-invalid={rangeError ? true : undefined}
                        aria-describedby={rangeError ? errorId : undefined}
                        borderColor={rangeError ? "red.fg" : undefined}
                        _focus={rangeError ? { borderColor: "red.fg" } : undefined}
                        // While open, drop the cyan focus border so the
                        // popover (not the trigger) reads as the active
                        // surface; the glow stays via the Input recipe.
                        _open={{ borderColor: "border" }}
                    />
                </Popover.Trigger>
                <Box
                    aria-hidden="true"
                    pos="absolute"
                    left="2"
                    top="50%"
                    transform="translateY(-50%)"
                    color="fg.muted"
                    pointerEvents="none"
                    display="inline-flex"
                    alignItems="center"
                >
                    <MdCalendarMonth size={14} />
                </Box>
                {rangeError && <VisuallyHidden id={errorId}>{rangeError}</VisuallyHidden>}
            </Box>
            <Portal>
                <Popover.Positioner zIndex={POPOVER_Z_INDEX}>
                    <Popover.Content
                        bg="bg.glass"
                        backdropFilter="blur(4px)"
                        borderColor="border"
                        borderWidth="1px"
                        borderRadius="md"
                        boxShadow="md"
                        w="fit-content"
                        minW="0"
                        p="0"
                    >
                        <Popover.Body p="4">
                            <HStack align="stretch" gap="5">
                                <VStack
                                    role="group"
                                    aria-label={t("ui:dateRangePicker.quickSelect", "Quick select")}
                                    align="stretch"
                                    gap="0"
                                    minW="9rem"
                                >
                                    <OcInputLabel
                                        label={t("ui:dateRangePicker.quickSelect", "Quick select")}
                                        mb="2"
                                    />
                                    {QUICK_SELECTS.map((qs) => (
                                        <Button
                                            key={qs.hours}
                                            variant="plain"
                                            size="xs"
                                            px="0"
                                            py="1"
                                            justifyContent="flex-start"
                                            fontSize="sm"
                                            fontWeight="normal"
                                            color="cyan.300"
                                            _hover={{
                                                color: "cyan.200",
                                                textDecoration: "underline",
                                            }}
                                            onClick={() => applyQuickSelect(qs.hours)}
                                        >
                                            {t(qs.i18nKey, qs.fallback)}
                                        </Button>
                                    ))}
                                </VStack>

                                <Box w="1px" bg="border" alignSelf="stretch" />

                                <VStack align="stretch" gap="3" w="11rem">
                                    <OcInputLabel
                                        label={t("ui:dateRangePicker.custom", "Custom")}
                                        mb="0"
                                    />
                                    <Box>
                                        <OcInputLabel
                                            label={t("ui:dateRangePicker.start", "Start")}
                                            mb="1"
                                        />
                                        <OcDateTimePicker
                                            typeable
                                            min={pickerLowerBound}
                                            max={toDate ?? openedAt}
                                            startTime={fromDate}
                                            timezone={zone}
                                            onChange={(date) => {
                                                setLastEdited("start");
                                                if (to) onChange(date.toISO()!, to);
                                            }}
                                            inputProps={{
                                                size: "xs",
                                                bg: "bg",
                                                w: "11rem",
                                                "aria-label": t(
                                                    "ui:dateRangePicker.start",
                                                    "Start",
                                                ),
                                            }}
                                            errorMessages={{
                                                afterMax: startAfterEnd,
                                            }}
                                            customError={startRangeError}
                                        />
                                    </Box>
                                    <Box>
                                        <OcInputLabel
                                            label={t("ui:dateRangePicker.end", "End")}
                                            mb="1"
                                        />
                                        <OcDateTimePicker
                                            typeable
                                            min={fromDate ?? pickerLowerBound}
                                            max={openedAt}
                                            startTime={toDate}
                                            timezone={zone}
                                            onChange={(date) => {
                                                setLastEdited("end");
                                                if (from) onChange(from, date.toISO()!);
                                            }}
                                            inputProps={{
                                                size: "xs",
                                                bg: "bg",
                                                w: "11rem",
                                                "aria-label": t("ui:dateRangePicker.end", "End"),
                                            }}
                                            errorMessages={{
                                                beforeMin: endBeforeStart,
                                            }}
                                            customError={endRangeError}
                                        />
                                    </Box>
                                </VStack>
                            </HStack>
                        </Popover.Body>
                    </Popover.Content>
                </Popover.Positioner>
            </Portal>
        </Popover.Root>
    );
}
