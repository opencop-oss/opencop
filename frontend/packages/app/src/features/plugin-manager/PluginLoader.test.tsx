// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpResponse, http, render, server, waitFor } from "~/test";
import { PluginLoader } from "./PluginLoader";
import { reconcilePlugins, unloadAllPlugins } from "./plugin-runtime";
import { mapperFor } from "~/test/registries";
import { testHost } from "~/test/host";

// Two fixture plugins the loader imports by URL. Each registers a mapper for a type of its own,
// which is how these tests see whether it is loaded. An entry URL under `/plugins/test/` imports the
// fixture of that name, standing in for the browser's module loader.
vi.mock("./import-plugin-entry", () => ({
    importPluginEntry: (entryUrl: string) =>
        import(
            /* @vite-ignore */ new URL(
                `./fixtures/${entryUrl.replace("/plugins/test/", "")}`,
                import.meta.url,
            ).pathname
        ),
}));
const FIRST = { id: "acme.first-plugin", entryUrl: "/plugins/test/acme-first.plugin.ts" };
const SECOND = { id: "acme.second-plugin", entryUrl: "/plugins/test/acme-second.plugin.ts" };

function serve(plugins: (typeof FIRST)[]) {
    server.use(http.get("/plugins/index.json", () => HttpResponse.json({ plugins })));
}

const loaded = (id: string) => mapperFor(`${id}:thing`) !== undefined;

describe("PluginLoader", () => {
    beforeEach(() => unloadAllPlugins());
    afterEach(() => unloadAllPlugins());

    it("loads every plugin the index lists on mount", async () => {
        serve([FIRST, SECOND]);
        render(<PluginLoader />);

        await waitFor(() => expect(loaded("acme.first-plugin")).toBe(true));
        expect(loaded("acme.second-plugin")).toBe(true);
    });

    it("keeps loaded plugins loaded through a second run", async () => {
        serve([FIRST, SECOND]);
        render(<PluginLoader />);
        await waitFor(() => expect(loaded("acme.first-plugin")).toBe(true));

        await act(() => reconcilePlugins(testHost()));

        expect(loaded("acme.first-plugin")).toBe(true);
        expect(loaded("acme.second-plugin")).toBe(true);
    });

    // The held run read an older index; a newer run finished first and unloaded FIRST.
    it("lets a run that finishes last never undo a newer one", async () => {
        serve([FIRST, SECOND]);
        render(<PluginLoader />);
        await waitFor(() => expect(loaded("acme.first-plugin")).toBe(true));

        let release!: () => void;
        const held = new Promise<void>((resolve) => (release = resolve));
        let requests = 0;
        server.use(
            http.get("/plugins/index.json", async () => {
                requests += 1;
                if (requests === 1) {
                    await held;
                    return HttpResponse.json({ plugins: [FIRST, SECOND] });
                }
                return HttpResponse.json({ plugins: [SECOND] });
            }),
        );
        const older = reconcilePlugins(testHost());
        await waitFor(() => expect(requests).toBe(1));

        await act(() => reconcilePlugins(testHost()));
        expect(loaded("acme.first-plugin")).toBe(false);

        release();
        await act(() => older);
        expect(loaded("acme.first-plugin")).toBe(false);
        expect(loaded("acme.second-plugin")).toBe(true);
    });

    it("loads nothing from a run that finishes after the loader unmounted", async () => {
        serve([FIRST, SECOND]);
        const { unmount } = render(<PluginLoader />);
        await waitFor(() => expect(loaded("acme.second-plugin")).toBe(true));

        let release!: () => void;
        const held = new Promise<void>((resolve) => (release = resolve));
        let requests = 0;
        server.use(
            http.get("/plugins/index.json", async () => {
                requests += 1;
                await held;
                return HttpResponse.json({ plugins: [SECOND] });
            }),
        );
        const late = reconcilePlugins(testHost());
        await waitFor(() => expect(requests).toBe(1));
        unmount();
        expect(loaded("acme.second-plugin")).toBe(false);

        release();
        await act(() => late);
        expect(loaded("acme.second-plugin")).toBe(false);
    });
});
