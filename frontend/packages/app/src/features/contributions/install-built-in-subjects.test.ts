// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NATIVE_OWNER_IDS } from "@opencop/contributions/validation";
import { installBuiltInSubjects, NATIVE_SUBJECT_IDS } from "./install-built-in-subjects";
import type { OCMPClient } from "@opencop/websocket";

import { hostServiceCells } from "./app-host-services";
import { nativeOwner } from "./contribution-guard";
import { getAllTools, getElementMapperEntries } from "~/test/registries";
import { testHost } from "~/test/host";
import { testRuntime } from "~/test/host";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";

/** The runtime this test runs on: its own, fresh per test. */
let rt: InteractionRuntime;
beforeEach(() => {
    rt = testRuntime();
});

/** Drives watchbox's backend flag; the real one reads the app-metadata query. */
let setWatchboxAvailable: (enabled: boolean) => void = () => undefined;

vi.mock("~/features/admin/runtime-features/runtime-feature.subscribe", () => ({
    subscribeFeature: (_id: string, onChange: (enabled: boolean) => void) => {
        setWatchboxAvailable = onChange;
        onChange(false);
        return () => {
            setWatchboxAvailable = () => undefined;
        };
    },
}));

const SUBJECT_IDS = [
    "opencop.shapes",
    "opencop.lasso",
    "opencop.media-icons",
    "opencop.measure",
    "opencop.watchbox",
];

/** What the registries hold, as counts. */
const counts = () => ({
    tools: getAllTools().length,
    mappers: getElementMapperEntries().length,
});

let dispose: () => void = () => undefined;

beforeEach(() => {
    dispose = installBuiltInSubjects(testHost(), rt);
});

afterEach(() => {
    hostServiceCells.realtimeClient.set(null);
    dispose();
});

describe("the native owner ids", () => {
    // The shared list lets a plugin's own checks refuse a native id without the host.
    it("are the composition root's, in the shared list no plugin may take", () => {
        // In order: the host ranks native owners by this list (`ownerPrecedence`).
        expect(NATIVE_SUBJECT_IDS).toEqual(NATIVE_OWNER_IDS);
    });
});

describe("installBuiltInSubjects", () => {
    it("installs every native subject, each recorded active", () => {
        expect(testHost().natives.getRecords()).toEqual(
            SUBJECT_IDS.map((id) => ({ id, status: "active" })),
        );
        expect(counts().tools).toBeGreaterThan(0);
        expect(counts().mappers).toBeGreaterThan(0);
    });

    it("records each element mapper as owned by its native subject", () => {
        for (const entry of getElementMapperEntries()) {
            expect(entry.ownerKind).toBe("native");
            expect(SUBJECT_IDS).toContain(entry.ownerId);
        }
    });

    it("is idempotent: a repeat call installs nothing more and returns the same disposer", () => {
        const before = counts();
        expect(installBuiltInSubjects(testHost(), rt)).toBe(dispose);
        expect(counts()).toEqual(before);
    });

    it("disposes everything it installed, and installs the same again", () => {
        const installed = counts();

        dispose();
        expect(counts()).toEqual({ tools: 0, mappers: 0 });
        expect(testHost().natives.getRecords()).toEqual([]);

        dispose = installBuiltInSubjects(testHost(), rt);
        expect(counts()).toEqual(installed);
    });

    it("closes the realtime subscriptions a native opened through its host services", () => {
        const client = { subscribe: vi.fn(), unsubscribe: vi.fn() };
        hostServiceCells.realtimeClient.set(client as Partial<OCMPClient> as OCMPClient);
        testHost()
            .registries.services.servicesFor(nativeOwner("opencop.watchbox"))
            .realtime.subscribe("/topic/a", vi.fn());

        dispose();

        expect(client.unsubscribe).toHaveBeenCalledWith("/topic/a", expect.any(Function));
    });

    it("journals a registration made after install, so dispose removes it too", () => {
        const before = counts();
        setWatchboxAvailable(true);
        expect(counts().tools).toBe(before.tools + 1);

        dispose();
        expect(counts()).toEqual({ tools: 0, mappers: 0 });
    });
});
