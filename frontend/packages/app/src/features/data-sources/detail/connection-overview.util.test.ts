// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { overviewGroup } from "./connection-overview.util";

describe("overviewGroup", () => {
    it.each([
        ["name", "connection"],
        ["status", "connection"],
        ["role", "connection"],
        ["lastTelemetry", "connection"],
        ["accessMode", "configuration"],
        ["mapper", "configuration"],
        ["egressMapper", "configuration"],
        ["framing", "configuration"],
        ["defaultVisible", "configuration"],
        ["delimiter:abc", "configuration"],
        ["createdAt", "activity"],
        ["updatedBy", "activity"],
        ["lastEventAt", "activity"],
    ])("puts %s in the %s card", (key, group) => {
        expect(overviewGroup(key)).toBe(group);
    });
});
