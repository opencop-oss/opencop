// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { interleave, path, RenderPipeline, type Primitive } from "@opencop/scene";
import type { SessionObject, SessionStore } from "./SessionStore";

/**
 * Draws the running session's construction path, for every tool. The product is drawn where it
 * goes: an element by the element pipeline, anything else by its own pipeline. Picking any of
 * it does nothing.
 */
export class SessionPipeline extends RenderPipeline<SessionStore> {
    protected map({ construction }: SessionObject): Primitive[] {
        return [
            path({
                id: "construction",
                geometry: { positions: interleave(construction) },
                style: {
                    strokeColor: [123, 116, 116, 255],
                    strokeWidth: 3,
                    strokeDash: [3, 3],
                },
            }),
        ];
    }
}
