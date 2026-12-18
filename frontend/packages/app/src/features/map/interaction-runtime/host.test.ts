// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, beforeEach } from "vitest";
import type { InteractionHost } from "./contract";
import { attachHost, getHost } from "./host";
import { testRuntime } from "~/test/host";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";

/** The runtime this test runs on: its own, fresh per test. */
let rt: InteractionRuntime;
beforeEach(() => {
    rt = testRuntime();
});

/** One host per runtime: a runtime belongs to the one map it is attached to, made loud. */

const hostA = { a: true } as unknown as InteractionHost;
const hostB = { b: true } as unknown as InteractionHost;

const disposers: Array<() => void> = [];
afterEach(() => {
    disposers.splice(0).forEach((dispose) => dispose());
});

describe("attachHost", () => {
    it("attaches, and the disposer clears the slot", () => {
        const dispose = attachHost(rt, hostA);
        expect(getHost(rt)).toBe(hostA);
        dispose();
        expect(getHost(rt)).toBeNull();
    });

    it("a second, different host over a bound one throws — one host per runtime", () => {
        disposers.push(attachHost(rt, hostA));
        expect(() => attachHost(rt, hostB)).toThrow(/Detach the first/);
        expect(getHost(rt)).toBe(hostA);
    });

    it("re-attaching the same host is allowed, and a detached slot takes a new host", () => {
        const first = attachHost(rt, hostA);
        disposers.push(attachHost(rt, hostA));
        first();
        disposers.push(attachHost(rt, hostB));
        expect(getHost(rt)).toBe(hostB);
    });

    it("a stale disposer leaves a newer host alone", () => {
        const disposeA = attachHost(rt, hostA);
        disposeA();
        disposers.push(attachHost(rt, hostB));
        disposeA();
        expect(getHost(rt)).toBe(hostB);
    });
});
