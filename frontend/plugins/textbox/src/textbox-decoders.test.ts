// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { DefaultTextBoxStyle, TextBox, type TextBoxElement } from "@opencop/elements";
import { TEXTBOX_DECODERS } from "./textbox-decoders";
import type { WireMessage } from "./wire-message";

const decode = (message: WireMessage) =>
    TEXTBOX_DECODERS.fromMessage(message, {}) as TextBoxElement;

describe("the textbox decoders", () => {
    it.each([
        ["east", [0, 0, 0.02, 0, 0.02, 0.01, 0, 0.01]],
        ["west", [0.02, 0.01, 0, 0.01, 0, 0, 0.02, 0]],
    ])("keep a ring whose first edge runs %s as stored", (_edge, positions) => {
        expect(decode({ positions, values: {} }).geometry.getAllPos()).toEqual(positions);
    });

    it("decode the box's content and how it is drawn", () => {
        const element = decode({
            positions: [0, 0, 1, 0, 1, 1, 0, 1],
            values: {
                fillColor: { string: "#112233ff" },
                strokeColor: { string: "#445566ff" },
                strokeWeight: { double: 4 },
                strokeStyle: { string: "dashed" },
                text: { string: "HOLDING AREA" },
                textColor: { string: "#ff0000ff" },
                textSize: { double: 120 },
                textVisible: { bool: false },
            },
        });

        expect(TextBox.is(element)).toBe(true);
        const style = element.getStyle();
        expect(style.getFillColor()).toBe("#112233ff");
        expect(style.getStrokeColor()).toBe("#445566ff");
        expect(style.getStrokeWeight()).toBe(4);
        expect(style.getStrokePattern().name).toBe("dashed");
        expect(style.getText()).toBe("HOLDING AREA");
        expect(style.getTextColor()).toBe("#ff0000ff");
        expect(style.getTextSize()).toBe(120);
        expect(style.isTextVisible()).toBe(false);
    });

    it("fall back to the defaults for a message carrying no values", () => {
        const style = decode({ positions: [0, 0, 1, 0, 1, 1, 0, 1], values: {} }).getStyle();
        expect(style.getFillColor()).toBe(DefaultTextBoxStyle.getFillColor());
        expect(style.getStrokeColor()).toBe(DefaultTextBoxStyle.getStrokeColor());
        expect(style.getText()).toBe(DefaultTextBoxStyle.getText());
        expect(style.getTextColor()).toBe(DefaultTextBoxStyle.getTextColor());
        expect(style.getTextSize()).toBe(DefaultTextBoxStyle.getTextSize());
        expect(style.isTextVisible()).toBe(DefaultTextBoxStyle.isTextVisible());
    });
});
