// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { thumbnailFile } from "./create-thumbnail.util";

describe("thumbnailFile", () => {
    it.each([
        ["image/webp", "thumb_photo.webp"],
        // Safari can't encode WebP and hands back PNG instead.
        ["image/png", "thumb_photo.png"],
        ["image/jpeg", "thumb_photo.jpg"],
    ])("names a %s blob %s", (type, expected) => {
        const file = thumbnailFile(new Blob(["x"], { type }), "photo.jpg");

        expect(file.name).toBe(expected);
        expect(file.type).toBe(type);
    });
});
