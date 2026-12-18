// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { MyLayerInfo } from "@opencop/api";
import { SideDrawer } from "@opencop/ui";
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
import { i18n } from "~/i18n/config";
import { LayerDrawerContent } from "./LayerDrawerContent";

const LAYER: MyLayerInfo = {
    layerId: "layer-1",
    layerName: "Operations",
    role: "OWNER",
    accessScope: "PRIVATE",
    defaultVisible: true,
    createdAt: "2026-10-21T16:41:20Z",
    createdBy: "user-ada",
    updatedAt: "2026-10-21T17:10:15Z",
    updatedBy: "user-bob",
    lastEventAt: "2026-10-22T08:00:00Z",
};

function renderDrawer(layer: MyLayerInfo) {
    render(
        <SideDrawer open onClose={() => {}}>
            <LayerDrawerContent layer={layer} onOpenModal={() => {}} isArchived={false} />
        </SideDrawer>,
    );
}

describe("LayerDrawerContent audit rows", () => {
    it("lists created, updated and last-event rows, resolving who made each change", async () => {
        server.use(
            http.get(`${API_BASE}/users/user-ada`, () =>
                HttpResponse.json({ id: "user-ada", username: "ada" }),
            ),
            http.get(`${API_BASE}/users/user-bob`, () =>
                HttpResponse.json({ id: "user-bob", username: "bob" }),
            ),
        );

        renderDrawer(LAYER);

        const drawer = await screen.findByRole("dialog");
        expect(await within(drawer).findByText("ada")).toBeVisible();
        expect(await within(drawer).findByText("bob")).toBeVisible();
        expect(within(drawer).getAllByText(i18n.t("common:createdAt")).length).toBeGreaterThan(0);
        expect(within(drawer).getAllByText(i18n.t("common:updatedAt")).length).toBeGreaterThan(0);
        expect(within(drawer).getAllByText(i18n.t("common:lastEventAt")).length).toBeGreaterThan(0);
    });

    it("omits rows for audit data the layer does not have", async () => {
        renderDrawer({
            ...LAYER,
            createdBy: null,
            updatedAt: null,
            updatedBy: null,
            lastEventAt: null,
        });

        const drawer = await screen.findByRole("dialog");
        expect(within(drawer).queryByText(i18n.t("common:updatedAt"))).not.toBeInTheDocument();
        expect(within(drawer).queryByText(i18n.t("common:lastEventAt"))).not.toBeInTheDocument();
        expect(within(drawer).queryByText(i18n.t("common:createdBy"))).not.toBeInTheDocument();
    });
});

describe("LayerDrawerContent map visibility", () => {
    // No audit users, so the drawer makes no user lookups these tests would have to stub.
    const UNAUDITED: MyLayerInfo = { ...LAYER, createdBy: null, updatedBy: null };

    it("reads Map visibility as a word, and clicking it sends nothing", async () => {
        const patches: unknown[] = [];
        server.use(
            http.patch(`${API_BASE}/layers/:id`, async ({ request }) => {
                patches.push(await request.json());
                return new HttpResponse(null, { status: 204 });
            }),
        );
        const user = userEvent.setup();
        renderDrawer({ ...UNAUDITED, defaultVisible: false });

        const drawer = await screen.findByRole("dialog");
        expect(within(drawer).getByText("Map visibility")).toBeVisible();
        const value = within(drawer).getByText("Hidden");
        expect(within(drawer).queryByRole("checkbox")).not.toBeInTheDocument();

        await user.click(value);

        expect(patches).toEqual([]);
    });

    it("saves a changed Map visibility with the edit form", async () => {
        const patches: unknown[] = [];
        server.use(
            http.patch(`${API_BASE}/layers/:id`, async ({ request }) => {
                patches.push(await request.json());
                return new HttpResponse(null, { status: 204 });
            }),
        );
        const user = userEvent.setup();
        renderDrawer(UNAUDITED);

        await user.click(await screen.findByRole("button", { name: "Edit layer" }));
        await user.click(screen.getByRole("tab", { name: "Hidden" }));
        await user.click(screen.getByRole("button", { name: "Save" }));

        await waitFor(() => expect(patches).toEqual([{ defaultVisible: false }]));
    });

    it("does not send Map visibility when only the name changed", async () => {
        const patches: unknown[] = [];
        server.use(
            http.patch(`${API_BASE}/layers/:id`, async ({ request }) => {
                patches.push(await request.json());
                return new HttpResponse(null, { status: 204 });
            }),
        );
        const user = userEvent.setup();
        renderDrawer(UNAUDITED);

        await user.click(await screen.findByRole("button", { name: "Edit layer" }));
        const name = screen.getByRole("textbox", { name: /^Name/ });
        await user.clear(name);
        await user.type(name, "Renamed");
        await user.click(screen.getByRole("button", { name: "Save" }));

        await waitFor(() => expect(patches).toEqual([{ name: "Renamed" }]));
    });

    it("opens the edit form on Hidden for a hidden layer, with the tab lists named", async () => {
        const user = userEvent.setup();
        renderDrawer({ ...UNAUDITED, defaultVisible: false });

        await user.click(await screen.findByRole("button", { name: "Edit layer" }));

        const visibility = screen.getByRole("tablist", { name: "Map visibility" });
        expect(within(visibility).getByRole("tab", { name: "Hidden" })).toHaveAttribute(
            "aria-selected",
            "true",
        );
        expect(screen.getByRole("tablist", { name: "Access Scope" })).toBeVisible();
    });

    it("shows Map visibility as text with no Edit button for an ADMIN-role member", async () => {
        renderDrawer({ ...UNAUDITED, role: "ADMIN", defaultVisible: false });

        const drawer = await screen.findByRole("dialog");
        expect(within(drawer).getByText("Map visibility")).toBeVisible();
        expect(within(drawer).getByText("Hidden")).toBeVisible();
        expect(
            within(drawer).queryByRole("button", { name: "Edit layer" }),
        ).not.toBeInTheDocument();
    });
});
