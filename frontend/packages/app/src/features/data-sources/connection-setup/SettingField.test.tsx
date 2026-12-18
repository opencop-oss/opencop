// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import type { SettingsField, SettingsSection } from "@opencop/api";
import { FormProvider, useForm } from "react-hook-form";
import { render, screen, userEvent } from "~/test";
import { SettingField } from "./SettingField";
import { SettingsStep } from "./SettingsStep";
import type { ConnectionSetupFormValues } from "./use-connection-setup.hook";

function Harness({ children }: { children: React.ReactNode }) {
    // Matches the wizard, which validates fields as they are left.
    const form = useForm<ConnectionSetupFormValues>({
        mode: "onBlur",
        defaultValues: { settings: {}, customizedSections: [] },
    });
    return <FormProvider {...form}>{children}</FormProvider>;
}

/** Simulates a setting newer than this build; not representable by the current SettingsField union. */
const AREA = {
    name: "area",
    kind: "POLYGON",
    label: "Area",
    default: "",
} as unknown as SettingsField;

describe("SettingField", () => {
    it("says a setting kind newer than this build cannot be entered, rather than guessing an input", () => {
        const section: SettingsSection = { name: "feed", label: "Feed", fields: [AREA] };

        render(
            <Harness>
                <SettingField section={section} field={AREA} />
            </Harness>,
        );

        expect(screen.getByText("Area")).toBeVisible();
        expect(screen.getByText("This field can't be entered here yet.")).toBeVisible();
        expect(screen.queryByRole("textbox")).toBeNull();
    });

    it("keeps a switch whose only setting is of a newer kind, so it can still be set", async () => {
        const user = userEvent.setup();
        const section: SettingsSection = {
            name: "feed",
            label: "Feed",
            fields: [
                {
                    name: "announce",
                    kind: "BOOLEAN",
                    label: "Announce",
                    default: true,
                    controls: ["area"],
                },
                AREA,
            ],
        };

        render(
            <Harness>
                <SettingsStep sections={[section]} />
            </Harness>,
        );
        await user.click(screen.getByRole("switch", { name: "Customize Feed" }));

        expect(screen.getByRole("checkbox", { name: "Announce" })).toBeChecked();
        expect(screen.getByText("This field can't be entered here yet.")).toBeVisible();
    });

    it("names an inline checkbox after both its switch and the visible label beside it", () => {
        const interval: SettingsField = {
            name: "pingThreshold",
            kind: "DURATION",
            label: "Idle ping interval",
            min: "PT30S",
            max: "PT10M",
            default: "PT30S",
        };
        const section: SettingsSection = {
            name: "heartbeat",
            label: "Heartbeat",
            fields: [
                {
                    name: "pingEnabled",
                    kind: "BOOLEAN",
                    label: "Send pings when idle",
                    default: true,
                    controls: ["pingThreshold"],
                },
                interval,
            ],
        };

        render(
            <Harness>
                <SettingField section={section} field={interval} />
            </Harness>,
        );

        // Contains the visible "Idle ping interval", so voice control reaches it by what it shows.
        expect(
            screen.getByRole("checkbox", { name: "Send pings when idle: Idle ping interval" }),
        ).toBeChecked();
    });
});
