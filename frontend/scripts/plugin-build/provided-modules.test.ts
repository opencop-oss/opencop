// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Tests for scripts/plugin-build/provided-modules.ts: the provided list and the SDK's
// host-internal rule never overlap. Run: node --test scripts/plugin-build/provided-modules.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { isHostInternal, refusalFor } from "@opencop/plugin-sdk/vite";
import { PROVIDED, workspaceEntries } from "./provided-modules.ts";

test("no provided entry is host-internal", () => {
    assert.deepEqual(PROVIDED.filter(isHostInternal), []);
});

test("the host-internal entries of the plugin-facing packages are left out, and a plugin build refuses them", () => {
    const hostOnly = workspaceEntries().filter(isHostInternal);
    assert.ok(hostOnly.length > 0, "the plugin-facing packages have host-only entries");
    for (const spec of hostOnly) {
        assert.ok(!PROVIDED.includes(spec), `${spec} is provided`);
        assert.match(refusalFor(spec, PROVIDED) ?? "", /only the OpenCOP host may use/);
    }
});

test("every other workspace entry is provided", () => {
    for (const spec of workspaceEntries().filter((entry) => !isHostInternal(entry)))
        assert.ok(PROVIDED.includes(spec), `${spec} is not provided`);
});
