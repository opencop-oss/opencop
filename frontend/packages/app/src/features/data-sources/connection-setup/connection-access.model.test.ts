// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ConnectionSetup, ProtocolSetup } from "@opencop/api";
import { describe, expect, it } from "vitest";
import {
    buildAccessChange,
    connectionAccessOptions,
    effectiveMapperId,
    selectableMapperIds,
} from "./connection-access.model";
import { NATIVE_INTEGRATION_ID } from "./tcp-setup.model";

const TCP_BASE = {
    kind: "TCP" as const,
    extractors: [],
    framings: [{ id: "framing-cot", mode: "binary" as const }],
};
const WRITER: ProtocolSetup = {
    ...TCP_BASE,
    accessModes: ["R", "W", "RW"],
    ingress: [
        { type: "EXACT_PAIR", mapperId: "mapper-cot", framingId: "framing-cot" },
        { type: "ANY_MAPPER_CUSTOM_FRAMING" },
    ],
    egress: { anyMapper: false, allowedMappers: ["egress-cot"] },
};
const TCP_SETUP: ConnectionSetup = {
    kind: "TCP",
    integration: { id: "writer", schemaVersion: 1 },
    extractorId: "extractor",
    values: {},
    mapperId: "mapper-cot",
    egressMapperId: null,
    framing: { type: "INTEGRATION", framingId: "framing-cot" },
};

describe("connectionAccessOptions", () => {
    it("offers TCP modes, with the ingress mappers paired to the stored framing", () => {
        expect(connectionAccessOptions(WRITER, TCP_SETUP, "writer", "R")).toEqual({
            modes: ["R", "W", "RW"],
            mappers: { kind: "ONLY", mapperIds: ["mapper-cot"] },
            egress: { anyMapper: false, allowedMappers: ["egress-cot"] },
        });
    });

    it("opens the ingress mapper for a stored custom framing", () => {
        const setup: ConnectionSetup = {
            ...TCP_SETUP,
            framing: { type: "CUSTOM", mode: "passthrough" },
        };

        expect(connectionAccessOptions(WRITER, setup, "writer", "R").mappers).toEqual({
            kind: "ANY",
        });
    });

    it("rules out reading for a connection storing no framing", () => {
        const setup: ConnectionSetup = { ...TCP_SETUP, mapperId: null, framing: null };

        expect(connectionAccessOptions(WRITER, setup, "writer", "W").modes).toEqual(["W"]);
    });

    it("holds Native to Read, as creation does, but keeps a stored writing mode selectable", () => {
        const setup = {
            ...TCP_SETUP,
            integration: { id: NATIVE_INTEGRATION_ID, schemaVersion: 1 },
        };

        expect(connectionAccessOptions(WRITER, setup, NATIVE_INTEGRATION_ID, "R").modes).toEqual([
            "R",
        ]);
        expect(connectionAccessOptions(WRITER, setup, NATIVE_INTEGRATION_ID, "RW").modes).toEqual([
            "R",
            "RW",
        ]);
    });

    it("limits a mapper-only transport to Read and has no egress", () => {
        const udp: ProtocolSetup = {
            kind: "UDP",
            extractors: [],
            accessModes: ["R"],
            ingress: [{ type: "ANY_MAPPER" }],
        };
        const setup: ConnectionSetup = {
            kind: "UDP",
            integration: { id: "native", schemaVersion: 1 },
            extractorId: "extractor",
            values: {},
            mapperId: "mapper-1",
        };

        expect(connectionAccessOptions(udp, setup, "native", "R")).toEqual({
            modes: ["R"],
            mappers: { kind: "ANY" },
            egress: null,
        });
    });
});

describe("selectableMapperIds", () => {
    it("adds a stored mapper the rules no longer list, once", () => {
        expect(selectableMapperIds(["a"], "archived")).toEqual(["a", "archived"]);
        expect(selectableMapperIds(["a"], "a")).toEqual(["a"]);
        expect(selectableMapperIds(["a"], "")).toEqual(["a"]);
    });
});

describe("effectiveMapperId", () => {
    it("keeps a listed choice, falls back to a lone option, otherwise none", () => {
        expect(effectiveMapperId("b", ["a", "b"])).toBe("b");
        expect(effectiveMapperId("", ["a"])).toBe("a");
        expect(effectiveMapperId("", ["a", "b"])).toBe("");
    });
});

describe("buildAccessChange", () => {
    it("sends only the mappers the mode uses", () => {
        expect(buildAccessChange("R", "in", "out")).toEqual({ access: "R", mapperId: "in" });
        expect(buildAccessChange("W", "in", "out")).toEqual({
            access: "W",
            egressMapperId: "out",
        });
        expect(buildAccessChange("RW", "in", "out")).toEqual({
            access: "RW",
            mapperId: "in",
            egressMapperId: "out",
        });
    });
});
