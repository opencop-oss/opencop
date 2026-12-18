// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { SettingsField, SettingsSection } from "@opencop/api";
import { describe, expect, it } from "vitest";
import {
    changedSettings,
    settingsReview,
    isInlineSwitch,
    isSettingEnabled,
    formatDuration,
    fromDurationInput,
    isSwitchOn,
    settingViolation,
    type SettingsSwitch,
    settingsDefaults,
    settingsReplacement,
    settingsErrorTarget,
    toDurationInput,
} from "./connection-settings.model";

const PING: SettingsField = {
    name: "pingThreshold",
    kind: "DURATION",
    label: "Ping after idle for",
    min: "PT30S",
    max: "PT10M",
    default: "PT30S",
};
const LATITUDE: SettingsField = {
    name: "latitude",
    kind: "NUMBER",
    label: "Latitude",
    min: -90,
    max: 90,
    integer: false,
    default: 0,
};
const PRIORITY: SettingsField = {
    name: "priority",
    kind: "NUMBER",
    label: "Priority",
    min: 1,
    max: 10,
    integer: true,
    default: 5,
};
const CALLSIGN: SettingsField = {
    name: "callsign",
    kind: "TEXT",
    label: "Callsign",
    maxLength: 8,
    default: "OpenCOP",
};
const ENABLED: SettingsField = {
    name: "enabled",
    kind: "BOOLEAN",
    label: "Announce",
    default: true,
};
const GROUP: SettingsField = {
    name: "group",
    kind: "CHOICE",
    label: "Team color",
    options: ["Cyan", "Red"],
    default: "Cyan",
};
/** A kind newer than this build, as a later Core might declare it. */
const FUTURE = {
    name: "area",
    kind: "POLYGON",
    label: "Area",
    default: "",
} as unknown as SettingsField;

const SECTIONS: SettingsSection[] = [
    { name: "heartbeat", label: "Heartbeat", fields: [PING] },
    {
        name: "presence",
        label: "Presence",
        fields: [LATITUDE, PRIORITY, CALLSIGN, ENABLED, GROUP, FUTURE],
    },
];

describe("duration input", () => {
    it("shows a duration in the largest unit that holds it whole", () => {
        expect(toDurationInput("PT30S")).toEqual({ amount: "30", unit: "seconds" });
        expect(toDurationInput("PT120S")).toEqual({ amount: "2", unit: "minutes" });
        expect(toDurationInput("PT1H")).toEqual({ amount: "1", unit: "hours" });
        expect(toDurationInput("PT90S")).toEqual({ amount: "90", unit: "seconds" });
    });

    it("sends a typed duration as ISO-8601 seconds, whatever unit it was typed in", () => {
        expect(fromDurationInput({ amount: "2", unit: "minutes" })).toBe("PT120S");
        expect(fromDurationInput({ amount: "1.5", unit: "minutes" })).toBe("PT90S");
        expect(fromDurationInput({ amount: "", unit: "minutes" })).toBeUndefined();
        expect(fromDurationInput({ amount: "soon", unit: "minutes" })).toBeUndefined();
    });

    it("formats a duration for reading", () => {
        expect(formatDuration("PT120S")).toBe("2 minutes");
    });

    it("reads and enters a zero length in seconds rather than as empty text or hours", () => {
        expect(formatDuration("PT0S")).toBe("0 seconds");
        expect(toDurationInput("PT0S")).toEqual({ amount: "0", unit: "seconds" });
    });
});

describe("settingsDefaults", () => {
    it("starts every setting this build knows at its default", () => {
        expect(settingsDefaults(SECTIONS)).toEqual({
            heartbeat: { pingThreshold: { amount: "30", unit: "seconds" } },
            presence: {
                latitude: "0",
                priority: "5",
                callsign: "OpenCOP",
                enabled: true,
                group: "Cyan",
            },
        });
    });
});

describe("settings of an existing connection", () => {
    const STORED_SECTIONS = [
        {
            name: "heartbeat",
            label: "Heartbeat",
            fields: [
                { name: "ping", label: "Ping", kind: "DURATION", default: "PT30S" },
                { name: "future", label: "Future", kind: "HOLOGRAM", default: "x" },
            ],
        },
        {
            name: "presence",
            label: "Presence",
            fields: [
                { name: "callsign", label: "Callsign", kind: "TEXT", default: "COP", maxLength: 9 },
            ],
        },
    ] as unknown as SettingsSection[];

    it("starts the form from the overrides, else the defaults", () => {
        expect(settingsDefaults(STORED_SECTIONS, { heartbeat: { ping: "PT90S" } })).toEqual({
            heartbeat: { ping: { amount: "90", unit: "seconds" } },
            presence: { callsign: "COP" },
        });
    });

    it("replaces with what differs from the defaults, or null when nothing does", () => {
        const values = settingsDefaults(STORED_SECTIONS);
        expect(
            settingsReplacement(STORED_SECTIONS, values, { presence: { callsign: "HAWK" } }),
        ).toBeNull();
        expect(
            settingsReplacement(STORED_SECTIONS, { ...values, presence: { callsign: "HAWK" } }),
        ).toEqual({ presence: { callsign: "HAWK" } });
    });

    it("keeps a stored value of a kind this build can't edit", () => {
        expect(
            settingsReplacement(STORED_SECTIONS, settingsDefaults(STORED_SECTIONS), {
                heartbeat: { future: "y" },
            }),
        ).toEqual({ heartbeat: { future: "y" } });
    });

    it("keeps a stored value whose switch is off through an unrelated save", () => {
        const retry: SettingsSection = {
            name: "retry",
            label: "Retry",
            fields: [
                {
                    name: "enabled",
                    kind: "BOOLEAN",
                    label: "Retry",
                    default: true,
                    controls: ["max"],
                },
                { name: "max", kind: "NUMBER", label: "Attempts", default: 3, integer: true },
            ],
        };
        const other: SettingsSection = {
            name: "other",
            label: "Other",
            fields: [
                { name: "callsign", kind: "TEXT", label: "Callsign", default: "A", maxLength: 9 },
            ],
        };
        const overrides = { retry: { enabled: false, max: 7 } };
        const values = settingsDefaults([retry, other], overrides);
        values.other = { callsign: "B" };

        expect(settingsReplacement([retry, other], values, overrides)).toEqual({
            retry: { enabled: false, max: 7 },
            other: { callsign: "B" },
        });
    });
});

describe("changedSettings", () => {
    it("is undefined when nothing differs from its default, so every default is inherited", () => {
        expect(changedSettings(SECTIONS, settingsDefaults(SECTIONS))).toBeUndefined();
        expect(changedSettings(SECTIONS, undefined)).toBeUndefined();
    });

    it("keeps only changed settings, typed as Core takes them", () => {
        const values = settingsDefaults(SECTIONS);
        values.presence.latitude = "12.5";
        values.presence.enabled = false;
        values.presence.group = "Red";

        expect(changedSettings(SECTIONS, values)).toEqual({
            presence: { latitude: 12.5, enabled: false, group: "Red" },
        });
    });

    it("treats a duration of the same length in another unit as unchanged", () => {
        const values = settingsDefaults(SECTIONS);
        values.heartbeat.pingThreshold = { amount: "0.5", unit: "minutes" };

        expect(changedSettings(SECTIONS, values)).toBeUndefined();
    });

    it("never sends a setting of a kind newer than this build, whatever value it holds", () => {
        const values = settingsDefaults(SECTIONS);
        values.presence.area = "somewhere";

        expect(changedSettings(SECTIONS, values)).toBeUndefined();
    });

    it("treats a number typed differently but equal to its default as unchanged", () => {
        const values = settingsDefaults(SECTIONS);
        values.presence.priority = "5.0";

        expect(changedSettings(SECTIONS, values)).toBeUndefined();
    });
});

describe("switches that control settings", () => {
    const RECONNECT: SettingsField = {
        name: "reconnect",
        kind: "BOOLEAN",
        label: "Reconnect",
        default: true,
        controls: ["after"],
    };
    const AFTER: SettingsField = {
        name: "after",
        kind: "DURATION",
        label: "Reconnect after",
        default: "PT120S",
    };
    const ANNOUNCE: SettingsField = {
        name: "announce",
        kind: "BOOLEAN",
        label: "Announce",
        default: false,
        controls: ["callsign", "colour"],
    };
    const HEARTBEAT: SettingsSection = {
        name: "hb",
        label: "HB",
        fields: [RECONNECT, AFTER, ANNOUNCE, CALLSIGN, GROUP],
    };

    it("follows the switch that controls a setting, falling back to the switch's default", () => {
        expect(isSettingEnabled(HEARTBEAT, AFTER, undefined)).toBe(true);
        expect(isSettingEnabled(HEARTBEAT, AFTER, { hb: { reconnect: false } })).toBe(false);
        expect(isSettingEnabled(HEARTBEAT, CALLSIGN, undefined)).toBe(false);
        expect(isSettingEnabled(HEARTBEAT, GROUP, undefined)).toBe(true);
        expect(isSettingEnabled(HEARTBEAT, RECONNECT, { hb: { reconnect: false } })).toBe(true);
    });

    it("draws only a switch that controls exactly one setting as that setting's checkbox", () => {
        expect(isInlineSwitch(HEARTBEAT, RECONNECT)).toBe(true);
        expect(isInlineSwitch(HEARTBEAT, ANNOUNCE)).toBe(false);
        expect(isInlineSwitch(HEARTBEAT, AFTER)).toBe(false);
        const stray = { ...RECONNECT, controls: ["missing"] };
        expect(isInlineSwitch({ ...HEARTBEAT, fields: [stray, AFTER] }, stray)).toBe(false);
        // A switch whose one setting this build cannot show stays a switch, so it can still be set.
        const future = { ...RECONNECT, controls: ["area"] };
        expect(isInlineSwitch({ ...HEARTBEAT, fields: [future, FUTURE] }, future)).toBe(false);
    });

    it("reads a switch as its form value once set, else its default", () => {
        expect(isSwitchOn(ANNOUNCE as SettingsSwitch, undefined)).toBe(false);
        expect(isSwitchOn(ANNOUNCE as SettingsSwitch, true)).toBe(true);
    });

    it("leaves a setting out of the request while its switch is off", () => {
        expect(
            changedSettings([HEARTBEAT], {
                hb: { reconnect: false, after: { amount: "5", unit: "minutes" } },
            }),
        ).toEqual({ hb: { reconnect: false } });
    });
});

describe("settingViolation", () => {
    it("holds a NUMBER to its declared bounds and integer rule", () => {
        expect(settingViolation(LATITUDE, "")).toEqual({ rule: "required" });
        expect(settingViolation(LATITUDE, "north")).toEqual({ rule: "notNumber" });
        expect(settingViolation(LATITUDE, "-91")).toEqual({ rule: "belowMin", bound: "-90" });
        expect(settingViolation(LATITUDE, "90")).toBeUndefined();
        expect(settingViolation(PRIORITY, "2.5")).toEqual({ rule: "notWholeNumber" });
        expect(settingViolation(PRIORITY, "11")).toEqual({ rule: "aboveMax", bound: "10" });
    });

    it("compares a DURATION to its bounds whatever unit it is typed in", () => {
        expect(settingViolation(PING, { amount: "29", unit: "seconds" })).toEqual({
            rule: "belowMin",
            bound: "30 seconds",
        });
        expect(settingViolation(PING, { amount: "10", unit: "minutes" })).toBeUndefined();
        expect(settingViolation(PING, { amount: "1", unit: "hours" })).toEqual({
            rule: "aboveMax",
            bound: "10 minutes",
        });
        expect(settingViolation(PING, { amount: " ", unit: "hours" })).toEqual({
            rule: "required",
        });
    });

    it("holds TEXT to non-blank within its maximum length", () => {
        expect(settingViolation(CALLSIGN, "   ")).toEqual({ rule: "required" });
        expect(settingViolation(CALLSIGN, "123456789")).toEqual({ rule: "tooLong", max: 8 });
        expect(settingViolation(CALLSIGN, "Eagle")).toBeUndefined();
    });

    it("accepts only a declared CHOICE and any BOOLEAN", () => {
        expect(settingViolation(GROUP, "Red")).toBeUndefined();
        expect(settingViolation(GROUP, "Purple")).toEqual({ rule: "required" });
        expect(settingViolation(ENABLED, false)).toBeUndefined();
    });

    it("never blocks a kind newer than this build, which is not sent", () => {
        expect(settingViolation(FUTURE, undefined)).toBeUndefined();
    });
});

describe("settingsErrorTarget", () => {
    it("names the section and field of a declared setting", () => {
        expect(settingsErrorTarget(SECTIONS, "presence.latitude")).toEqual({
            section: "presence",
            field: "latitude",
        });
    });

    it("has no input for a section-only, undeclared, newer-kind or missing target", () => {
        expect(settingsErrorTarget(SECTIONS, "presence")).toBeUndefined();
        expect(settingsErrorTarget(SECTIONS, "presence.unknown")).toBeUndefined();
        expect(settingsErrorTarget(SECTIONS, "presence.area")).toBeUndefined();
        expect(settingsErrorTarget(SECTIONS, undefined)).toBeUndefined();
    });
});

describe("settingsReview", () => {
    it("lists nothing for a section left on its defaults", () => {
        expect(settingsReview(SECTIONS, settingsDefaults(SECTIONS), [])).toEqual([
            { section: SECTIONS[0], customized: false, rows: [] },
            { section: SECTIONS[1], customized: false, rows: [] },
        ]);
    });

    it("lists every known setting of a customized section, marking those left on the default", () => {
        const values = settingsDefaults(SECTIONS);
        values.presence.latitude = "12.5";
        values.presence.priority = "5.0";

        const [, presence] = settingsReview(SECTIONS, values, ["presence"]);

        expect(presence.rows.map((row) => [row.field.name, row.value, row.isDefault])).toEqual([
            ["latitude", 12.5, false],
            ["priority", 5, true],
            ["callsign", "OpenCOP", true],
            ["enabled", true, true],
            ["group", "Cyan", true],
        ]);
    });

    it("shows the default for a setting whose switch is off, whatever was typed", () => {
        const toggle: SettingsField = {
            name: "on",
            kind: "BOOLEAN",
            label: "On",
            default: true,
            controls: ["pingThreshold"],
        };
        const heartbeat: SettingsSection = { ...SECTIONS[0], fields: [toggle, PING] };
        const values = {
            heartbeat: { on: false, pingThreshold: { amount: "5", unit: "minutes" as const } },
        };

        const [section] = settingsReview([heartbeat], values, ["heartbeat"]);

        expect(section.rows).toEqual([
            { field: toggle, value: false, isDefault: false },
            { field: PING, value: "PT30S", isDefault: true },
        ]);
    });
});
