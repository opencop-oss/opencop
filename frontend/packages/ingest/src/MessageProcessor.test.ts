// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Point, type ElementDecoders } from "@opencop/elements";
import { createTestElementTypes } from "./test-support/element-types";
import { ElementMessage } from "@opencop/proto";
import * as uuid from "uuid";
import { describe, expect, it } from "vitest";
import { MessageProcessor } from "./MessageProcessor";

function message(type: string): ElementMessage {
    return ElementMessage.create({
        type,
        id: uuid.parse("11111111-1111-4111-8111-111111111111"),
        objectId: "entity",
        source: uuid.parse("22222222-2222-4222-8222-222222222222"),
        displayName: "Entity",
        positions: [-77, 38],
        stale: 0,
        values: {},
    });
}

/** Decodes any message as a point at its position. */
const pointDecoders = (type: string): ElementDecoders<ElementMessage> => ({
    type,
    fromMessage: (message, meta) =>
        Point.create({ position: [message.positions[0], message.positions[1]], meta }),
    fromFeature: () => undefined,
});

describe("MessageProcessor", () => {
    it("decodes a message with its type's registered decoders, its identity read once", () => {
        const types = createTestElementTypes();
        types.register(pointDecoders("acme.owner:thing"));

        const element = new MessageProcessor(types).decode(message("acme.owner:thing"));

        expect(element?.geometry.getAllPos()).toEqual([-77, 38]);
        expect(element?.objectId).toBe("entity");
        expect(element?.getDisplayName()).toBe("Entity");
    });

    it("drops a message of a type no owner registered", () => {
        expect(new MessageProcessor(createTestElementTypes()).decode(message("nowhere"))).toBe(
            undefined,
        );
    });

    it("reads the registry at each decode, so a type registered later decodes from then on", () => {
        const types = createTestElementTypes();
        const processor = new MessageProcessor(types);
        expect(processor.decode(message("late"))).toBe(undefined);

        types.register(pointDecoders("late"));

        expect(processor.decode(message("late"))).toBeDefined();
    });
});
