// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { render, screen } from "~/test";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { noop } from "lodash";
import { Circle, PolylineGeometry, type DraftObject } from "@opencop/elements";
import { ELEMENT_STORE_ID, circleGrammar, type StyleSpec } from "@opencop/tools";
import { nativeOwner } from "@opencop/contributions/containment";
import type { Session } from "~/features/map/interaction-runtime/session/interaction.store";
import { resetInteractionForTest, setSessionForTest } from "~/test/interaction";
import { registerTool } from "~/test/registries";
import { testHost } from "~/test/host";
import { DrawingTool } from "./DrawingTool";

const FILL: StyleSpec = {
    label: "Fill",
    input: { type: "swatch", defaultValue: "#fff", onChange: noop },
};

/** A draw of the tool `descriptorId` with `draft` in flight. */
const drawing = (descriptorId: string, draft: DraftObject): Session => ({
    kind: "draw",
    descriptorId,
    epoch: 1,
    params: {},
    custody: false,
    draft: { object: draft, placed: true },
    locked: 0,
});

describe("DrawingTool's formatting bar", () => {
    let removeType: () => void;

    beforeEach(() => {
        removeType = testHost().registries.elementTypes.register(nativeOwner("opencop.shapes"), {
            type: "circle",
            fromMessage: () => undefined,
            fromFeature: () => undefined,
            style: [FILL],
        });
    });

    afterEach(() => {
        resetInteractionForTest();
        removeType();
    });

    it("shows the drafted element's type's inputs", () => {
        registerTool({
            id: "circleTool",
            produces: { store: ELEMENT_STORE_ID, type: "circle" },
            draw: { grammar: circleGrammar },
        });
        setSessionForTest(drawing("circleTool", Circle.create({ origin: [0, 0], radius: 10 })));

        render(<DrawingTool />);

        expect(screen.getByRole("button", { name: "Fill" })).toBeInTheDocument();
    });

    it("reads a non-element draft's kind as no element type, even one an element type shares", () => {
        // A range-ring tool's own draft, of kind "circle", drawn by its own pipeline.
        registerTool({
            id: "rangeRing",
            produces: { store: "rings" },
            draw: { grammar: circleGrammar },
        });
        const ring = { key: "r", type: "circle", geometry: new PolylineGeometry([0, 0], 2) };
        setSessionForTest(drawing("rangeRing", ring));

        render(<DrawingTool />);

        expect(screen.queryByRole("button", { name: "Fill" })).not.toBeInTheDocument();
    });
});
