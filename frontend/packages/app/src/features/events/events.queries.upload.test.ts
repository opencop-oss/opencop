// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { QueryClient } from "@tanstack/react-query";
import type { AttachmentUploadTicket, FileAttachment } from "@opencop/api";
import { server, http, HttpResponse, API_BASE } from "~/test";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createThumbnail = vi.hoisted(() => vi.fn());

vi.mock("@opencop/ui", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@opencop/ui")>()),
    createThumbnail,
}));

import { eventMutations } from "./events.queries";

const ATTACHMENTS = `${API_BASE}/events/source-1/event-1/attachments`;
const BLOB = "https://blob.test/media-1?sp=c";
const THUMB_BLOB = "https://blob.test/thumb-1?sp=c";

const TICKET: AttachmentUploadTicket = {
    id: "media-1",
    uploadUrl: BLOB,
    contentType: "application/pdf",
    thumbnail: null,
};

function upload(file: File) {
    const { mutationFn } = eventMutations.attachments.upload(new QueryClient());
    const run = mutationFn as (vars: {
        sourceId: string;
        objectId: string;
        file: File;
    }) => Promise<FileAttachment>;
    return run({ sourceId: "source-1", objectId: "event-1", file });
}

/** Records what reaches the core API and blob storage, in order. */
function serveUpload(ticket: AttachmentUploadTicket, blobStatus = 201) {
    const calls: string[] = [];
    const puts: { url: string; contentType: string | null; blobType: string | null }[] = [];
    let started: unknown;
    server.use(
        http.post(`${ATTACHMENTS}/uploads`, async ({ request }) => {
            started = await request.json();
            calls.push("start");
            return HttpResponse.json(ticket, { status: 201 });
        }),
        http.put("https://blob.test/*", ({ request }) => {
            calls.push("put");
            puts.push({
                url: request.url,
                contentType: request.headers.get("content-type"),
                blobType: request.headers.get("x-ms-blob-type"),
            });
            return new HttpResponse(null, { status: blobStatus });
        }),
        http.post(`${ATTACHMENTS}/media-1/complete`, () => {
            calls.push("complete");
            return HttpResponse.json({ kind: "FILE", url: "https://blob.test/read" });
        }),
        http.delete(`${ATTACHMENTS}/media-1`, () => {
            calls.push("delete");
            return new HttpResponse(null, { status: 204 });
        }),
    );
    return { calls, puts, started: () => started };
}

describe("attachment upload", () => {
    beforeEach(() => {
        createThumbnail.mockReset();
        createThumbnail.mockResolvedValue(null);
    });

    it("starts the upload, sends the bytes straight to storage, then completes it", async () => {
        const file = new File(["%PDF"], "brief.pdf", { type: "application/pdf" });
        const seen = serveUpload(TICKET);

        await upload(file);

        expect(seen.calls).toEqual(["start", "put", "complete"]);
        expect(seen.started()).toEqual({ filename: "brief.pdf", sizeBytes: file.size });
        expect(seen.puts).toEqual([
            { url: BLOB, contentType: "application/pdf", blobType: "BlockBlob" },
        ]);
    });

    it("sends the thumbnail alongside the file", async () => {
        const thumb = new File(["t"], "thumb_photo.webp", { type: "image/webp" });
        createThumbnail.mockResolvedValue(thumb);
        const seen = serveUpload({
            ...TICKET,
            contentType: "image/png",
            thumbnail: { id: "thumb-1", uploadUrl: THUMB_BLOB, contentType: "image/webp" },
        });

        await upload(new File(["png"], "photo.png", { type: "image/png" }));

        expect(seen.started()).toEqual(
            expect.objectContaining({
                thumbnail: { filename: "thumb_photo.webp", sizeBytes: thumb.size },
            }),
        );
        expect(seen.puts).toContainEqual({
            url: THUMB_BLOB,
            contentType: "image/webp",
            blobType: "BlockBlob",
        });
    });

    it("deletes the attachment when the bytes never reach storage", async () => {
        const seen = serveUpload(TICKET, 403);

        await expect(upload(new File(["x"], "brief.pdf"))).rejects.toThrow("HTTP 403");

        expect(seen.calls).toEqual(["start", "put", "delete"]);
    });
});
