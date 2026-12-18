// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { DataSourceInfo, IntegrationConnectionSettings } from "@opencop/api";
import { DrawerSideNavLayout, SideDrawer } from "@opencop/ui";
import { useState, type ReactElement } from "react";
import {
    API_BASE,
    HttpResponse,
    http,
    render,
    screen,
    server,
    userEvent,
    waitFor,
    within,
} from "~/test";
import { describe, expect, it } from "vitest";
import { integrationQueries } from "../integrations.queries";
import { useConnectionSettingsSection } from "./use-connection-settings-section.hook";

const CONFIGURATION = `${API_BASE.replace(/\/v1$/, "/v2")}/connections/source-1/configuration`;

const DESCRIPTOR: IntegrationConnectionSettings = {
    integrationId: "tak",
    schemaVersion: 1,
    sections: [
        {
            name: "heartbeat",
            label: "Heartbeat",
            fields: [
                {
                    name: "pingEnabled",
                    label: "Send pings when idle",
                    kind: "BOOLEAN",
                    default: true,
                    controls: ["pingThreshold"],
                },
                {
                    name: "pingThreshold",
                    label: "Idle ping interval",
                    kind: "DURATION",
                    default: "PT30S",
                },
            ],
        },
        {
            name: "presence",
            label: "Presence",
            fields: [
                {
                    name: "callsign",
                    label: "Callsign",
                    kind: "TEXT",
                    default: "COP",
                    maxLength: 20,
                },
            ],
        },
    ],
} as IntegrationConnectionSettings;

const CONNECTION: DataSourceInfo = {
    id: "source-1",
    name: "TAK server",
    state: "CONNECTED",
    access: "RW",
    transportType: "TCP",
    defaultVisible: true,
    integration: { integrationId: "tak", schemaVersion: 1 },
    settings: { heartbeat: { pingThreshold: "PT90S" } },
    effectiveSettings: {
        heartbeat: { pingThreshold: "PT90S" },
        presence: { callsign: "COP" },
    },
    settingsStatus: "RESOLVED",
    settingsViolations: [],
};

function mockDescriptor(descriptor = DESCRIPTOR) {
    server.use(
        http.get(`${API_BASE}/integrations/tak/versions/1/connection/settings`, () =>
            HttpResponse.json(descriptor),
        ),
    );
}

function Harness({
    connection = CONNECTION,
    canEdit = true,
    archived = false,
    showSettings = true,
}: {
    connection?: DataSourceInfo;
    canEdit?: boolean;
    archived?: boolean;
    /** False drops the section, as the drawer closing or changing sources would. */
    showSettings?: boolean;
}): ReactElement {
    const [locked, setLocked] = useState(false);
    const settings = useConnectionSettingsSection({
        connection,
        canEdit,
        archived,
        onLockedChange: setLocked,
    });
    return (
        <SideDrawer open onClose={() => {}}>
            <div data-testid="drawer-lock" data-locked={locked} />
            <DrawerSideNavLayout
                name="TAK server"
                navLabel="Data source"
                locked={locked}
                sections={[
                    { key: "overview", label: "Overview", content: <div>Overview panel</div> },
                    ...(settings && showSettings ? [settings] : []),
                ]}
            />
        </SideDrawer>
    );
}

async function openSettings(connection = CONNECTION) {
    const user = userEvent.setup();
    const rendered = render(<Harness connection={connection} />);
    await user.click(await screen.findByRole("tab", { name: "Settings" }));
    return Object.assign(user, { rendered });
}

describe("useConnectionSettingsSection", () => {
    it("shows every setting, marking only the overridden one as custom", async () => {
        mockDescriptor();
        await openSettings();

        expect(await screen.findByText("Heartbeat")).toBeVisible();
        expect(screen.getByRole("textbox", { name: "Idle ping interval" })).toHaveValue(
            "1 minute, 30 seconds",
        );
        expect(screen.getAllByText("Custom")).toHaveLength(1);
        expect(screen.getByText("Customized")).toBeVisible();
        expect(screen.getByText("Presence")).toBeVisible();
        expect(screen.getByRole("textbox", { name: "Callsign" })).toHaveValue("COP");
        expect(screen.getByText("Deployment defaults")).toBeVisible();
    });

    it("keeps every field mounted in place and unlocks them all on edit", async () => {
        mockDescriptor();
        const user = await openSettings();

        const ping = await screen.findByRole("textbox", { name: "Idle ping interval" });
        const callsign = screen.getByRole("textbox", { name: "Callsign" });
        expect(ping).toHaveAttribute("readonly");
        expect(callsign).toHaveAttribute("readonly");

        await user.click(screen.getByRole("button", { name: "Edit settings" }));

        // The same elements, not replacements: nothing remounted, so nothing moved.
        expect(screen.getByRole("textbox", { name: "Callsign" })).toBe(callsign);
        // A duration reads as one value and splits into an amount and a unit to edit.
        expect(screen.getByRole("textbox", { name: "Idle ping interval" })).toHaveValue("90");
        expect(screen.getByRole("textbox", { name: "Idle ping interval" })).not.toHaveAttribute(
            "readonly",
        );
        expect(callsign).not.toHaveAttribute("readonly");
        expect(screen.queryByRole("switch")).toBeNull();
        expect(screen.queryByRole("checkbox")).toBeNull();
    });

    it("hides a switch, greys what it has turned off, and keeps it as stored", async () => {
        mockDescriptor();
        let body: unknown;
        server.use(
            http.patch(CONFIGURATION, async ({ request }) => {
                body = await request.json();
                return HttpResponse.json(CONNECTION);
            }),
        );
        const user = await openSettings({
            ...CONNECTION,
            settings: { heartbeat: { pingEnabled: false } },
        });

        await screen.findByRole("textbox", { name: "Callsign" });
        expect(screen.queryByText("Send pings when idle")).toBeNull();
        expect(screen.getByRole("textbox", { name: "Idle ping interval" })).toBeDisabled();

        await user.click(screen.getByRole("button", { name: "Edit settings" }));
        expect(screen.getByRole("textbox", { name: "Idle ping interval" })).toBeDisabled();
        const callsign = screen.getByRole("textbox", { name: "Callsign" });
        await user.clear(callsign);
        await user.type(callsign, "HAWK");
        await user.click(screen.getByRole("button", { name: "Save" }));

        await waitFor(() =>
            expect(body).toEqual({
                settings: { heartbeat: { pingEnabled: false }, presence: { callsign: "HAWK" } },
            }),
        );
    });

    it("restores what was typed when editing is cancelled", async () => {
        mockDescriptor();
        const user = await openSettings();

        await user.click(await screen.findByRole("button", { name: "Edit settings" }));
        const ping = screen.getByRole("textbox", { name: "Idle ping interval" });
        await user.clear(ping);
        await user.type(ping, "45");
        await user.click(screen.getByRole("button", { name: "Cancel" }));

        expect(await screen.findByRole("button", { name: "Edit settings" })).toBeVisible();
        expect(screen.getByRole("textbox", { name: "Idle ping interval" })).toHaveValue(
            "1 minute, 30 seconds",
        );
    });

    it("puts the Edit pencil on the title's row, with no divider above the cards", async () => {
        mockDescriptor();
        await openSettings();

        const edit = await screen.findByRole("button", { name: "Edit settings" });
        const heading = screen.getByRole("heading", { name: "Connection Settings" });
        expect(heading.parentElement?.parentElement).toContainElement(edit);
        expect(screen.queryByRole("separator")).toBeNull();
    });

    it("lists the section while its settings load, so the rail doesn't change after it shows", async () => {
        let release: () => void = () => {};
        const loaded = new Promise<void>((resolve) => (release = resolve));
        server.use(
            http.get(`${API_BASE}/integrations/tak/versions/1/connection/settings`, async () => {
                await loaded;
                return HttpResponse.json(DESCRIPTOR);
            }),
        );
        const user = userEvent.setup();
        render(<Harness />);

        await user.click(screen.getByRole("tab", { name: "Settings" }));
        expect(screen.getByRole("heading", { name: "Connection Settings" })).toBeVisible();
        expect(screen.getByRole("status", { name: "Loading..." })).toBeVisible();

        release();
        expect(await screen.findByRole("textbox", { name: "Callsign" })).toHaveValue("COP");
    });

    it("releases the drawer's lock when the settings unmount mid-edit", async () => {
        mockDescriptor();
        const user = await openSettings();
        await user.click(await screen.findByRole("button", { name: "Edit settings" }));
        expect(screen.getByTestId("drawer-lock")).toHaveAttribute("data-locked", "true");

        user.rendered.rerender(<Harness showSettings={false} />);

        expect(screen.getByTestId("drawer-lock")).toHaveAttribute("data-locked", "false");
    });

    it("keeps an edit in progress when a background reload of the settings fails", async () => {
        mockDescriptor();
        const user = await openSettings();
        await user.click(await screen.findByRole("button", { name: "Edit settings" }));
        const callsign = screen.getByRole("textbox", { name: "Callsign" });
        await user.clear(callsign);
        await user.type(callsign, "HAWK");

        server.use(
            http.get(`${API_BASE}/integrations/tak/versions/1/connection/settings`, () =>
                HttpResponse.json({}, { status: 500 }),
            ),
        );
        const descriptorKey = integrationQueries.connectionSettings("tak", 1).queryKey;
        await user.rendered.queryClient.refetchQueries({ queryKey: descriptorKey });
        await waitFor(() =>
            expect(user.rendered.queryClient.getQueryState(descriptorKey)?.status).toBe("error"),
        );

        expect(screen.getByRole("textbox", { name: "Callsign" })).toHaveValue("HAWK");
        expect(screen.getByTestId("drawer-lock")).toHaveAttribute("data-locked", "true");
    });

    it("titles each section with a heading under the panel's, whose button folds it", async () => {
        mockDescriptor();
        await openSettings();

        const heading = await screen.findByRole("heading", { name: "Presence", level: 4 });
        expect(within(heading).getByRole("button", { name: "Presence" })).toHaveAttribute(
            "aria-expanded",
            "true",
        );
    });

    it("words Core's rejection as the form's own message, in the user's language", async () => {
        const [heartbeat, presence] = DESCRIPTOR.sections;
        mockDescriptor({
            ...DESCRIPTOR,
            sections: [
                {
                    ...heartbeat,
                    fields: heartbeat.fields.map((field) =>
                        field.kind === "DURATION" ? { ...field, min: "PT30S" } : field,
                    ),
                },
                presence,
            ],
        });
        server.use(
            http.patch(CONFIGURATION, () =>
                HttpResponse.json(
                    {
                        code: "INVALID_CONNECTION_SETTINGS",
                        field: "settings",
                        message: "Invalid settings",
                        details: [
                            {
                                code: "BELOW_MINIMUM",
                                message: "must be at least PT30S",
                                target: "heartbeat.pingThreshold",
                            },
                        ],
                    },
                    { status: 400 },
                ),
            ),
        );
        const user = await openSettings();
        await user.click(await screen.findByRole("button", { name: "Edit settings" }));
        const callsign = screen.getByRole("textbox", { name: "Callsign" });
        await user.clear(callsign);
        await user.type(callsign, "HAWK");
        await user.click(screen.getByRole("button", { name: "Save" }));

        expect(
            await screen.findByText("Idle ping interval must be at least 30 seconds"),
        ).toBeVisible();
        expect(screen.queryByText("must be at least PT30S")).toBeNull();
    });

    it("keeps a folded section folded to edit, until Core rejects a setting in it", async () => {
        mockDescriptor();
        server.use(
            http.patch(CONFIGURATION, () =>
                HttpResponse.json(
                    {
                        code: "INVALID_CONNECTION_SETTINGS",
                        field: "settings",
                        message: "Invalid settings",
                        details: [
                            {
                                code: "RULE",
                                message: "Callsign is taken",
                                target: "presence.callsign",
                            },
                        ],
                    },
                    { status: 400 },
                ),
            ),
        );
        const user = await openSettings();

        const presence = await screen.findByRole("button", { name: "Presence" });
        await user.click(presence);
        await waitFor(() => expect(presence).toHaveAttribute("aria-expanded", "false"));

        await user.click(screen.getByRole("button", { name: "Edit settings" }));
        expect(presence).toHaveAttribute("aria-expanded", "false");

        const ping = screen.getByRole("textbox", { name: "Idle ping interval" });
        await user.clear(ping);
        await user.type(ping, "45");
        await user.click(screen.getByRole("button", { name: "Save" }));

        await waitFor(() => expect(presence).toHaveAttribute("aria-expanded", "true"));
        expect(await screen.findByText("Callsign is taken")).toBeVisible();
    });

    it("adds no tab for an integration that declares no settings", async () => {
        mockDescriptor({ ...DESCRIPTOR, sections: [] });
        render(<Harness />);

        await screen.findByText("Overview panel");
        await waitFor(() => expect(screen.queryByRole("tab", { name: "Settings" })).toBeNull());
    });

    it("keeps the override when saving a change to another section", async () => {
        mockDescriptor();
        let body: unknown;
        server.use(
            http.patch(CONFIGURATION, async ({ request }) => {
                body = await request.json();
                return HttpResponse.json(CONNECTION);
            }),
        );
        const user = await openSettings();

        await user.click(await screen.findByRole("button", { name: "Edit settings" }));
        const callsign = screen.getByRole("textbox", { name: "Callsign" });
        await user.clear(callsign);
        await user.type(callsign, "HAWK");
        await user.click(screen.getByRole("button", { name: "Save" }));

        await waitFor(() =>
            expect(body).toEqual({
                settings: {
                    heartbeat: { pingThreshold: "PT90S" },
                    presence: { callsign: "HAWK" },
                },
            }),
        );
        expect(await screen.findByRole("button", { name: "Edit settings" })).toBeVisible();
    });

    it("clears the overrides when every value is back at its default", async () => {
        mockDescriptor();
        let body: unknown;
        server.use(
            http.patch(CONFIGURATION, async ({ request }) => {
                body = await request.json();
                return HttpResponse.json({ ...CONNECTION, settings: null });
            }),
        );
        const user = await openSettings();

        await user.click(await screen.findByRole("button", { name: "Edit settings" }));
        const ping = screen.getByRole("textbox", { name: "Idle ping interval" });
        await user.clear(ping);
        await user.type(ping, "30");
        await user.click(screen.getByRole("button", { name: "Save" }));

        await waitFor(() => expect(body).toEqual({ settings: null }));
        expect(await screen.findByRole("button", { name: "Edit settings" })).toBeVisible();
    });

    it("locks the rail while editing and releases it on cancel", async () => {
        mockDescriptor();
        const user = await openSettings();

        await user.click(await screen.findByRole("button", { name: "Edit settings" }));
        expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
        expect(screen.getByRole("tablist", { hidden: true }).closest("[inert]")).not.toBeNull();

        await user.click(screen.getByRole("button", { name: "Cancel" }));
        expect(await screen.findByRole("button", { name: "Edit settings" })).toBeVisible();
    });

    it("lands Core's violation on its setting and keeps the form open", async () => {
        mockDescriptor();
        server.use(
            http.patch(CONFIGURATION, () =>
                HttpResponse.json(
                    {
                        code: "INVALID_CONNECTION_SETTINGS",
                        field: "settings",
                        message: "Invalid settings",
                        details: [
                            {
                                code: "STALE_NOT_AFTER_REFRESH",
                                message: "Callsign is taken",
                                target: "presence.callsign",
                            },
                        ],
                    },
                    { status: 400 },
                ),
            ),
        );
        const user = await openSettings();

        await user.click(await screen.findByRole("button", { name: "Edit settings" }));
        const callsign = screen.getByRole("textbox", { name: "Callsign" });
        await user.clear(callsign);
        await user.type(callsign, "HAWK");
        await user.click(screen.getByRole("button", { name: "Save" }));

        expect(await screen.findByText("Callsign is taken")).toBeVisible();
        expect(screen.getByRole("button", { name: "Save" })).toBeVisible();
    });

    it("says when the stored settings no longer resolve", async () => {
        mockDescriptor();
        await openSettings({
            ...CONNECTION,
            effectiveSettings: null,
            settingsStatus: "REJECTED",
            settingsViolations: [
                { code: "RULE", message: "Ping must come before reconnect", target: "heartbeat" },
            ],
        });

        expect(await screen.findByText("Ping must come before reconnect")).toBeVisible();
        expect(screen.getByRole("textbox", { name: "Idle ping interval" })).toHaveValue(
            "1 minute, 30 seconds",
        );
    });

    it("explains why a viewer who can't edit can only look", async () => {
        mockDescriptor();
        const user = userEvent.setup();
        render(<Harness canEdit={false} />);
        await user.click(await screen.findByRole("tab", { name: "Settings" }));

        expect(await screen.findByRole("button", { name: "Edit settings" })).toBeDisabled();
    });

    it("adds no tab while the integration is unavailable", async () => {
        render(<Harness connection={{ ...CONNECTION, stateReason: "INTEGRATION_UNAVAILABLE" }} />);

        await screen.findByText("Overview panel");
        expect(screen.queryByRole("tab", { name: "Settings" })).toBeNull();
    });

    it("offers no edit for an archived source", async () => {
        mockDescriptor();
        const user = userEvent.setup();
        render(<Harness archived />);
        await user.click(await screen.findByRole("tab", { name: "Settings" }));

        expect(await screen.findByText("Heartbeat")).toBeVisible();
        expect(screen.queryByRole("button", { name: "Edit settings" })).toBeNull();
    });
});
