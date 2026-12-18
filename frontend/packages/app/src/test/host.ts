// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { getCurrentTest } from "vitest/suite";
import type { Host } from "@opencop/contributions/host";
import { createAppHost } from "~/features/contributions/app-host";
import { createInteractionRuntime } from "~/features/map/interaction-runtime/create";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";

const runtimes = new WeakMap<object, InteractionRuntime>();
const hosts = new WeakMap<object, Host>();

/** The test vitest is running now; throws when called outside a test or a `beforeEach`. */
function currentTest(caller: string): object {
    const test = getCurrentTest();
    if (!test) throw new Error(`${caller}: call it inside a test or a beforeEach hook`);
    return test;
}

/**
 * The interaction runtime this test runs on: built the way the composition root builds the
 * app's own, once per test, and the one {@link testHost} and the harness's `render` hand on.
 * A test reads and drives the session through it; nothing carries over to the next test.
 * Call it inside a test or a `beforeEach`.
 */
export function testRuntime(): InteractionRuntime {
    const test = currentTest("testRuntime");
    let runtime = runtimes.get(test);
    if (!runtime) {
        runtime = createInteractionRuntime();
        runtimes.set(test, runtime);
    }
    return runtime;
}

/**
 * The host this test runs on: built the way the app builds its own, once per test, over
 * {@link testRuntime}, and the one the harness's `render` provides. A test registers through
 * `testHost().contextFor(owner)` and reads `testHost().registries`; nothing carries over to
 * the next test, so nothing needs resetting. Call it inside a test or a `beforeEach`.
 */
export function testHost(): Host {
    const test = currentTest("testHost");
    let host = hosts.get(test);
    if (!host) {
        host = createAppHost(testRuntime());
        hosts.set(test, host);
    }
    return host;
}
