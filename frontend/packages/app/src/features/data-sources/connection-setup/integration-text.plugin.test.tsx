// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { IntegrationConnectionSetup } from "@opencop/api";
import { definePlugin } from "@opencop/contributions/plugin";
import { i18n } from "~/i18n/config";
import { withPlugins } from "~/test/plugins";
import {
    API_BASE,
    HttpResponse,
    act,
    http,
    render,
    screen,
    server,
    userEvent,
    waitFor,
} from "~/test";
import { AddDataSourceDialog } from "../add-data-source/AddDataSourceDialog";

// Core sends ids and keys like these; the fixture plugin's catalog answers them.
const INTEGRATION = "example-integration";
const KEY = `integrations.${INTEGRATION}`;
const PACKAGE_METHOD = "package-method";
const CERTIFICATE_METHOD = "certificate-method";

/** The catalog's strings in one language: the integration's name and its methods' text. */
const catalog = (packageLabel: string, packageField: string, certificateLabel: string) => ({
    integrations: {
        [INTEGRATION]: {
            name: "Example",
            extractors: {
                [PACKAGE_METHOD]: { label: packageLabel, fields: { packageZip: packageField } },
                [CERTIFICATE_METHOD]: { label: certificateLabel },
            },
        },
    },
});

/** A plugin that only registers the integration's catalog, as an integration's plugin does. */
const catalogPlugin = definePlugin({
    manifest: { id: "test.integration-catalog", name: "Integration catalog", version: "0.0.0" },
    install(ctx) {
        ctx.registerTranslations({
            namespace: `integration-${INTEGRATION}`,
            resources: {
                en: catalog(
                    "Example connection package",
                    "Connection package",
                    "Example client certificate",
                ),
                fr: catalog(
                    "Paquet de connexion Example",
                    "Paquet de connexion",
                    "Certificat client Example",
                ),
            },
        });
    },
});

const SETUP: IntegrationConnectionSetup = {
    integrationId: INTEGRATION,
    schemaVersion: 1,
    protocols: [
        {
            kind: "TCP",
            extractors: [
                {
                    id: PACKAGE_METHOD,
                    label: "Example connection package",
                    labelKey: `${KEY}.extractors.${PACKAGE_METHOD}.label`,
                    fields: [
                        {
                            name: "packageZip",
                            label: "Connection package",
                            labelKey: `${KEY}.extractors.${PACKAGE_METHOD}.fields.packageZip`,
                            required: true,
                            kind: "FILE",
                            extensions: [".zip"],
                            mediaTypes: ["application/zip"],
                        },
                    ],
                },
                {
                    id: CERTIFICATE_METHOD,
                    label: "Example client certificate",
                    labelKey: `${KEY}.extractors.${CERTIFICATE_METHOD}.label`,
                    fields: [],
                },
            ],
            accessModes: ["R"],
            ingress: [{ type: "EXACT_PAIR", mapperId: "m", framingId: "f" }],
            egress: { anyMapper: false, allowedMappers: [] },
            framings: [{ id: "f", mode: "delimiterInclude" }],
        },
    ],
};

beforeEach(() => {
    server.use(
        http.get(`${API_BASE}/app-metadata`, () => HttpResponse.json({ features: [] })),
        http.get(`${API_BASE}/integrations`, () =>
            HttpResponse.json([
                {
                    integrationId: INTEGRATION,
                    schemaVersion: 1,
                    name: "Example",
                    nameKey: `${KEY}.name`,
                    description: "",
                    available: true,
                },
            ]),
        ),
        http.get(`${API_BASE}/integrations/${INTEGRATION}/versions/1/connection/setup`, () =>
            HttpResponse.json(SETUP),
        ),
        http.get(`${API_BASE}/integrations/:id/versions/:version/connection/settings`, () =>
            HttpResponse.json({ integrationId: INTEGRATION, schemaVersion: 1, sections: [] }),
        ),
        http.get(`${API_BASE}/profile/mapping`, () => HttpResponse.json([])),
    );
});

afterEach(async () => {
    await act(() => i18n.changeLanguage("en"));
});

/** Walks the wizard to the integration's connection step, picks the package, then switches to fr. */
async function toConnectionStepInFrench() {
    const user = userEvent.setup();
    const rendered = render(<AddDataSourceDialog open onClose={() => {}} />);
    await waitFor(() =>
        expect(rendered.queryClient.getQueryState(["app-metadata"])?.status).toBe("success"),
    );
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(await screen.findByRole("combobox", { name: "Integration" }));
    await user.click(await screen.findByRole("option", { name: "Example" }));
    await screen.findByRole("radiogroup", { name: "Access Mode" });
    await user.type(screen.getByPlaceholderText("Enter server name"), "example");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(await screen.findByRole("radio", { name: "Example connection package" }));
    await act(() => i18n.changeLanguage("fr"));
}

describe("An integration's text in the connection step with its plugin installed", () => {
    withPlugins([catalogPlugin]);

    it("shows the plugin's translations of the methods and the field", async () => {
        await toConnectionStepInFrench();

        expect(screen.getByRole("radio", { name: "Paquet de connexion Example" })).toBeVisible();
        expect(screen.getByRole("radio", { name: "Certificat client Example" })).toBeVisible();
        expect(
            screen.getByText("Paquet de connexion", { exact: false, selector: "label" }),
        ).toBeInTheDocument();
    });
});
