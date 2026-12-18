// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { DataSourceInfo } from "@opencop/api";
import type { DataSourceSectionInvoke } from "@opencop/contributions";
import type { DrawerSideNavSection } from "@opencop/ui";
import { isValidElement } from "react";
import { API_BASE, HttpResponse, http, renderHook, server, waitFor } from "~/test";
import { withPlugins } from "~/test/plugins";
import { beforeEach, describe, expect, it } from "vitest";
import { useDataSourceExtensionSections } from "./use-data-source-extension-sections.hook";
import sectionsPlugin, { FIXTURE_INTEGRATION_ID } from "~/test/fixtures/extension-sections.plugin";

const SOURCE: DataSourceInfo = {
    id: "acme-source",
    name: "Acme server",
    state: "CONNECTED",
    access: "R",
    transportType: "TCP",
    defaultVisible: true,
    integration: { integrationId: FIXTURE_INTEGRATION_ID, schemaVersion: 1 },
};

/** The `invoke` the hook hands the first section, read from the element it renders. */
function invokeOf(sections: DrawerSideNavSection[]): DataSourceSectionInvoke {
    const content = sections[0]?.content;
    if (!isValidElement<{ invoke?: DataSourceSectionInvoke }>(content) || !content.props.invoke)
        throw new Error("the section is not rendered yet");
    return content.props.invoke;
}

describe("useDataSourceExtensionSections — invoke", () => {
    withPlugins([sectionsPlugin]);

    let fileRequests = 0;
    beforeEach(() => {
        fileRequests = 0;
        server.use(
            http.get(`${API_BASE}/connections/:id/extensions`, () =>
                HttpResponse.json([
                    {
                        id: "files",
                        label: "Files",
                        operations: [{ method: "GET", path: "/files", access: "READ" }],
                    },
                ]),
            ),
            http.get(`${API_BASE}/connections/:id/extensions/files/files`, () => {
                fileRequests += 1;
                return HttpResponse.json({ items: [] });
            }),
            http.put(`${API_BASE}/connections/:id/extensions/files/files/:fileId`, ({ params }) =>
                HttpResponse.json({ id: params.fileId }),
            ),
        );
    });

    async function renderSections() {
        const view = renderHook(() =>
            useDataSourceExtensionSections({ connection: SOURCE, archived: false }),
        );
        await waitFor(() => expect(() => invokeOf(view.result.current)).not.toThrow());
        return view;
    }

    it("calls the section's own extension on the drawer's source", async () => {
        const { result } = await renderSections();
        await expect(invokeOf(result.current)("GET", "/files")).resolves.toEqual({ items: [] });
        expect(fileRequests).toBe(1);
    });

    it.each([
        "/../../users",
        "/files/..",
        "/./files",
        "/files?x=1",
        "/files#f",
        "files",
        "/files\\x",
        "//files",
        "/files/",
        "/%2e%2e/users",
        "/files%2f..",
        "",
        "/é",
        "/files\n",
    ])("refuses %s before making a request", async (path) => {
        const { result } = await renderSections();
        await expect(invokeOf(result.current)("GET", path)).rejects.toBeInstanceOf(TypeError);
        expect(fileRequests).toBe(0);
    });

    it("accepts a path whose segments are a guid", async () => {
        const { result } = await renderSections();
        await expect(invokeOf(result.current)("PUT", "/files/1b2c-4d5e", {})).resolves.toEqual({
            id: "1b2c-4d5e",
        });
    });

    it("hands a section the same invoke on every render", async () => {
        const { result, rerender } = await renderSections();
        const first = invokeOf(result.current);
        rerender();
        expect(invokeOf(result.current)).toBe(first);
    });

    it("sends options.query as the request's query, each value encoded", async () => {
        let received: URLSearchParams | undefined;
        server.use(
            http.get(`${API_BASE}/connections/:id/extensions/files/files`, ({ request }) => {
                received = new URL(request.url).searchParams;
                return HttpResponse.json({ items: [] });
            }),
        );
        const { result } = await renderSections();
        // A `+` left raw in a query reads as a space, which turns an offset into a bad instant.
        const query = { since: "2026-11-18T00:00:00+01:00", until: "a&b=c" };
        await invokeOf(result.current)("GET", "/files", undefined, { query });
        expect(Object.fromEntries(received ?? [])).toEqual(query);
    });

    it("passes the caller's signal, so an aborted call never resolves", async () => {
        const { result } = await renderSections();
        const controller = new AbortController();
        controller.abort();
        await expect(
            invokeOf(result.current)("GET", "/files", undefined, { signal: controller.signal }),
        ).rejects.toThrow();
    });
});
