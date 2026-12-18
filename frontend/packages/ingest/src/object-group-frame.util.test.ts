// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";

import { getFrameKind } from "./object-group-frame.util";

describe("getFrameKind", () => {
    it("reads a frame with no headers as an object batch", () => {
        expect(getFrameKind(undefined)).toBe("objects");
        expect(getFrameKind({})).toBe("objects");
    });

    it("reads a frame with only unrelated headers as an object batch", () => {
        expect(getFrameKind({ compressed: "true" })).toBe("objects");
    });

    it.each(["objects", "object-groups.snapshot", "object-groups.changes"] as const)(
        "names a %s frame at version 1 by its type",
        (type) => {
            expect(getFrameKind({ "event-type": type, "event-version": "1" })).toBe(type);
        },
    );

    it("takes a frame with a known type and no version as version 1", () => {
        expect(getFrameKind({ "event-type": "object-groups.snapshot" })).toBe(
            "object-groups.snapshot",
        );
    });

    it.each(["objects", "object-groups.snapshot", "object-groups.changes"])(
        "ignores a %s frame at another version",
        (type) => {
            expect(getFrameKind({ "event-type": type, "event-version": "2" })).toBe("unknown");
        },
    );

    it("ignores a frame whose version is not a version it knows, with or without a type", () => {
        expect(getFrameKind({ "event-version": "2" })).toBe("unknown");
        expect(getFrameKind({ "event-type": "objects", "event-version": "" })).toBe("unknown");
    });

    it("ignores a frame with a type it does not know", () => {
        expect(getFrameKind({ "event-type": "weather", "event-version": "1" })).toBe("unknown");
        expect(getFrameKind({ "event-type": "" })).toBe("unknown");
    });
});
