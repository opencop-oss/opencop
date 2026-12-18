// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The test setup a plugin's tests need, for Vitest's `setupFiles`
 * (`setupFiles: ["@opencop/plugin-sdk/testing/setup"]`): the jest-dom matchers, and the DOM
 * APIs Chakra UI v3 uses that happy-dom and jsdom do not implement fully. The app's own test
 * setup runs it too, so a plugin's tests and the app's see the same DOM.
 */
import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";

// ---------------------------------------------------------------------------
// Chakra UI v3 DOM polyfills — happy-dom/jsdom don't implement these fully.
// ---------------------------------------------------------------------------
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
class IntersectionObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
        return [];
    }
    readonly root = null;
    readonly rootMargin = "";
    readonly thresholds = [];
}

globalThis.ResizeObserver = ResizeObserverMock as typeof ResizeObserver;
globalThis.IntersectionObserver =
    IntersectionObserverMock as unknown as typeof IntersectionObserver;

if (!globalThis.matchMedia) {
    globalThis.matchMedia = (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
    });
}

Element.prototype.scrollTo ??= () => {};
Element.prototype.scrollIntoView ??= () => {};
globalThis.requestAnimationFrame ??= (cb: FrameRequestCallback) =>
    setTimeout(() => cb(performance.now()), 0) as unknown as number;

if (!("createObjectURL" in URL)) {
    (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => "blob:mock";
}
if (!navigator.clipboard) {
    Object.defineProperty(navigator, "clipboard", {
        value: { writeText: vi.fn(async () => {}) },
        configurable: true,
    });
}
