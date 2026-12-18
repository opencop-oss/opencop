// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { API_BASE, http, HttpResponse, render, screen, server, waitFor } from "~/test";
import { AdminBuildFooter } from "./AdminBuildFooter";

describe("AdminBuildFooter", () => {
    beforeEach(() => {
        vi.stubEnv("VITE_APP_VERSION", "0.7.0");
        vi.stubEnv("VITE_BUILD_SHA", "abc1234");
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it.each([
        {
            version: "0.7.0-oss",
            webRevision: undefined,
            serverRevision: undefined,
            expected: "v0.7.0-oss",
        },
        { webRevision: "unknown", serverRevision: "", expected: "v0.7.0" },
        { webRevision: "abc1234", serverRevision: "unknown", expected: "v0.7.0 (web abc1234)" },
        { webRevision: "", serverRevision: "def5678", expected: "v0.7.0 (server def5678)" },
        {
            webRevision: "abc1234",
            serverRevision: "def5678",
            expected: "v0.7.0 (web abc1234, server def5678)",
        },
    ])(
        "shows $expected when both versions match",
        async ({ version = "0.7.0", webRevision, serverRevision, expected }) => {
            vi.stubEnv("VITE_APP_VERSION", version);
            vi.stubEnv("VITE_BUILD_SHA", webRevision);
            server.use(
                http.get(`${API_BASE}/app-metadata`, () =>
                    HttpResponse.json({
                        appVersion: version,
                        admin: { bff: { revision: serverRevision } },
                    }),
                ),
            );

            render(<AdminBuildFooter />);

            expect(await screen.findByText(expected)).toBeVisible();
        },
    );

    it("replaces the Web build when matching server metadata arrives", async () => {
        server.use(
            http.get(`${API_BASE}/app-metadata`, () => HttpResponse.json({ appVersion: "0.7.0" })),
        );

        render(<AdminBuildFooter />);

        expect(screen.getByText("web v0.7.0 abc1234")).toBeVisible();
        expect(await screen.findByText("v0.7.0 (web abc1234)")).toBeVisible();
        expect(screen.queryByText("web v0.7.0 abc1234")).not.toBeInTheDocument();
    });

    it("shows a message when the server metadata request fails", async () => {
        server.use(
            http.get(`${API_BASE}/app-metadata`, () => new HttpResponse(null, { status: 500 })),
        );

        render(<AdminBuildFooter />);

        expect(await screen.findByText("Server metadata unavailable")).toBeVisible();
    });

    it("keeps the Web build visible until the final metadata retry fails", async () => {
        const retries = 3;
        const finalAttempt = retries + 1;
        const queryClient = new QueryClient({
            defaultOptions: { queries: { retry: retries, retryDelay: 0 } },
        });
        let attempts = 0;
        let releaseFinalResponse!: () => void;
        const finalResponse = new Promise<void>((resolve) => {
            releaseFinalResponse = resolve;
        });
        server.use(
            http.get(`${API_BASE}/app-metadata`, async () => {
                attempts += 1;
                if (attempts === finalAttempt) await finalResponse;
                return new HttpResponse(null, { status: 500 });
            }),
        );

        render(<AdminBuildFooter />, { queryClient });

        try {
            await waitFor(() => expect(attempts).toBe(finalAttempt));
            expect(screen.getByText("web v0.7.0 abc1234")).toBeVisible();
            expect(screen.queryByText("Server metadata unavailable")).not.toBeInTheDocument();
        } finally {
            releaseFinalResponse();
        }
        expect(await screen.findByText("Server metadata unavailable")).toBeVisible();
    });

    it.each([
        { revision: undefined, expected: "unknown" },
        { revision: "def5678", expected: "def5678" },
    ])("shows server $expected when its version is missing", async ({ revision, expected }) => {
        server.use(
            http.get(`${API_BASE}/app-metadata`, () =>
                HttpResponse.json({ features: [], admin: { bff: { revision } } }),
            ),
        );

        render(<AdminBuildFooter />);

        expect(
            await screen.findByText(
                `version metadata missing: web v0.7.0 abc1234, server ${expected}`,
            ),
        ).toBeVisible();
    });

    it("shows both build identities when their versions differ", async () => {
        server.use(
            http.get(`${API_BASE}/app-metadata`, () =>
                HttpResponse.json({ appVersion: "0.7.1", admin: { bff: { revision: "def5678" } } }),
            ),
        );

        render(<AdminBuildFooter />);

        expect(
            await screen.findByText("version mismatch: web v0.7.0 abc1234, server v0.7.1 def5678"),
        ).toBeVisible();
    });
});
