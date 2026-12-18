// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    Element,
    MediaIcon,
    MediaIconStyle,
    PointGeometry,
    featureCoordinates,
    featureElement,
    type ElementDecoders,
    type Position2D,
} from "@opencop/elements";
import type { ElementMessage } from "@opencop/proto";

/** The media icon type's decoders: from the wire and from a persisted row. */
export const MEDIA_ICON_DECODERS: ElementDecoders<ElementMessage> = {
    type: "media-icon",
    fromMessage: (message, meta) =>
        MediaIcon.create({
            position: message.positions as Position2D,
            href: message.values["href"]?.string ?? "",
            size: (message.values["size"]?.double as number) ?? 15,
            meta,
        }),
    fromFeature: (feature, meta) =>
        Element.create({
            ...meta,
            type: "media-icon",
            geometry: PointGeometry.fromProperties(featureCoordinates(feature) as Position2D),
            style: MediaIconStyle.fromProperties(featureElement(feature)),
        }),
};
