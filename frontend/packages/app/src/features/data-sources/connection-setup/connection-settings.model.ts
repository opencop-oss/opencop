// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type {
    ApiErrorDetail,
    ConnectionSettingsValues,
    SettingsField,
    SettingsFieldKind,
    SettingsSection,
} from "@opencop/api";
import type { TFunction } from "i18next";
import { Duration } from "luxon";

/** Core's code for settings that broke one or more rules, each listed in the error's `details`. */
export const INVALID_SETTINGS_CODE = "INVALID_CONNECTION_SETTINGS";

/** Core's codes for a per-setting rule that the form also checks, as a `details[].code`. */
export const SETTING_VIOLATION_CODES = {
    tooLong: "TOO_LONG",
    belowMinimum: "BELOW_MINIMUM",
    aboveMaximum: "ABOVE_MAXIMUM",
} as const;

/** Units a duration setting is entered in, largest first. */
export const DURATION_UNITS = ["hours", "minutes", "seconds"] as const;
export type DurationUnit = (typeof DURATION_UNITS)[number];

/** A duration as the user types it: the amount stays text so a half-typed value survives a re-render. */
export interface DurationInput {
    amount: string;
    unit: DurationUnit;
}

/**
 * One setting's form value. TEXT, NUMBER and CHOICE are held as text and BOOLEAN as a flag;
 * NUMBER becomes a JSON number, and DURATION an ISO-8601 string, only on the way out.
 */
export type SettingFormValue = string | boolean | DurationInput;

/** Form values of every setting, keyed by section then field like the request's `settings`. */
export type SettingsFormValues = Record<string, Record<string, SettingFormValue>>;

/** Every kind this build can show; a kind added to `SettingsFieldKind` fails the build here. */
const KNOWN_KINDS: Record<SettingsFieldKind, true> = {
    TEXT: true,
    NUMBER: true,
    BOOLEAN: true,
    DURATION: true,
    CHOICE: true,
};

/** False for a kind newer than this build, which the wizard shows but never sends. */
export function isKnownSettingKind(field: SettingsField): boolean {
    return Object.hasOwn(KNOWN_KINDS, field.kind);
}

function durationMillis(iso: string): number | undefined {
    const duration = Duration.fromISO(iso);
    return duration.isValid ? duration.as("milliseconds") : undefined;
}

/** An ISO-8601 duration in the largest unit that holds it whole, falling back to seconds. */
export function toDurationInput(iso: string): DurationInput {
    const millis = durationMillis(iso) ?? 0;
    const unit =
        DURATION_UNITS.find((candidate) => {
            const amount = Duration.fromObject({ [candidate]: 1 }).as("milliseconds");
            return millis > 0 && millis % amount === 0;
        }) ?? "seconds";
    return { amount: String(Duration.fromMillis(millis).as(unit)), unit };
}

function parseAmount(text: string): number | undefined {
    const trimmed = text.trim();
    if (trimmed === "") return undefined;
    const value = Number(trimmed);
    return Number.isFinite(value) ? value : undefined;
}

/**
 * A typed duration as ISO-8601 seconds (`PT90S`), the form Core's parser accepts for any amount,
 * or `undefined` when the amount is not a number.
 */
export function fromDurationInput({ amount, unit }: DurationInput): string | undefined {
    const value = parseAmount(amount);
    if (value === undefined) return undefined;
    return (
        Duration.fromObject({ [unit]: value })
            .shiftTo("seconds")
            .toISO() ?? undefined
    );
}

/**
 * A duration for display, in the largest units that read naturally (`2 minutes`), in the browser's
 * locale like the app's other luxon output. A zero length is shown unscaled, since rescaling
 * drops every unit and would leave empty text.
 */
export function formatDuration(iso: string): string {
    const duration = Duration.fromISO(iso);
    if (!duration.isValid) return iso;
    const rescaled = duration.rescale();
    return (rescaled.toMillis() === 0 ? duration : rescaled).toHuman();
}

/**
 * A setting's wire value for reading: durations in natural units, booleans through `flag` (the
 * caller's translated Yes/No), the rest as declared.
 */
export function formatSettingValue(
    field: SettingsField,
    value: string | number | boolean,
    flag: (value: boolean) => string,
): string {
    if (typeof value === "boolean") return flag(value);
    if (field.kind === "DURATION" && typeof value === "string") return formatDuration(value);
    return String(value);
}

/** The form value a setting starts at: its declared default, or `stored` when it has one. */
export function settingFormValue(
    field: SettingsField,
    stored?: string | number | boolean,
): SettingFormValue | undefined {
    const value = stored ?? field.default;
    switch (field.kind) {
        case "TEXT":
        case "CHOICE":
        case "NUMBER":
            return String(value);
        case "BOOLEAN":
            return typeof value === "boolean" ? value : field.default;
        case "DURATION":
            return toDurationInput(String(value));
        default:
            // A newer kind is tolerated at runtime; adding one to the union fails the build here.
            field satisfies never;
            return undefined;
    }
}

/**
 * Every known setting as a form value, keyed by section then field: its stored override when it has
 * one, else its default.
 */
export function settingsDefaults(
    sections: SettingsSection[],
    overrides?: ConnectionSettingsValues | null,
): SettingsFormValues {
    return Object.fromEntries(
        sections.map((section) => [
            section.name,
            Object.fromEntries(
                section.fields.flatMap((field) => {
                    const value = settingFormValue(field, overrides?.[section.name]?.[field.name]);
                    return value === undefined ? [] : [[field.name, value]];
                }),
            ),
        ]),
    );
}

/**
 * The overrides to store for an existing connection, which replace its whole document, or `null`
 * to clear them. A stored value the form can't speak for is kept rather than dropped: one of a kind
 * this build can't edit, and one whose controlling switch is off, which the form neither checks
 * nor sends.
 */
export function settingsReplacement(
    sections: SettingsSection[],
    values: SettingsFormValues | undefined,
    overrides?: ConnectionSettingsValues | null,
): ConnectionSettingsValues | null {
    const replacement: ConnectionSettingsValues = { ...changedSettings(sections, values) };
    for (const section of sections) {
        for (const field of section.fields) {
            const stored = overrides?.[section.name]?.[field.name];
            if (stored === undefined) continue;
            if (isKnownSettingKind(field) && isSettingEnabled(section, field, values)) continue;
            replacement[section.name] = { ...replacement[section.name], [field.name]: stored };
        }
    }
    return Object.keys(replacement).length > 0 ? replacement : null;
}

/** The form fields settings occupy in the creation wizard. */
export interface ConnectionSettingsFormValues {
    /** The integration's declared settings; see {@link settingsDefaults}. */
    settings: SettingsFormValues;
    /** Names of the sections whose Customize switch is on; the rest stay on their defaults. */
    customizedSections: string[];
}

/**
 * The form fields a setting's own control reads and writes, in the wizard and on an existing
 * connection alike. An existing connection's form holds only these: it has no Customize switch.
 */
export type SettingFieldFormValues = Pick<ConnectionSettingsFormValues, "settings">;

/** A setting's form value as Core takes it, or `undefined` when it cannot be sent as typed. */
function settingWireValue(
    field: SettingsField,
    value: SettingFormValue | undefined,
): string | number | boolean | undefined {
    if (value === undefined) return undefined;
    switch (field.kind) {
        case "TEXT":
        case "CHOICE":
            return typeof value === "string" ? value : undefined;
        case "NUMBER":
            return typeof value === "string" ? parseAmount(value) : undefined;
        case "BOOLEAN":
            return typeof value === "boolean" ? value : undefined;
        case "DURATION":
            return typeof value === "object" ? fromDurationInput(value) : undefined;
        default:
            field satisfies never;
            return undefined;
    }
}

/** A BOOLEAN setting: a switch, which may control other settings of its section. */
export type SettingsSwitch = Extract<SettingsField, { kind: "BOOLEAN" }>;

/** The switch of the section that lists `field` among the settings it controls, if any. */
export function controllingSwitch(
    section: SettingsSection,
    field: SettingsField,
): SettingsSwitch | undefined {
    return section.fields.find(
        (candidate): candidate is SettingsSwitch =>
            candidate.kind === "BOOLEAN" && !!candidate.controls?.includes(field.name),
    );
}

/**
 * True for a switch that controls exactly one declared setting of its section, which the form
 * shows as a checkbox in front of that setting rather than as a switch of its own.
 */
export function isInlineSwitch(section: SettingsSection, field: SettingsField): boolean {
    if (field.kind !== "BOOLEAN" || field.controls?.length !== 1) return false;
    const [controlled] = field.controls;
    return section.fields.some(
        (candidate) =>
            candidate.name === controlled &&
            candidate.kind !== "BOOLEAN" &&
            isKnownSettingKind(candidate),
    );
}

/** Whether a switch is on: its form value once set, else its default. */
export function isSwitchOn(toggle: SettingsSwitch, value: SettingFormValue | undefined): boolean {
    return typeof value === "boolean" ? value : toggle.default;
}

/**
 * False while the switch controlling a setting is off, making the setting moot. A setting no
 * switch controls always applies; an unset switch counts as its default.
 */
export function isSettingEnabled(
    section: SettingsSection,
    field: SettingsField,
    values: SettingsFormValues | undefined,
): boolean {
    const toggle = controllingSwitch(section, field);
    return toggle ? isSwitchOn(toggle, values?.[section.name]?.[toggle.name]) : true;
}

/** True when a wire value means the same as the setting's default; durations compare by length. */
function isDefault(field: SettingsField, wire: string | number | boolean): boolean {
    if (field.kind === "DURATION" && typeof wire === "string") {
        return durationMillis(wire) === durationMillis(field.default);
    }
    return wire === field.default;
}

/**
 * Only the settings whose value differs from the default, keyed by section then field, or
 * `undefined` when none do, so an untouched form sends no `settings` and inherits every default.
 * A setting whose controlling switch is off is left out, and so is a value that cannot be sent as
 * typed; the form's rules stop the latter before submit. Sections whose Customize is off are not
 * consulted: turning it off writes every default back, so their values never differ.
 */
export function changedSettings(
    sections: SettingsSection[],
    values: SettingsFormValues | undefined,
): ConnectionSettingsValues | undefined {
    const changed = Object.fromEntries(
        sections.flatMap((section) => {
            const fields = Object.fromEntries(
                section.fields.flatMap((field) => {
                    if (!isSettingEnabled(section, field, values)) return [];
                    const wire = settingWireValue(field, values?.[section.name]?.[field.name]);
                    return wire === undefined || isDefault(field, wire) ? [] : [[field.name, wire]];
                }),
            );
            return Object.keys(fields).length > 0 ? [[section.name, fields]] : [];
        }),
    );
    return Object.keys(changed).length > 0 ? changed : undefined;
}

/** One setting as Review shows it: the value the connection will use, and whether it is the default. */
export interface SettingReviewRow {
    field: SettingsField;
    value: string | number | boolean;
    /** True when nothing overrides it, so the deployment default applies. */
    isDefault: boolean;
}

/** One section on Review: every setting of a customized section, none of an uncustomized one. */
export interface SettingsReviewSection {
    section: SettingsSection;
    customized: boolean;
    rows: SettingReviewRow[];
}

/**
 * What each section will use, for Review. A customized section lists every setting this build
 * knows; one whose value is not sent ({@link changedSettings} leaves it out: unchanged, switched
 * off, or not sendable as typed) shows its default, so Review and the request always agree.
 */
export function settingsReview(
    sections: SettingsSection[],
    values: SettingsFormValues | undefined,
    customized: readonly string[],
): SettingsReviewSection[] {
    return sections.map((section) => {
        const isCustomized = customized.includes(section.name);
        const rows = isCustomized
            ? section.fields.filter(isKnownSettingKind).map((field): SettingReviewRow => {
                  const wire = isSettingEnabled(section, field, values)
                      ? settingWireValue(field, values?.[section.name]?.[field.name])
                      : undefined;
                  return wire === undefined || isDefault(field, wire)
                      ? { field, value: field.default, isDefault: true }
                      : { field, value: wire, isDefault: false };
              })
            : [];
        return { section, customized: isCustomized, rows };
    });
}

/** Why a typed setting cannot be sent; bounds are already formatted for display. */
export type SettingViolation =
    | { rule: "required" }
    | { rule: "notNumber" }
    | { rule: "notWholeNumber" }
    | { rule: "belowMin"; bound: string }
    | { rule: "aboveMax"; bound: string }
    | { rule: "tooLong"; max: number };

/**
 * The first rule a typed setting breaks, mirroring the checks Core makes, or `undefined` when it
 * may be sent. Rules spanning several settings are Core's alone and arrive as server errors.
 */
export function settingViolation(
    field: SettingsField,
    value: SettingFormValue | undefined,
): SettingViolation | undefined {
    switch (field.kind) {
        case "TEXT": {
            const text = typeof value === "string" ? value : "";
            if (text.trim() === "") return { rule: "required" };
            if (text.length > field.maxLength) return { rule: "tooLong", max: field.maxLength };
            return undefined;
        }
        case "NUMBER": {
            const text = typeof value === "string" ? value : "";
            if (text.trim() === "") return { rule: "required" };
            const number = parseAmount(text);
            if (number === undefined) return { rule: "notNumber" };
            if (field.integer && !Number.isInteger(number)) return { rule: "notWholeNumber" };
            if (field.min !== undefined && number < field.min) {
                return { rule: "belowMin", bound: String(field.min) };
            }
            if (field.max !== undefined && number > field.max) {
                return { rule: "aboveMax", bound: String(field.max) };
            }
            return undefined;
        }
        case "DURATION": {
            const amount = typeof value === "object" ? value.amount : "";
            if (amount.trim() === "") return { rule: "required" };
            const iso = typeof value === "object" ? fromDurationInput(value) : undefined;
            const millis = iso === undefined ? undefined : durationMillis(iso);
            if (millis === undefined) return { rule: "notNumber" };
            if (field.min && millis < (durationMillis(field.min) ?? -Infinity)) {
                return { rule: "belowMin", bound: formatDuration(field.min) };
            }
            if (field.max && millis > (durationMillis(field.max) ?? Infinity)) {
                return { rule: "aboveMax", bound: formatDuration(field.max) };
            }
            return undefined;
        }
        case "CHOICE":
            return typeof value === "string" && field.options.includes(value)
                ? undefined
                : { rule: "required" };
        case "BOOLEAN":
            return undefined;
        default:
            field satisfies never;
            return undefined;
    }
}

/** The message for a broken setting rule, naming the setting by its label. */
export function settingViolationMessage(
    violation: SettingViolation,
    label: string,
    t: TFunction,
): string {
    switch (violation.rule) {
        case "required":
            return t("connectionSetup.fieldRequired", { label });
        case "notNumber":
            return t("connectionSetup.settings.notNumber", { label });
        case "notWholeNumber":
            return t("connectionSetup.settings.notWholeNumber", { label });
        case "belowMin":
            return t("connectionSetup.settings.belowMin", { label, min: violation.bound });
        case "aboveMax":
            return t("connectionSetup.settings.aboveMax", { label, max: violation.bound });
        case "tooLong":
            return t("connectionSetup.settings.tooLong", { label, max: violation.max });
    }
}

/** A NUMBER or DURATION setting's declared bound as the user reads it, if it has one. */
function settingBound(field: SettingsField, bound: "min" | "max"): string | undefined {
    if (field.kind === "NUMBER") {
        const value = field[bound];
        return value === undefined ? undefined : String(value);
    }
    if (field.kind === "DURATION") {
        const iso = field[bound];
        return iso ? formatDuration(iso) : undefined;
    }
    return undefined;
}

/** Core's per-setting violation codes, as the rule the form also checks, when it is one. */
function serverSettingViolation(field: SettingsField, code: string): SettingViolation | undefined {
    switch (code) {
        case SETTING_VIOLATION_CODES.tooLong:
            return field.kind === "TEXT" ? { rule: "tooLong", max: field.maxLength } : undefined;
        case SETTING_VIOLATION_CODES.belowMinimum: {
            const bound = settingBound(field, "min");
            return bound === undefined ? undefined : { rule: "belowMin", bound };
        }
        case SETTING_VIOLATION_CODES.aboveMaximum: {
            const bound = settingBound(field, "max");
            return bound === undefined ? undefined : { rule: "aboveMax", bound };
        }
        default:
            return undefined;
    }
}

/**
 * A violation Core reported on a setting, as the form's own message for the same rule: in the
 * user's language, with the setting's label and bound. Undefined when the form doesn't check that
 * rule, leaving Core's text, which is English and may carry raw values (`PT30S`).
 */
export function localizedSettingRejection(
    sections: SettingsSection[],
    target: { section: string; field: string },
    detail: ApiErrorDetail,
    t: TFunction,
): string | undefined {
    const field = sections
        .find((section) => section.name === target.section)
        ?.fields.find((candidate) => candidate.name === target.field);
    const violation = field && serverSettingViolation(field, detail.code);
    return field && violation ? settingViolationMessage(violation, field.label, t) : undefined;
}

/**
 * The section and field a server violation's `target` (`section.field`) names, when both are
 * declared settings this build can show; a section-only or unknown target has no input to land on.
 */
export function settingsErrorTarget(
    sections: SettingsSection[],
    target: string | undefined,
): { section: string; field: string } | undefined {
    if (!target) return undefined;
    const dot = target.indexOf(".");
    if (dot < 0) return undefined;
    const section = target.slice(0, dot);
    const field = target.slice(dot + 1);
    const declared = sections
        .find((candidate) => candidate.name === section)
        ?.fields.find((candidate) => candidate.name === field);
    return declared && isKnownSettingKind(declared) ? { section, field } : undefined;
}
