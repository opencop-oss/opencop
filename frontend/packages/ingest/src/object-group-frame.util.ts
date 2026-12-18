// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/** What a frame on a source's event topic carries, named by its `event-type` header. */
type FrameKind = "objects" | "object-groups.snapshot" | "object-groups.changes" | "unknown";

const version = "1";

/**
 * Reads the kind of a frame from its headers. A frame with neither `event-type` nor
 * `event-version` is an object batch at version 1, which is what a frame was before the
 * header existed. A type or version this client does not know is `"unknown"`, and the caller
 * ignores the frame.
 */
export function getFrameKind(headers: Readonly<Record<string, string>> | undefined): FrameKind {
    if ((headers?.["event-version"] ?? version) !== version) return "unknown";

    const type = headers?.["event-type"] ?? "objects";
    switch (type) {
        case "objects":
        case "object-groups.snapshot":
        case "object-groups.changes":
            return type;
        default:
            return "unknown";
    }
}
