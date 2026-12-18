// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { Layer } from "@deck.gl/core";
import { TerrainCover } from "@deck.gl/extensions";
import type { Framebuffer } from "@luma.gl/core";
import { memoize } from "lodash";

/** luma's `updateAttachments` is typed `protected` but is public on the WebGL impl. */
type MutableFramebuffer = Framebuffer & { updateAttachments(): void };

/**
 * The outline-aware terrain cover's class, made on first use: `TerrainCover` exists only in
 * the host's patched deck.gl, so this package must load without touching it where deck.gl is
 * not patched (a plugin's tests run it against an author's own deck.gl).
 */
export const terrainOutlineCoverClass = memoize(
    (): new (targetLayer: Layer) => TerrainCover =>
        class TerrainOutlineCover extends TerrainCover {
            getRenderFramebuffer(): Framebuffer | null {
                const fbo = super.getRenderFramebuffer();
                if (fbo && !fbo.colorAttachments[1]) {
                    const { device } = this.targetLayer.context;
                    const maskTexture = device.createTexture({
                        id: this.id + "-mask",
                        format: "rgba8unorm",
                        width: fbo.width,
                        height: fbo.height,
                        sampler: { minFilter: "nearest", magFilter: "nearest" },
                    });
                    fbo.colorAttachments[1] = maskTexture.view;
                    // Bind at the GL level.
                    (fbo as MutableFramebuffer).updateAttachments();
                }
                return fbo;
            }

            delete(): void {
                const fbo = this.getRenderFramebuffer();
                fbo?.colorAttachments[1]?.destroy();
                super.delete();
            }
        },
);

/** An outline-aware terrain cover. */
export type TerrainOutlineCover = InstanceType<ReturnType<typeof terrainOutlineCoverClass>>;
