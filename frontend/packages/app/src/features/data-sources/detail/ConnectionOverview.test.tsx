// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ConnectionSetup, DataSourceInfo } from "@opencop/api";
import type { DetailTableRow } from "@opencop/ui";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactElement } from "react";
import { API_BASE, HttpResponse, http, render, screen, server, userEvent, waitFor } from "~/test";
import { describe, expect, it, vi } from "vitest";
import { dataSourceQueries } from "../data-sources.queries";
import { ConnectionOverview } from "./ConnectionOverview";

const CONFIGURATION = `${API_BASE.replace(/\/v1$/, "/v2")}/connections/source-1/configuration`;
const METADATA = `${API_BASE}/connections/source-1`;
/** Names the stand-in for the drawer's pencil. */
const EDIT = "Edit";

const SOURCE: DataSourceInfo = {
    id: "source-1",
    name: "Original source",
    state: "CONNECTED",
    access: "R",
    transportType: "TCP",
    defaultVisible: true,
};

const TCP_SETUP: ConnectionSetup = {
    kind: "TCP",
    integration: { id: "writer", schemaVersion: 1 },
    extractorId: "extractor",
    values: {},
    mapperId: "mapper-1",
    egressMapperId: null,
    framing: { type: "CUSTOM", mode: "passthrough" },
};

/** The overview as a drawer reads it, with an Edit button standing in for the drawer's pencil. */
function Overview({
    source = SOURCE,
    setup = null,
    rows,
    onDone = () => {},
}: {
    source?: DataSourceInfo;
    setup?: ConnectionSetup | null;
    rows?: DetailTableRow[];
    onDone?: () => void;
}): ReactElement {
    const [editing, setEditing] = useState(false);
    return (
        <>
            <button type="button" aria-label={EDIT} onClick={() => setEditing(true)} />
            <ConnectionOverview
                id={source.id}
                name={source.name}
                access={source.access}
                defaultVisible={source.defaultVisible}
                transportType={source.transportType}
                setup={setup}
                mapperName="Track mapper"
                rows={
                    rows ?? [
                        { key: "name", label: "Name", value: source.name },
                        { key: "status", label: "Status", value: "Connected" },
                        { key: "accessMode", label: "Access Mode", value: "Read" },
                        { key: "mapper", label: "Mapper", value: "Track mapper" },
                        { key: "defaultVisible", label: "Map visibility", value: "Visible" },
                    ]
                }
                editing={editing}
                onDone={() => {
                    setEditing(false);
                    onDone();
                }}
            />
        </>
    );
}

/** The overview fed from the detail query, as the drawers feed it, so a save's refetch reaches it. */
function LiveOverview({ onDone }: { onDone: () => void }): ReactElement | null {
    const { data } = useQuery(dataSourceQueries.detail(SOURCE.id));
    return data ? <Overview source={data} setup={data.setup ?? null} onDone={onDone} /> : null;
}

async function startEditing(element: ReactElement) {
    const user = userEvent.setup();
    render(element);
    await user.click(screen.getByRole("button", { name: "Edit" }));
    return user;
}

function mockRules(allowedEgress = ["egress-1"], accessModes = ["R", "W", "RW"]) {
    server.use(
        http.get(`${API_BASE}/integrations/writer/versions/1/connection/setup`, () =>
            HttpResponse.json({
                integrationId: "writer",
                schemaVersion: 1,
                protocols: [
                    {
                        kind: "TCP",
                        extractors: [],
                        accessModes,
                        ingress: [{ type: "ANY_MAPPER_CUSTOM_FRAMING" }],
                        egress: { anyMapper: false, allowedMappers: allowedEgress },
                        framings: [],
                    },
                ],
            }),
        ),
        http.get(`${API_BASE}/profile/mapping`, () =>
            HttpResponse.json([
                { id: "mapper-1", name: "Track mapper" },
                { id: "mapper-2", name: "Other mapper" },
            ]),
        ),
    );
}

function recordConfiguration(): unknown[] {
    const bodies: unknown[] = [];
    server.use(
        http.patch(CONFIGURATION, async ({ request }) => {
            bodies.push(await request.json());
            return HttpResponse.json({ ...SOURCE, setup: TCP_SETUP });
        }),
    );
    return bodies;
}

async function pick(user: ReturnType<typeof userEvent.setup>, field: string, option: string) {
    await user.click(await screen.findByRole("combobox", { name: field }));
    await user.click(await screen.findByRole("option", { name: option }));
}

describe("ConnectionOverview", () => {
    it("reads as plain rows until editing turns its editable rows into inputs", async () => {
        const user = userEvent.setup();
        render(<Overview />);

        expect(screen.getByText("Original source")).toBeVisible();
        expect(screen.queryByRole("textbox", { name: "Name" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Save" })).toBeNull();

        await user.click(screen.getByRole("button", { name: "Edit" }));

        expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Original source");
        expect(screen.getByText("Connected")).toBeVisible();
        expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    });

    it("patches only the dirty metadata and never requests a lifecycle change", async () => {
        let requestBody: unknown;
        let lifecycleRequests = 0;
        server.use(
            http.patch(METADATA, async ({ request }) => {
                requestBody = await request.json();
                return new HttpResponse(null, { status: 204 });
            }),
            http.post(`${METADATA}/:action`, () => {
                lifecycleRequests += 1;
                return new HttpResponse(null, { status: 204 });
            }),
        );
        const onDone = vi.fn();
        const user = await startEditing(<Overview onDone={onDone} />);

        const name = screen.getByRole("textbox", { name: "Name" });
        await user.clear(name);
        await user.type(name, "Renamed source");
        await pick(user, "Map visibility", "Hidden");
        await user.click(screen.getByRole("button", { name: "Save" }));

        await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
        expect(requestBody).toEqual({ name: "Renamed source", defaultVisible: false });
        expect(lifecycleRequests).toBe(0);
        expect(screen.queryByRole("textbox", { name: "Name" })).toBeNull();
    });

    it("saves a hidden source as visible", async () => {
        let requestBody: unknown;
        server.use(
            http.patch(METADATA, async ({ request }) => {
                requestBody = await request.json();
                return new HttpResponse(null, { status: 204 });
            }),
        );
        const onDone = vi.fn();
        const user = await startEditing(
            <Overview source={{ ...SOURCE, defaultVisible: false }} onDone={onDone} />,
        );

        await pick(user, "Map visibility", "Visible");
        await user.click(screen.getByRole("button", { name: "Save" }));

        await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
        expect(requestBody).toEqual({ defaultVisible: true });
    });

    it("puts back the stored map visibility on cancel", async () => {
        const user = await startEditing(<Overview />);

        await pick(user, "Map visibility", "Hidden");
        await user.click(screen.getByRole("button", { name: "Cancel" }));
        await user.click(screen.getByRole("button", { name: "Edit" }));

        expect(screen.getByRole("combobox", { name: "Map visibility" })).toHaveTextContent(
            "Visible",
        );
    });

    it("throws away the edits on cancel", async () => {
        const user = await startEditing(<Overview />);

        const name = screen.getByRole("textbox", { name: "Name" });
        await user.clear(name);
        await user.type(name, "Not kept");
        await user.click(screen.getByRole("button", { name: "Cancel" }));
        await user.click(screen.getByRole("button", { name: "Edit" }));

        expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Original source");
    });

    it("keeps the form and protects backend detail after a forbidden patch", async () => {
        server.use(
            http.patch(METADATA, () =>
                HttpResponse.json(
                    {
                        code: "CORE-CONNECTION-1006",
                        message: "protected backend validation detail",
                    },
                    { status: 403 },
                ),
            ),
        );
        const onDone = vi.fn();
        const user = await startEditing(<Overview onDone={onDone} />);

        const name = screen.getByRole("textbox", { name: "Name" });
        await user.clear(name);
        await user.type(name, "Still dirty");
        await user.click(screen.getByRole("button", { name: "Save" }));

        expect(await screen.findByText("Data source updates are not permitted.")).toBeVisible();
        expect(screen.queryByText("protected backend validation detail")).not.toBeInTheDocument();
        expect(name).toHaveValue("Still dirty");
        expect(onDone).not.toHaveBeenCalled();
    });

    it.each([
        {
            title: "active duplicate name",
            body: { code: "CORE-CONNECTION-1003", message: "protected duplicate-name detail" },
            expected: "A data source with this name already exists. Choose a different name.",
        },
        {
            title: "archived source",
            body: { message: "protected archived-source detail" },
            expected: "Archived data sources are read-only.",
        },
    ])("distinguishes $title conflicts and keeps the form", async ({ body, expected }) => {
        server.use(http.patch(METADATA, () => HttpResponse.json(body, { status: 409 })));
        const user = await startEditing(<Overview />);

        const name = screen.getByRole("textbox", { name: "Name" });
        await user.clear(name);
        await user.type(name, "Conflicting name");
        await user.click(screen.getByRole("button", { name: "Save" }));

        expect(await screen.findByText(expected)).toBeVisible();
        expect(screen.queryByText(body.message)).not.toBeInTheDocument();
        expect(name).toHaveValue("Conflicting name");
    });

    it("leaves access and mappers as they read for a source with no recorded setup", async () => {
        await startEditing(<Overview />);

        expect(screen.queryByRole("combobox", { name: "Access Mode" })).toBeNull();
        expect(screen.getByText("Read")).toBeVisible();
        expect(screen.getByText("Track mapper")).toBeVisible();
    });

    describe("with its integration's rules loaded", () => {
        async function editLoaded(source = SOURCE, setup: ConnectionSetup = TCP_SETUP) {
            const onDone = vi.fn();
            const user = await startEditing(
                <Overview source={source} setup={setup} onDone={onDone} />,
            );
            await screen.findByRole("combobox", { name: "Access Mode" });
            return { onDone, user };
        }

        it("swaps a mapper through the configuration endpoint", async () => {
            mockRules();
            const bodies = recordConfiguration();
            const { onDone, user } = await editLoaded();

            await pick(user, "Mapper", "Other mapper");
            await user.click(screen.getByRole("button", { name: "Save" }));

            await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
            expect(bodies).toEqual([{ access: "R", mapperId: "mapper-2" }]);
        });

        it("adds the egress row and selects a lone permitted egress mapper", async () => {
            mockRules();
            const bodies = recordConfiguration();
            const { onDone, user } = await editLoaded();

            expect(screen.queryByRole("combobox", { name: "Egress Mapper" })).toBeNull();
            await pick(user, "Access Mode", "Read & Write");
            expect(await screen.findByRole("combobox", { name: "Egress Mapper" })).toBeVisible();
            await user.click(screen.getByRole("button", { name: "Save" }));

            await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
            expect(bodies).toEqual([
                { access: "RW", mapperId: "mapper-1", egressMapperId: "egress-1" },
            ]);
        });

        it("requires a choice when several egress mappers are permitted", async () => {
            mockRules(["egress-1", "egress-2"]);
            const bodies = recordConfiguration();
            const { onDone, user } = await editLoaded();

            await pick(user, "Access Mode", "Read & Write");
            await user.click(screen.getByRole("button", { name: "Save" }));

            expect(await screen.findByText("Choose an option to continue")).toBeVisible();
            expect(bodies).toEqual([]);
            expect(onDone).not.toHaveBeenCalled();
        });

        it("leaves the egress mapper out when a writing source goes back to Read", async () => {
            mockRules();
            const bodies = recordConfiguration();
            const onDone = vi.fn();
            const user = await startEditing(
                <Overview
                    source={{ ...SOURCE, access: "RW" }}
                    setup={{ ...TCP_SETUP, egressMapperId: "egress-1" }}
                    onDone={onDone}
                    rows={[
                        { key: "name", label: "Name", value: SOURCE.name },
                        { key: "accessMode", label: "Access Mode", value: "Read & Write" },
                        { key: "mapper", label: "Mapper", value: "Track mapper" },
                        { key: "egressMapper", label: "Egress Mapper", value: "COT egress" },
                    ]}
                />,
            );
            await screen.findByRole("combobox", { name: "Access Mode" });

            await pick(user, "Access Mode", "Read");
            expect(screen.getByText("Not used with this access")).toBeVisible();
            await user.click(screen.getByRole("button", { name: "Save" }));

            await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
            expect(bodies).toEqual([{ access: "R", mapperId: "mapper-1" }]);
        });

        it("saves the access change before the metadata", async () => {
            mockRules();
            const order: string[] = [];
            server.use(
                http.patch(CONFIGURATION, () => {
                    order.push("configuration");
                    return HttpResponse.json({ ...SOURCE, setup: TCP_SETUP });
                }),
                http.patch(METADATA, () => {
                    order.push("metadata");
                    return new HttpResponse(null, { status: 204 });
                }),
            );
            const { onDone, user } = await editLoaded();

            await pick(user, "Access Mode", "Write");
            await pick(user, "Map visibility", "Hidden");
            await user.click(screen.getByRole("button", { name: "Save" }));

            await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
            expect(order).toEqual(["configuration", "metadata"]);
        });

        it("sends no access change for a name-only edit", async () => {
            mockRules();
            const bodies = recordConfiguration();
            server.use(http.patch(METADATA, () => new HttpResponse(null, { status: 204 })));
            const { onDone, user } = await editLoaded();

            const name = screen.getByRole("textbox", { name: "Name" });
            await user.clear(name);
            await user.type(name, "Renamed");
            await user.click(screen.getByRole("button", { name: "Save" }));

            await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
            expect(bodies).toEqual([]);
        });

        it("shows Core's rejection on the mapper it names and keeps editing", async () => {
            mockRules();
            server.use(
                http.patch(CONFIGURATION, () =>
                    HttpResponse.json(
                        {
                            code: "MAPPER_ARCHIVED",
                            field: "mapperId",
                            message: "The selected mapper is archived",
                        },
                        { status: 400 },
                    ),
                ),
            );
            const { onDone, user } = await editLoaded();

            await pick(user, "Mapper", "Other mapper");
            await user.click(screen.getByRole("button", { name: "Save" }));

            expect(await screen.findByText("The selected mapper is archived")).toBeVisible();
            expect(onDone).not.toHaveBeenCalled();
        });

        it("keeps the friendly name conflict when metadata fails after the access change", async () => {
            mockRules();
            const bodies = recordConfiguration();
            server.use(
                http.patch(METADATA, () =>
                    HttpResponse.json(
                        { code: "CORE-CONNECTION-1003", message: "protected detail" },
                        { status: 409 },
                    ),
                ),
            );
            const { onDone, user } = await editLoaded();

            await pick(user, "Access Mode", "Write");
            const name = screen.getByRole("textbox", { name: "Name" });
            await user.clear(name);
            await user.type(name, "Taken");
            await user.click(screen.getByRole("button", { name: "Save" }));

            expect(
                await screen.findByText(
                    "A data source with this name already exists. Choose a different name.",
                ),
            ).toBeVisible();
            expect(bodies).toHaveLength(1);
            expect(onDone).not.toHaveBeenCalled();
        });

        it("still shows the name conflict when the mapper change saved and its refetch lands", async () => {
            mockRules();
            let storedMapperId = "mapper-1";
            const stored = () => ({ ...SOURCE, setup: { ...TCP_SETUP, mapperId: storedMapperId } });
            server.use(
                http.get(METADATA, () => HttpResponse.json(stored())),
                http.patch(CONFIGURATION, async ({ request }) => {
                    storedMapperId = ((await request.json()) as { mapperId: string }).mapperId;
                    return HttpResponse.json(stored());
                }),
                http.patch(METADATA, () =>
                    HttpResponse.json(
                        { code: "CORE-CONNECTION-1003", message: "protected detail" },
                        { status: 409 },
                    ),
                ),
            );
            const onDone = vi.fn();
            const user = userEvent.setup();
            render(<LiveOverview onDone={onDone} />);
            await user.click(await screen.findByRole("button", { name: EDIT }));
            await screen.findByRole("combobox", { name: "Access Mode" });

            await pick(user, "Mapper", "Other mapper");
            const name = screen.getByRole("textbox", { name: "Name" });
            await user.clear(name);
            await user.type(name, "Taken");
            await user.click(screen.getByRole("button", { name: "Save" }));

            expect(
                await screen.findByText(
                    "A data source with this name already exists. Choose a different name.",
                ),
            ).toBeVisible();
            await waitFor(() => expect(storedMapperId).toBe("mapper-2"));
            // The refetch carrying the new mapper must not wipe the error it lands beside.
            await new Promise((resolve) => setTimeout(resolve, 50));
            expect(
                screen.getByText(
                    "A data source with this name already exists. Choose a different name.",
                ),
            ).toBeVisible();
            expect(onDone).not.toHaveBeenCalled();
        });

        it("disables a mode the integration doesn't offer, saying why", async () => {
            mockRules(["egress-1"], ["R"]);
            const { user } = await editLoaded();

            // A short name, with the reasons as its description, so neither is read twice.
            const info = screen.getByRole("button", { name: "About Access Mode" });
            await user.hover(info);
            expect(await screen.findByRole("tooltip")).toHaveTextContent(
                /^Write is unavailable for this integration\./,
            );
            expect(info).toHaveAccessibleDescription(
                /^Write is unavailable for this integration\./,
            );
            await user.click(screen.getByRole("combobox", { name: "Access Mode" }));
            expect(await screen.findByRole("option", { name: "Write" })).toHaveAttribute(
                "data-disabled",
            );
        });
    });
});
