// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import type { EventAttachment, MediaRecord, UrlAttachment } from "@opencop/api";
import { eventQueries, selectUrlAttachments } from "./events.queries";

function stream(id: string, createdAt: string): UrlAttachment {
    return {
        kind: "URL",
        record: {
            id,
            url: `https://cam.example.com/${id}`,
            streamKind: "HLS",
            access: "LOGGED_IN",
            creatorId: "user-1",
            ownerId: null,
            createdAt,
            usage: "EVENT_DETAIL",
        },
    };
}

describe("selectUrlAttachments", () => {
    it("lists streams oldest first, so the default stream is the first one added", () => {
        const newer = stream("b", "2026-10-09T12:00:00Z");
        const older = stream("a", "2026-10-09T11:00:00Z");

        expect(selectUrlAttachments([newer, older]).map((a) => a.record.id)).toEqual(["a", "b"]);
    });
});

describe("allAttachments polling", () => {
    const interval = (data: EventAttachment[] | undefined) => {
        const { refetchInterval } = eventQueries.allAttachments("source-1", "event-1");
        const fn = refetchInterval as (query: { state: { data?: EventAttachment[] } }) => number;
        return fn({ state: { data } });
    };
    const record: MediaRecord = {
        id: "m",
        blobKey: "media/m/brief.pdf",
        originalFilename: "brief.pdf",
        contentType: "DOCUMENT",
        sizeBytes: 1,
        access: "SCOPED",
        creatorId: "user-1",
        ownerId: "user-1",
        createdAt: "2026-11-13T10:00:00Z",
        mimeType: "application/pdf",
        attributes: null,
        thumbnailOf: null,
        usage: "EVENT_DETAIL",
        status: "READY",
    };
    const pending: EventAttachment = {
        kind: "FILE",
        url: null,
        record: { ...record, status: "UPLOADING" },
        thumbnails: null,
    };
    const ready: EventAttachment = {
        kind: "FILE",
        url: "https://blob/read",
        record,
        thumbnails: null,
    };

    it("polls every 5 s while an upload is pending, so others see it finish", () => {
        expect(interval([pending])).toBe(5_000);
    });

    it("falls back to 60 s once everything is ready", () => {
        expect(interval([ready])).toBe(60_000);
        expect(interval(undefined)).toBe(60_000);
    });
});
