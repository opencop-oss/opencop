// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { MediaIcon } from "@opencop/elements";
import { ElementMessage } from "@opencop/proto";
import { MEDIA_ICON_DECODERS } from "./media-icon-decoders";

describe("the media icon decoders", () => {
    it("decode a media-icon message into a media icon carrying its href and no code", () => {
        const href = "opencop:url:/v1/layers/abc/media/def#48x24";

        const element = MEDIA_ICON_DECODERS.fromMessage(
            ElementMessage.create({
                type: "media-icon",
                positions: [-77, 38],
                values: { href: { string: href } },
            }),
            {},
        );

        if (!element || !MediaIcon.is(element)) throw new Error("Expected a media icon");
        expect(MediaIcon.getHref(element)).toBe(href);
        expect(element.getCode()).toBeUndefined();
        expect(element.geometry.getPosition()).toEqual([-77, 38]);
    });

    it("read a media icon back from the row it writes", () => {
        const href = "opencop:url:/v1/layers/abc/media/def#48x24";
        const icon = MediaIcon.create({ position: [-77, 38], href, size: 20 });

        const read = MEDIA_ICON_DECODERS.fromFeature(icon.toFeature(), {});

        if (!read || !MediaIcon.is(read)) throw new Error("Expected a media icon");
        expect(MediaIcon.getHref(read)).toBe(href);
        expect(read.geometry.getPosition()).toEqual([-77, 38]);
    });
});
