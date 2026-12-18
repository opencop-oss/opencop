// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { render } from "~/test";
import { describe, expect, it } from "vitest";
import { PreviewImage } from "./PreviewImage";

/** A canvas source reads as ready at once, so the drawn canvas renders without waiting on a load. */
const source = () => document.createElement("canvas");

const drawn = (container: HTMLElement) => container.querySelector("canvas")!;

describe("PreviewImage — sizing", () => {
    it("sizes the canvas to `size` by default", () => {
        const { container } = render(
            <PreviewImage source={source()} size={38} fallback={null} style={{ padding: 4 }} />,
        );
        expect(drawn(container).style.width).toBe("38px");
        expect(drawn(container).style.height).toBe("38px");
    });

    it("fills its parent with `fill`, keeping padding inside the border box", () => {
        const { container } = render(
            <PreviewImage
                source={source()}
                size={38}
                fill
                fallback={null}
                style={{ padding: 4, boxSizing: "content-box" }}
            />,
        );
        const canvas = drawn(container);
        expect(canvas.style.width).toBe("100%");
        expect(canvas.style.height).toBe("100%");
        expect(canvas.style.boxSizing).toBe("border-box");
        expect(canvas.style.padding).toBe("4px");
    });
});
