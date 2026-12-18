// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    Element,
    IconStyle,
    PointGeometry,
    Symbol,
    featureCoordinates,
    featureElement,
    type ElementDecoders,
    type Position2D,
} from "@opencop/elements";
import type { WireMessage } from "./wire-message";

/** The symbol type's decoders: from the wire and from a persisted row. */
export const SYMBOL_DECODERS: ElementDecoders<WireMessage> = {
    type: "symbol",
    fromMessage: (message, meta) =>
        Symbol.create({
            position: message.positions as Position2D,
            sidc: message.values["symbol"].string as string,
            size: (message.values["size"]?.double as number) ?? 15,
            meta,
        }),
    fromFeature: (feature, meta) => {
        const el = featureElement(feature);
        return Element.create({
            ...meta,
            type: "symbol",
            code: el["symbol"] as string | undefined,
            geometry: PointGeometry.fromProperties(featureCoordinates(feature) as Position2D),
            // No `src`: the icon is resolved from `code` by whoever draws the element, not
            // baked in at decode time.
            style: IconStyle.fromProperties(el),
        });
    },
};
