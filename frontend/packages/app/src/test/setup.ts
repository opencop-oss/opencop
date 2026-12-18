// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Central Vitest setup file (wired via `vitest.config.ts` → `test.setupFiles`).
 * Runs once per test file before any test. Owns, in one place:
 *   - the jest-dom matchers and the Chakra v3 DOM polyfills, through the plugin SDK's
 *     test setup (`@opencop/plugin-sdk/testing/setup`), which a plugin's tests run too
 *   - a fake IndexedDB (the real `IngestProvider` persists to it)
 *   - the MSW server lifecycle + the three-layer "no unmocked network" guarantee
 *   - a reset of module-local CSRF state between tests
 *   - a reset of the module-level `OCMPClient` singleton between tests
 *   - a `pagehide` after every test, so debounced writers flush before the next test
 *
 * No provider logic lives here — that is `index.tsx`.
 */
import "fake-indexeddb/auto";
import { clearCsrfToken } from "@opencop/api";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import { server } from "./server";
import { drainUnhandledRequests, unhandledRequests } from "./no-network";
import { virtualizerMock } from "./react-virtual-mock";
import { websocketMock } from "./websocket-mock";

// The jest-dom matchers and the Chakra UI v3 DOM polyfills: the same setup a plugin's own
// tests run.
import "@opencop/plugin-sdk/testing/setup";

// ---------------------------------------------------------------------------
// No unmocked network: HTTP calls need MSW handlers, unhandled requests fail in
// teardown, and WebSocket or sendBeacon calls throw.
// ---------------------------------------------------------------------------

// Layer 2 lives in ./no-network (imported above) so the harness self-test can
// read the tally. It catches rejections the app swallows (React Query
// `retry:false`, try/catch, fire-and-forget `.catch()`): MSW's per-request
// `error` rejects the *request*, but a swallowed rejection can still leave the
// *test* green; this tally fails in teardown regardless, naming every leaked URL.

// Layer 3: MSW's HTTP tally can't see sockets. The OCMPClient stub already
// prevents real sockets, but hard-stub the constructor as a belt so nothing
// opens one even if the stub is bypassed.
class ThrowingWebSocket {
    constructor(url: string | URL) {
        throw new Error(`Unmocked WebSocket to ${String(url)} during test`);
    }
}
if ("sendBeacon" in navigator) {
    navigator.sendBeacon = () => {
        throw new Error("Unmocked navigator.sendBeacon during test");
    };
}

beforeAll(() => {
    // Layer 1: per-request loud failure — `print.error()` names method + URL.
    server.listen({
        onUnhandledRequest(request, print) {
            unhandledRequests.push(`${request.method} ${request.url}`);
            print.error();
        },
    });
    // Install the throw-guard *after* listen(): MSW re-patches `globalThis.WebSocket`
    // with its own interceptor on listen (a read-only property), so assign via
    // defineProperty and after listen() so ours wins.
    Object.defineProperty(globalThis, "WebSocket", {
        value: ThrowingWebSocket,
        configurable: true,
        writable: true,
    });
});

beforeEach(() => {
    clearCsrfToken();
    unhandledRequests.length = 0;
    // The virtualizer stub (aliased in vitest.config.ts) carries module-level state:
    // the window size a test may have raised, and the observed item counts.
    virtualizerMock.reset();
    websocketMock.reset();
});

afterEach(() => {
    server.resetHandlers();
    // The page goes away after every test, so end it as a browser does. Debounced
    // writers flush on `pagehide` (the map store's URL storage): otherwise a write
    // armed near a test's end lands in the next test, or fires after the file's DOM
    // is torn down ("location is not defined").
    window.dispatchEvent(new Event("pagehide"));
    // The OCMPClient singleton self-cleans: RTL's auto-cleanup unmounts each
    // render, which releases the ref-counted client (clientEntry → null). We
    // deliberately do NOT import the hook here — statically pre-loading it from
    // this setup file would defeat the local `vi.mock("@opencop/websocket")` in
    // use-ocmp-client.hook.test.ts.
    const leaked = drainUnhandledRequests();
    if (leaked.length > 0) {
        throw new Error(
            `Unmocked network request(s) during test — add an MSW handler or fix the call:\n` +
                leaked.map((r) => `  • ${r}`).join("\n"),
        );
    }
});

afterAll(() => {
    server.close();
});
