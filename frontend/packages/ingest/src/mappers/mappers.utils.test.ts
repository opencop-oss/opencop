// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { ElementMessage } from "@opencop/proto";
import * as uuid from "uuid";
import { buildMeta } from "./mappers.utils";

describe("buildMeta", () => {
    it("maps protobuf start and time fields into element metadata", () => {
        const id = uuid.parse("11111111-1111-4111-8111-111111111111");
        const source = uuid.parse("22222222-2222-4222-8222-222222222222");
        const message = ElementMessage.create({
            id,
            objectId: "event-1",
            source,
            displayName: "Test Event",
            stale: 3_000,
            start: 1_000,
            time: 2_000,
        });

        expect(buildMeta(message)).toEqual({
            id: "11111111-1111-4111-8111-111111111111",
            objectId: "event-1",
            displayName: "Test Event",
            source: "22222222-2222-4222-8222-222222222222",
            start: 1_000,
            time: 2_000,
            stale: 3_000,
        });
    });

    it("includes elementClass when passed in options", () => {
        const message = ElementMessage.create({
            id: uuid.parse("11111111-1111-4111-8111-111111111111"),
            objectId: "event-1",
            source: uuid.parse("22222222-2222-4222-8222-222222222222"),
            displayName: "Test Event",
            stale: 3_000,
        });

        const result = buildMeta(message, { elementClass: "historical" });
        expect(result.elementClass).toBe("historical");
    });

    it("appends idSuffix to the id when a non-empty suffix is given", () => {
        const message = ElementMessage.create({
            id: uuid.parse("11111111-1111-4111-8111-111111111111"),
            objectId: "event-1",
            source: uuid.parse("22222222-2222-4222-8222-222222222222"),
            displayName: "Test Event",
            stale: 3_000,
        });

        const result = buildMeta(message, { idSuffix: "7" });
        expect(result.id).toBe("11111111-1111-4111-8111-111111111111:7");
    });

    it("does not modify the id when idSuffix is an empty string", () => {
        const message = ElementMessage.create({
            id: uuid.parse("11111111-1111-4111-8111-111111111111"),
            objectId: "event-1",
            source: uuid.parse("22222222-2222-4222-8222-222222222222"),
            displayName: "Test Event",
            stale: 3_000,
        });

        const result = buildMeta(message, { idSuffix: "" });
        expect(result.id).toBe("11111111-1111-4111-8111-111111111111");
    });

    it("produces the same id as before when no options are passed", () => {
        const message = ElementMessage.create({
            id: uuid.parse("11111111-1111-4111-8111-111111111111"),
            objectId: "event-1",
            source: uuid.parse("22222222-2222-4222-8222-222222222222"),
            displayName: "Test Event",
            stale: 3_000,
        });

        expect(buildMeta(message).id).toBe(
            uuid.stringify(uuid.parse("11111111-1111-4111-8111-111111111111")),
        );
    });
});
