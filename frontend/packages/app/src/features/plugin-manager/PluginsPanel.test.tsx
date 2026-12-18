// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { render, screen, within } from "~/test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PluginRecord } from "@opencop/contributions/host";
import type { PluginIndexState } from "./plugin-loader";
import { refusedPluginRegistry } from "./plugin-records";
import { PluginsPanel } from "./PluginsPanel";

/**
 * `/admin/plugins` must distinguish "this install has no plugins" from "we could
 * not find out which plugins to load". Both leave the table empty, and the second
 * means every plugin is missing for the session — so the empty table alone sends
 * support toward the map instead of the loader.
 */

// The panel's job is rendering the loader's outcome, not producing it — so the
// manager's records and the index state are the boundary these drive, and the
// refused plugins go through their real registry. The outcomes themselves are
// covered in `plugin-loader.test.ts`.
let state: PluginIndexState = { status: "pending" };
let records: readonly PluginRecord[] = [];
vi.mock("./plugin-records", async (importOriginal) => ({
    ...(await importOriginal<typeof import("./plugin-records")>()),
    usePluginRecords: () => records,
    usePluginIndexState: () => state,
}));

beforeEach(() => {
    state = { status: "pending" };
    records = [];
    refusedPluginRegistry.replace([]);
});

describe("PluginsPanel — a degraded plugin", () => {
    it("shows it degraded, with each contribution the host stopped calling", () => {
        records = [
            {
                manifest: { id: "acme.kit", name: "Kit", version: "1.0.0" },
                status: "active-degraded",
                problems: [],
                tripped: [{ contribution: "element-mapper/acme.kit:thing", phase: "map" }],
            },
        ];
        render(<PluginsPanel />);

        expect(screen.getByText("Degraded")).toBeInTheDocument();
        expect(
            screen.getByText(
                (_, element) =>
                    element?.tagName === "P" &&
                    element.textContent ===
                        "Stopped in this browser after repeated errors:\nelement-mapper/acme.kit:thing (map)",
            ),
        ).toBeInTheDocument();
    });
});

const ACTIVE_RECORD: PluginRecord = {
    manifest: { id: "acme.copied", name: "Copied", version: "1.0.0" },
    status: "active",
    problems: [],
    tripped: [],
};

describe("PluginsPanel — a refused plugin", () => {
    it("lists every reason it was refused, one per line", () => {
        records = [
            {
                manifest: { id: "acme.broken", name: "Broken", version: "1.0.0" },
                status: "failed",
                error: 'manifest.name missing; tools: tool "paint" draw.grammar missing',
                problems: [
                    {
                        rule: "manifest.name-missing",
                        kind: "manifest",
                        severity: "error",
                        message: "manifest.name missing",
                    },
                    {
                        rule: "tools.grammar-missing",
                        kind: "tools",
                        severity: "error",
                        message: 'tool "paint" draw.grammar missing',
                        id: "paint",
                    },
                ],
                tripped: [],
            },
        ];
        render(<PluginsPanel />);

        expect(
            screen.getByText(
                (_, element) =>
                    element?.tagName === "P" &&
                    element.textContent ===
                        'manifest.name missing\ntools: tool "paint" draw.grammar missing',
            ),
        ).toBeInTheDocument();
    });

    it("shows each refusal on its own row, even when the id is also loaded or refused twice", () => {
        state = { status: "loaded", pluginCount: 1, warnings: [] };
        records = [ACTIVE_RECORD];
        refusedPluginRegistry.replace([
            { id: "acme.copied", version: "2.0.0", reason: "a bundled plugin has this id" },
            { id: "acme.copied", version: "3.0.0", reason: "built for OpenCOP 0.6" },
        ]);
        render(<PluginsPanel />);

        const rows = screen.getAllByRole("row").filter((row) => row.textContent?.includes("acme"));
        expect(rows).toHaveLength(2);
        expect(rows[0]).toHaveTextContent("Refused");
        expect(rows[0]).toHaveTextContent("a bundled plugin has this id");
        expect(rows[1]).toHaveTextContent("Refused");
        expect(rows[1]).toHaveTextContent("built for OpenCOP 0.6");
        expect(screen.getByRole("row", { name: /Copied/ })).toHaveTextContent("Active");
        // A refusal is reported on its row, never as a page-level alert.
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
});

describe("PluginsPanel — plugin index state", () => {
    it.each(["pending", "absent"] as const)(
        "shows no alert or note when the state is %s",
        (status) => {
            state = { status } as PluginIndexState;
            render(<PluginsPanel />);
            expect(screen.queryByRole("alert")).not.toBeInTheDocument();
            expect(screen.queryByRole("status")).not.toBeInTheDocument();
        },
    );

    it("shows no alert or note on a load without warnings", () => {
        state = { status: "loaded", pluginCount: 1, warnings: [] };
        render(<PluginsPanel />);
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("shows the producer's warnings as a note above the table, each once", () => {
        const unknownId = "plugin order names acme.gone, which no loadable plugin has; ignored";
        state = { status: "loaded", pluginCount: 1, warnings: [unknownId, unknownId] };
        records = [ACTIVE_RECORD];
        render(<PluginsPanel />);

        const note = screen.getByRole("status");
        expect(note).toHaveTextContent("Check the plugin configuration");
        expect(within(note).getAllByText(unknownId)).toHaveLength(1);
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it.each([
        ["network", "could not be reached", "Reload the page"],
        ["http", "returned an error", "restart the web container"],
        ["schema", "not valid", "Fix the plugin folder, then restart the web container"],
    ] as const)(
        "reports a %s failure inside the empty table, saying what to do",
        (reason, phrase, action) => {
            state = { status: "failed", reason, detail: "503 Service Unavailable" };
            render(<PluginsPanel />);

            const alert = within(screen.getByRole("table")).getByRole("alert");
            expect(alert).toHaveTextContent(/could not be loaded/i);
            expect(alert).toHaveTextContent(new RegExp(phrase, "i"));
            expect(alert).toHaveTextContent(action);
            // Reading the index again reads the same file, so no retry is offered.
            expect(screen.queryByRole("button", { name: /retry/i })).not.toBeInTheDocument();
        },
    );

    it("interpolates the failure detail so the operator sees the actual error", () => {
        state = { status: "failed", reason: "http", detail: "503 Service Unavailable" };
        render(<PluginsPanel />);
        expect(screen.getByRole("alert")).toHaveTextContent("503 Service Unavailable");
    });

    it("says it is retrying rather than raising an alert the operator must act on", () => {
        state = { status: "retrying", attempt: 1, detail: "Failed to fetch" };
        render(<PluginsPanel />);

        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(screen.getByText(/retrying/i)).toBeInTheDocument();
    });
});
