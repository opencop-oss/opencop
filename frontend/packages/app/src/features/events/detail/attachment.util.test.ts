// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import type { FileAttachment, StreamKind, UrlAttachmentRecord } from "@opencop/api";
import {
    ATTACHMENT_ACCEPT,
    checkAttachmentFile,
    inferStreamKind,
    isBlockedMixedContent,
    isSourceOwnedAttachment,
    rendersInline,
    streamKindName,
    streamUrlTitle,
    urlAttachmentTitle,
} from "./attachment.util";

describe("inferStreamKind", () => {
    it.each([
        ["rtsp://camera.local/stream", "RTSP"],
        ["rtsps://camera.local/stream", "RTSP"],
        ["RTSP://camera.local/stream", "RTSP"],
        ["  rtsp://camera.local/stream  ", "RTSP"],
        ["https://cdn.example.com/live.m3u8", "HLS"],
        ["https://cdn.example.com/live.m3u8?token=abc", "HLS"],
        ["srt://relay.local:9000", "SRT"],
        ["SRT://relay.local:9000?streamid=feed1&latency=200", "SRT"],
        ["https://cdn.example.com/feed.ts", "MPEGTS"],
        ["https://cdn.example.com/FEED.TS?token=abc", "MPEGTS"],
        ["http://10.0.4.7/mjpg/video.cgi", "MJPEG"],
        ["http://10.0.4.7/axis-cgi/mjpg/video.cgi?resolution=640x480", "MJPEG"],
        ["https://cam.example.com/snapshot.jpg", "MJPEG"],
    ])("maps %s to %s", (url, expected) => {
        expect(inferStreamKind(url)).toBe(expected);
    });

    it.each(["", "   ", "camera.local/stream", "ftp://host/file", "javascript:alert(1)"])(
        "returns null for %s",
        (url) => {
            expect(inferStreamKind(url)).toBeNull();
        },
    );

    it("does not treat an .m3u8 substring outside the path end as HLS", () => {
        expect(inferStreamKind("http://host/m3u8-player/index.html")).toBe("MJPEG");
    });
});

describe("streamUrlTitle", () => {
    it.each([
        ["srt://relay.example.com:9000?streamid=feed1&latency=200", "srt://relay.example.com"],
        ["srt://relay.example.com:9000", "srt://relay.example.com"],
        ["rtsp://camera.local:554/stream/main", "rtsp://camera.local"],
        ["rtsp://camera.local/stream/main", "rtsp://camera.local"],
        ["https://cdn.example.com/live.m3u8?token=abc", "https://cdn.example.com"],
        [
            "https://video.example.com/stream/0a1b2c3d4e5f60718293a4b5c6d7e8f9",
            "https://video.example.com",
        ],
        ["http://10.0.4.7:8080/mjpg/video.cgi", "http://10.0.4.7"],
        ["https://cdn.example.com?t=0", "https://cdn.example.com"],
        ["https://cdn.example.com#t=0", "https://cdn.example.com"],
        ["srt://[::1]:9000?streamid=a", "srt://[::1]"],
        ["  rtsp://camera.local:554/s  ", "rtsp://camera.local"],
    ])("reduces %s to protocol and domain", (url, expected) => {
        expect(streamUrlTitle(url)).toBe(expected);
    });

    it("drops embedded credentials", () => {
        expect(streamUrlTitle("rtsp://admin:secret@camera.local:554/s")).toBe(
            "rtsp://camera.local",
        );
        expect(streamUrlTitle("https://admin@cam.example.com/feed.ts?x=1")).toBe(
            "https://cam.example.com",
        );
    });

    it("returns text that is not a URL as it is, minus any query", () => {
        expect(streamUrlTitle("camera-1?x=1")).toBe("camera-1");
    });
});

describe("urlAttachmentTitle", () => {
    const record = (streamKind: UrlAttachmentRecord["streamKind"], url: string) =>
        ({ streamKind, url }) as UrlAttachmentRecord;

    it.each([
        ["SRT", "srt://relay.example.com:9000?streamid=a", "srt://relay.example.com · SRT"],
        ["RTSP", "rtsp://cam.local:554/s", "rtsp://cam.local · RTSP"],
        ["MPEGTS", "https://cam.example.com/feed.ts", "https://cam.example.com · MPEG-TS"],
        ["MJPEG", "http://10.0.4.7/mjpg/video.cgi", "http://10.0.4.7 · MJPEG"],
        ["HLS", "https://cdn.example.com/live.m3u8?t=1", "https://cdn.example.com · HLS"],
    ] as const)("titles a %s attachment", (kind, url, expected) => {
        expect(urlAttachmentTitle(record(kind, url))).toBe(expected);
    });

    it("shows a kind this build doesn't know instead of undefined", () => {
        const record = { streamKind: "WEBRTC", url: "webrtc://future.example.com/x" } as unknown;

        expect(urlAttachmentTitle(record as UrlAttachmentRecord)).toBe(
            "webrtc://future.example.com · WEBRTC",
        );
        expect(streamKindName("WEBRTC" as StreamKind)).toBe("WEBRTC");
    });

    it("names every stream kind", () => {
        for (const kind of ["RTSP", "SRT", "HLS", "MPEGTS", "MJPEG"] as const) {
            expect(streamKindName(kind)).not.toBe("");
        }
    });
});

describe("isBlockedMixedContent", () => {
    // happy-dom serves pages over http:, so nothing is mixed content by default.
    it("is false for an http URL when the page itself is http", () => {
        expect(window.location.protocol).toBe("http:");
        expect(isBlockedMixedContent("http://10.0.4.7/mjpg/video.cgi")).toBe(false);
    });

    it("is false for https URLs", () => {
        expect(isBlockedMixedContent("https://cdn.example.com/live.m3u8")).toBe(false);
    });

    it("is false for rtsp URLs, which the page never fetches", () => {
        expect(isBlockedMixedContent("rtsp://camera.local/stream")).toBe(false);
    });
});

describe("isSourceOwnedAttachment", () => {
    const base: UrlAttachmentRecord = {
        id: "1",
        url: "rtsp://x",
        streamKind: "RTSP",
        access: "LOGGED_IN",
        ownerId: null,
        createdAt: "",
        usage: "EVENT_DETAIL",
        creatorId: null,
    };

    it("is true for a source-attached stream (no creator)", () => {
        expect(isSourceOwnedAttachment({ kind: "URL", record: { ...base, creatorId: null } })).toBe(
            true,
        );
    });

    it("is false for an operator-added stream", () => {
        expect(
            isSourceOwnedAttachment({ kind: "URL", record: { ...base, creatorId: "user-1" } }),
        ).toBe(false);
    });
});

describe("checkAttachmentFile", () => {
    const MB = 1024 * 1024;

    it.each([
        ["photo.JPG", 25 * MB],
        ["clip.mov", 250 * MB],
        ["voice.m4a", 100 * MB],
        ["brief.pdf", 50 * MB],
        ["report.docx", 1],
        ["data.csv", 1],
        ["readme.md", 1],
        ["anim.gif", 1],
        ["scan.bmp", 1],
        ["scan.tiff", 1],
        ["photo.jfif", 1],
    ])("accepts %s at %i bytes", (name, size) => {
        expect(checkAttachmentFile({ name, size })).toEqual({ ok: true });
    });

    it.each(["installer.exe", "macro.docm", "notes.txt", "README", ".png"])(
        "rejects %s",
        (name) => {
            expect(checkAttachmentFile({ name, size: 1 })).toEqual({
                ok: false,
                reason: "unsupportedType",
            });
        },
    );

    it.each([
        ["photo.png", 25],
        ["brief.pdf", 50],
        ["voice.mp3", 100],
        ["clip.mp4", 250],
    ])("rejects %s over its %i MB family cap", (name, maxMb) => {
        expect(checkAttachmentFile({ name, size: maxMb * MB + 1 })).toEqual({
            ok: false,
            reason: "tooLarge",
            maxMb,
        });
    });

    it("lists every accepted extension for the file picker", () => {
        expect(ATTACHMENT_ACCEPT.split(",")).toEqual(
            expect.arrayContaining([".jpg", ".mp4", ".mp3", ".pdf", ".docx", ".csv", ".md"]),
        );
    });
});

describe("rendersInline", () => {
    const file = (contentType: FileAttachment["record"]["contentType"], mimeType: string) =>
        ({ kind: "FILE", record: { contentType, mimeType } }) as FileAttachment;

    it.each([
        ["IMAGE", "image/png", true],
        ["IMAGE", "image/svg+xml", false],
        ["IMAGE", "image/tiff", false],
        ["IMAGE", "image/gif", true],
        ["VIDEO", "video/mp4", true],
        ["AUDIO", "audio/mpeg", true],
        ["DOCUMENT", "application/pdf", true],
        ["DOCUMENT", "text/csv", false],
        [
            "DOCUMENT",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            false,
        ],
        ["OTHER", "application/octet-stream", false],
    ] as const)("%s %s → %s", (contentType, mimeType, expected) => {
        expect(rendersInline(file(contentType, mimeType))).toBe(expected);
    });
});
