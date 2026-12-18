// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import type { MyDataSource } from "@opencop/api";
import { canPushTo, getPushTargetSources } from "./push-eligibility.util";

function source(
    serverId: string,
    access: MyDataSource["access"],
    role: string,
    transportType: MyDataSource["transportType"] = "TCP",
): MyDataSource {
    return {
        serverId,
        serverName: serverId,
        access,
        role,
        directRole: null,
        serverState: "ACTIVE",
        via: "DIRECT",
        transportType,
        defaultVisible: true,
    };
}

describe("canPushTo", () => {
    it.each([
        ["RW", "OWNER"],
        ["RW", "ADMIN"],
        ["W", "OWNER"],
        ["W", "ADMIN"],
    ] as const)("allows %s access for a %s", (access, role) => {
        expect(canPushTo({ access, role, transportType: "TCP" })).toBe(true);
    });

    it("refuses a read-only source even for an owner", () => {
        expect(canPushTo({ access: "R", role: "OWNER", transportType: "TCP" })).toBe(false);
    });

    it.each(["EDITOR", "MEMBER", "VIEWER"])("refuses a %s on a writable source", (role) => {
        expect(canPushTo({ access: "RW", role, transportType: "TCP" })).toBe(false);
    });

    it.each(["UDP", "RTSP", "KAFKA"] as const)(
        "refuses a writable %s source even for an owner",
        (transportType) => {
            expect(canPushTo({ access: "RW", role: "OWNER", transportType })).toBe(false);
            expect(canPushTo({ access: "W", role: "OWNER", transportType })).toBe(false);
        },
    );
});

describe("getPushTargetSources", () => {
    const sources = [
        source("rw-owner", "RW", "OWNER"),
        source("w-admin", "W", "ADMIN"),
        source("read-only", "R", "OWNER"),
        source("member", "RW", "MEMBER"),
        source("removed", "RW", "OWNER"),
        source("udp-writable", "W", "OWNER", "UDP"),
    ];

    it("keeps writable TCP sources the user administers and drops sources removed from the panel", () => {
        const targets = getPushTargetSources(sources, new Set(["removed"]));
        expect(targets.map((s) => s.serverId)).toEqual(["rw-owner", "w-admin"]);
    });
});
