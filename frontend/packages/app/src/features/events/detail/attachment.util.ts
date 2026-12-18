// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { FileAttachment, StreamKind, UrlAttachment, UrlAttachmentRecord } from "@opencop/api";

type AttachmentFamily = "IMAGE" | "VIDEO" | "AUDIO" | "DOCUMENT";

const MB = 1024 * 1024;

/** Per-family upload caps. Mirrors opencop-java `AttachmentFormat` (authoritative); change both together. */
const ATTACHMENT_MAX_BYTES: Record<AttachmentFamily, number> = {
    IMAGE: 25 * MB,
    DOCUMENT: 50 * MB,
    AUDIO: 100 * MB,
    VIDEO: 250 * MB,
};

/**
 * Accepted extensions → family. Matched on extension rather than `File.type`, which browsers
 * leave empty for some formats (e.g. `.md`). Files aren't inspected anywhere; the name decides.
 * Mirrors opencop-java `AttachmentFormat`; change both together.
 */
const ATTACHMENT_EXTENSIONS: Record<string, AttachmentFamily> = {
    jpg: "IMAGE",
    jpeg: "IMAGE",
    jpe: "IMAGE",
    jfif: "IMAGE",
    png: "IMAGE",
    webp: "IMAGE",
    gif: "IMAGE",
    bmp: "IMAGE",
    tif: "IMAGE",
    tiff: "IMAGE",
    svg: "IMAGE",
    mp4: "VIDEO",
    m4v: "VIDEO",
    mov: "VIDEO",
    webm: "VIDEO",
    mp3: "AUDIO",
    m4a: "AUDIO",
    wav: "AUDIO",
    ogg: "AUDIO",
    oga: "AUDIO",
    opus: "AUDIO",
    pdf: "DOCUMENT",
    docx: "DOCUMENT",
    csv: "DOCUMENT",
    md: "DOCUMENT",
    markdown: "DOCUMENT",
};

/** Value for a file input's `accept` attribute. */
export const ATTACHMENT_ACCEPT = Object.keys(ATTACHMENT_EXTENSIONS)
    .map((ext) => `.${ext}`)
    .join(",");

export type AttachmentFileCheck =
    | { ok: true }
    | { ok: false; reason: "unsupportedType" }
    | { ok: false; reason: "tooLarge"; maxMb: number };

/** Client-side pre-check so obviously unsupported or oversized files fail before uploading. */
export function checkAttachmentFile(file: Pick<File, "name" | "size">): AttachmentFileCheck {
    const dot = file.name.lastIndexOf(".");
    const family =
        dot <= 0 ? undefined : ATTACHMENT_EXTENSIONS[file.name.slice(dot + 1).toLowerCase()];
    if (!family) return { ok: false, reason: "unsupportedType" };
    const max = ATTACHMENT_MAX_BYTES[family];
    return file.size > max ? { ok: false, reason: "tooLarge", maxMb: max / MB } : { ok: true };
}

/**
 * Whether the file's URL renders in the browser. Matches the backend's delivery policy: images,
 * audio, video and PDF render inline; other documents, SVG (which can carry script) and TIFF
 * (which browsers can't display), download.
 * Mirrors opencop-java `MediaDelivery.of`; change both together.
 */
export function rendersInline(attachment: FileAttachment): boolean {
    const { contentType, mimeType } = attachment.record;
    return (
        (contentType === "IMAGE" && mimeType !== "image/svg+xml" && mimeType !== "image/tiff") ||
        contentType === "VIDEO" ||
        contentType === "AUDIO" ||
        mimeType === "application/pdf"
    );
}

export function getThumbnailUrl(attachment: FileAttachment): string | null {
    return (
        attachment.thumbnails?.[0]?.url ??
        (attachment.record.contentType === "IMAGE" ? attachment.url : null)
    );
}

/** Infers the stream transport from a URL's scheme/extension; null when it can't be determined yet. */
export function inferStreamKind(url: string): StreamKind | null {
    const trimmed = url.trim();
    const lower = trimmed.toLowerCase();
    if (lower.startsWith("rtsp://") || lower.startsWith("rtsps://")) return "RTSP";
    if (lower.startsWith("srt://")) return "SRT";
    if (!lower.startsWith("http://") && !lower.startsWith("https://")) return null;
    try {
        const path = new URL(trimmed).pathname.toLowerCase();
        if (path.endsWith(".m3u8")) return "HLS";
        return path.endsWith(".ts") ? "MPEGTS" : "MJPEG";
    } catch {
        return "MJPEG";
    }
}

const STREAM_KIND_NAMES: Record<StreamKind, string> = {
    RTSP: "RTSP",
    SRT: "SRT",
    HLS: "HLS",
    MPEGTS: "MPEG-TS",
    MJPEG: "MJPEG",
};

/** Protocol names are not translated: they are the same in every locale. */
export function streamKindName(kind: StreamKind): string {
    // A newer backend can send a kind this build has no name for; show it rather than "undefined".
    return STREAM_KIND_NAMES[kind] ?? kind;
}

/** MJPEG URLs are camera feeds; every other kind is a video stream. */
export function isCameraFeed(kind: StreamKind): boolean {
    return kind === "MJPEG";
}

/**
 * Just the protocol and domain of a URL, so streams on different hosts can be told apart without
 * showing ports, paths, stream ids or tokens. Embedded credentials are dropped.
 */
export function streamUrlTitle(url: string): string {
    const trimmed = url.trim();
    const parts = /^([a-z][a-z0-9+.-]*:\/\/)(?:[^/@?#]*@)?(\[[^\]]*\]|[^/:?#]*)/i.exec(trimmed);
    return parts ? `${parts[1]}${parts[2]}` : (trimmed.split(/[?#]/)[0] ?? "");
}

/** "srt://relay.example.com · SRT" — what tells one URL attachment from another. */
export function urlAttachmentTitle(record: UrlAttachmentRecord): string {
    return `${streamUrlTitle(record.url)} · ${streamKindName(record.streamKind)}`;
}

/** An http URL on an https page is blocked with no actionable error, so callers report it. */
export function isBlockedMixedContent(url: string): boolean {
    return window.location.protocol === "https:" && url.trim().toLowerCase().startsWith("http://");
}

/** Source-attached streams carry no creator; operators may not delete them. */
export function isSourceOwnedAttachment(attachment: UrlAttachment): boolean {
    return attachment.record.creatorId === null;
}

/** Translation key for a URL attachment's display label, shared by the card and the carousel title. */
export function urlAttachmentLabelKey(
    record: UrlAttachmentRecord,
): "events.cameraFeed" | "events.liveStream" {
    return isCameraFeed(record.streamKind) ? "events.cameraFeed" : "events.liveStream";
}
