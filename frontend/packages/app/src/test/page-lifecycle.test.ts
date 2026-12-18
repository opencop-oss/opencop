// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Harness self-test — proves the setup file ends each test's page with `pagehide`,
 * so a debounced write a test arms never outlives it. These are not feature tests.
 */
import { useMapStore } from "~/features/map/core/map.store";
import { afterAll, describe, expect, it, vi } from "vitest";

describe("page lifecycle between tests", () => {
    // Runs after the setup file's afterEach. The timers are fake, so the map URL
    // storage's debounce never fires on its own: only that `pagehide` can have
    // written the URL.
    afterAll(() => {
        try {
            expect(new URLSearchParams(window.location.search).get("z")).toBe("7");
        } finally {
            vi.useRealTimers();
            window.history.replaceState({}, "", "/");
        }
    });

    it("arms a map URL write that only the end of the test flushes", () => {
        vi.useFakeTimers();
        window.history.replaceState({}, "", "/map");
        useMapStore.setState({ longitude: 1, latitude: 2, zoom: 7 });

        expect(new URLSearchParams(window.location.search).get("z")).toBeNull();
    });
});
