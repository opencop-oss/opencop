// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    Element,
    PolygonGeometry,
    TextBox,
    TextBoxStyle,
    featureCoordinates,
    featureElement,
    type ElementDecoders,
} from "@opencop/elements";
import type { WireMessage } from "./wire-message";

/** The box's fill, outline and text, from a wire message; every field defaults if absent. */
function textBoxStyle(message: WireMessage): TextBoxStyle {
    return TextBoxStyle.fromProperties({
        fillColor: message.values["fillColor"]?.string,
        strokeColor: message.values["strokeColor"]?.string,
        strokeWeight: message.values["strokeWeight"]?.double,
        strokeStyle: message.values["strokeStyle"]?.string,
        text: message.values["text"]?.string,
        textColor: message.values["textColor"]?.string,
        textSize: message.values["textSize"]?.double,
        textVisible: message.values["textVisible"]?.bool,
    });
}

/** The textbox type's decoders: from the wire and from a persisted row. */
export const TEXTBOX_DECODERS: ElementDecoders<WireMessage> = {
    type: "textbox",
    fromMessage: (message, meta) =>
        TextBox.create({
            positions: message.positions,
            style: textBoxStyle(message),
            meta,
        }),
    fromFeature: (feature, meta) =>
        Element.create({
            ...meta,
            type: "textbox",
            geometry: PolygonGeometry.fromProperties(featureCoordinates(feature)),
            style: TextBoxStyle.fromProperties(featureElement(feature)),
        }),
};
