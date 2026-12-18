// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Tests for scripts/app-version.mjs, and that scripts/derive-app-version.sh accepts the same
// versions. Run: node --test scripts/app-version.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { VERSION } from "./app-version.mjs";

/** Each candidate, and whether it is a product version. */
const CASES = [
    ["0.7.0", true],
    ["0.7.0-dev", true],
    ["0.8.0-rc.1", true],
    ["10.20.30-rc-2.x", true],
    ["0.7", false],
    ["v0.7.0", false],
    ["0.7.0-", false],
    ["0.7.0+build.1", false],
    ["0.7.0-dev_1", false],
    ["0.7.0 ", false],
    ["release/0.7.0", false],
];

test("VERSION accepts X.Y.Z and X.Y.Z-<prerelease> only", () => {
    for (const [candidate, valid] of CASES) assert.equal(VERSION.test(candidate), valid, candidate);
});

test("derive-app-version.sh accepts exactly the versions VERSION accepts", () => {
    const script = join(import.meta.dirname, "derive-app-version.sh");
    for (const [candidate, valid] of CASES) {
        const printed = execFileSync("bash", [script], {
            encoding: "utf8",
            env: { ...process.env, APP_VERSION: candidate },
            stdio: ["ignore", "pipe", "ignore"],
        });
        assert.equal(printed, valid ? `${candidate}\n` : "", candidate);
    }
});
