// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { Constructor } from "type-fest";
import type { FontRenderer } from "./FontRenderer";
import type { FontSettings } from "./FontSettings";
import { TinySDFRenderer } from "./TinySDFRenderer";
import type { PixelChange, PlacementChange } from "../../gpu/AtlasTexture";
import Logger from "js-logger";

const logger = Logger.get("text-render-store");

export type CharacterPlacement = {
    x: number;
    y: number;
    width: number;
    height: number;
    anchorX: number;
    anchorY: number;
    advance: number;
};

export type CharacterPlacements = Record<string, CharacterPlacement>;

export type FontAtlasProps = {
    settings?: FontSettings;
    renderer?: Constructor<FontRenderer>;
    createCanvas?: (size: number) => HTMLCanvasElement | OffscreenCanvas;
    size?: number;
    /**
     * Largest size the atlas doubles to when the glyphs in use no longer fit.
     * @default size
     */
    maxSize?: number;
};

/** Past this many glyphs placed in one frame, uploading the whole atlas is cheaper. */
const MAX_DIRTY_RECTS = 256;

/**
 * Glyphs packed in rows on one canvas, each drawn once and reference counted.
 *
 * When a glyph does not fit, the atlas repacks only if that frees real space (at least an eighth
 * of the placed glyphs are unused), then grows up to `maxSize`. Past that the glyph stays counted
 * but unplaced, drawing blank, so it can never trigger another repack on its own.
 *
 * At `maxSize`, a repack places glyphs most used first, so the least used are the ones left blank.
 * A blank glyph is retried only when some unplaced glyph is acquired: labels already drawn blank
 * stay blank after other text is removed, until new text arrives.
 */
export class FontAtlas {
    /** Map from character to reference count, including characters in use but not placed. */
    private characters: Record<string, number> = {};
    /** Placed glyphs with no references: what a repack would free. */
    private idle = 0;
    private placedCount = 0;
    /** Glyphs that failed to fit since the last repack; offsets only advance, so they still fail. */
    private unfit = new Set<string>();
    private warned = new Set<string>();
    private _placements: Record<string, CharacterPlacement> = {};

    // Current offsets for next placement.
    private xOffset: number = 0;
    private yMinOffset: number = 0;
    private yMaxOffset: number = 0;
    private pixelsChanged: PixelChange = { kind: "none" };
    private placementsChanged: PlacementChange = { kind: "none" };

    public readonly settings: Required<FontSettings>;
    public readonly baselineOffset: number;
    private readonly renderer: FontRenderer;

    public canvas: HTMLCanvasElement | OffscreenCanvas;
    private _size: number;
    private readonly maxSize: number;
    private readonly ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

    constructor(props: FontAtlasProps = {}) {
        const { settings = {}, renderer, size, maxSize, createCanvas } = props;

        this.settings = {
            fontFamily: settings.fontFamily ?? "Monaco, monospace",
            fontWeight: settings.fontWeight ?? "normal",
            fontSize: settings.fontSize ?? 64,
            buffer: settings.buffer ?? 4,
            sdf: settings.sdf ?? false,
            cutoff: settings.cutoff ?? 0.25,
            radius: settings.radius ?? 12,
            smoothing: settings.smoothing ?? 0.1,
        };
        this._size = size ?? 2048;
        this.maxSize = Math.max(this._size, maxSize ?? this._size);
        this.canvas = (createCanvas ?? defaultCanvas)(this.size);
        this.ctx = this.canvas.getContext("2d") as CanvasRenderingContext2D;
        this.applyFont();

        this.renderer = new (renderer ?? TinySDFRenderer)(this.ctx, this.settings);
        const { ascent, descent } = this.renderer.measure();
        this.baselineOffset = (ascent - descent) / 2;
    }

    public get size(): number {
        return this._size;
    }

    public get placements(): Readonly<Record<string, CharacterPlacement>> {
        return this._placements;
    }

    /** Counts a use of `char` and places it if absent; one that does not fit stays counted and draws blank. */
    public acquire(char: string) {
        const refs = this.characters[char];
        if (refs !== undefined) {
            if (refs === 0) this.idle--;
            this.characters[char]++;
            if (!this._placements[char]) this.fit(char);
            return;
        }

        this.characters[char] = 1;
        this.fit(char);
    }

    /**
     * Drops a use of `char`. At zero, a placed glyph stays drawn as idle so acquiring it again is
     * free, until a repack drops it; an unplaced one is forgotten.
     */
    public release(char: string) {
        const refs = this.characters[char];
        if (refs === undefined || refs === 0) return;
        if (refs > 1) {
            this.characters[char]--;
        } else if (this._placements[char]) {
            this.characters[char] = 0;
            this.idle++;
        } else {
            delete this.characters[char];
        }
    }

    public placement(char: string): Readonly<CharacterPlacement> | undefined {
        return this.placements[char];
    }

    public consumePixels(): typeof this.pixelsChanged {
        const res = this.pixelsChanged;
        this.pixelsChanged = { kind: "none" };
        return res;
    }

    public consumePlacements(): typeof this.placementsChanged {
        const res = { ...this.placementsChanged };
        this.placementsChanged = { kind: "none" };
        return res;
    }

    /** Places a counted glyph, repacking or growing only when that makes room. */
    private fit(char: string) {
        const canRepack = this.idle > 0 && this.idle * 8 >= this.placedCount;
        if (this.unfit.has(char) && !canRepack && this.size >= this.maxSize) return;

        const next = this.getNextPlacement(char);
        if (next) {
            this.place(char, next);
            this.markPlaced(char);
            if (this.placementsChanged.kind === "none")
                this.placementsChanged = { kind: "keys", keys: [char] };
            else if (this.placementsChanged.kind === "keys") this.placementsChanged.keys.push(char);
            return;
        }

        this.unfit.add(char);
        if (canRepack) this.repack();
        if (!this._placements[char] && this.size < this.maxSize) this.grow();
        if (!this._placements[char]) this.warnBlank(char);
    }

    /** Redraws every glyph in use onto a cleared canvas, most used first, dropping unused ones. */
    private repack() {
        this.xOffset = 0;
        this.yMinOffset = 0;
        this.yMaxOffset = 0;
        this._placements = {};
        this.placedCount = 0;
        this.unfit.clear();
        this.ctx.clearRect(0, 0, this.size, this.size);

        const inUse = Object.keys(this.characters)
            .filter((c) => this.characters[c] > 0)
            .sort((a, b) => this.characters[b] - this.characters[a]);
        const nextChars: Record<string, number> = {};
        for (const char of inUse) {
            // Counted even when it does not fit, so acquiring it again is not a new glyph.
            nextChars[char] = this.characters[char];
            const next = this.getNextPlacement(char);
            if (next) this.place(char, next);
            else this.unfit.add(char);
        }

        this.characters = nextChars;
        this.idle = 0;
        this.pixelsChanged = { kind: "all" };
        this.placementsChanged = { kind: "all" };
    }

    private grow() {
        this._size = Math.min(this.size * 2, this.maxSize);
        // Resizing clears the canvas and resets its context state.
        this.canvas.width = this.size;
        this.canvas.height = this.size;
        this.applyFont();
        this.repack();
    }

    private markPlaced(char: string) {
        if (this.pixelsChanged.kind === "all") return;
        const { x, y, width, height } = this._placements[char];
        const rect = { x, y, width, height };
        if (this.pixelsChanged.kind === "none")
            this.pixelsChanged = { kind: "rects", rects: [rect] };
        else if (this.pixelsChanged.rects.length >= MAX_DIRTY_RECTS)
            this.pixelsChanged = { kind: "all" };
        else this.pixelsChanged.rects.push(rect);
    }

    private warnBlank(char: string) {
        if (this.warned.has(char)) return;
        this.warned.add(char);
        logger.warn(`Font atlas full; drawing blank: ${char} (${char.codePointAt(0)})`);
    }

    private applyFont() {
        const { fontWeight, fontSize, fontFamily } = this.settings;
        this.ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
        this.ctx.fillStyle = "#000";
        this.ctx.textBaseline = "alphabetic";
        this.ctx.textAlign = "left";
    }

    private getNextPlacement(char: string):
        | {
              placement: CharacterPlacement;
              xOffset: number;
              yMinOffset: number;
              yMaxOffset: number;
          }
        | undefined {
        const { buffer } = this.settings;
        const { advance, width, ascent, descent } = this.renderer.measure(char);
        const height = ascent + descent;

        const overflow = this.xOffset + width + buffer * 2 > this.size;
        const x = (overflow ? 0 : this.xOffset) + buffer;
        const y = (overflow ? this.yMaxOffset : this.yMinOffset) + buffer;

        if (y + height + buffer > this.size) return;

        return {
            placement: {
                x,
                y,
                width,
                height,
                advance,
                anchorX: width / 2,
                anchorY: ascent,
            },
            xOffset: x + width + buffer,
            yMinOffset: y - buffer,
            yMaxOffset: Math.max(this.yMaxOffset, y + height + buffer),
        };
    }

    private place(
        char: string,
        next: Exclude<ReturnType<typeof this.getNextPlacement>, undefined>,
    ) {
        const { placement, xOffset, yMinOffset, yMaxOffset } = next;
        this._placements[char] = placement;
        this.placedCount++;
        this.xOffset = xOffset;
        this.yMinOffset = yMinOffset;
        this.yMaxOffset = yMaxOffset;
        this.draw(char);
    }

    private draw(char: string) {
        const { sdf } = this.settings;

        if (sdf) {
            const placement = this.placements[char];
            const measuredWidth = placement.width;
            const { data, left = 0, top = 0 } = this.renderer.draw(char);
            const x = placement.x - left;
            const y = placement.y - top;

            // snap origin to the nearest pixel
            const x0 = Math.max(0, Math.round(x));
            const y0 = Math.max(0, Math.round(y));
            const w = Math.min(data.width, this.size - x0);
            const h = Math.min(data.height, this.size - y0);
            this.ctx.putImageData(data, x0, y0, 0, 0, w, h);

            // The rendered image may extend beyond the measured glyph bounds, e.g. an SDF halo.
            // Use the entire copied image as the icon placement while preserving its layout position.
            placement.x = x0;
            placement.y = y0;
            placement.width = w;
            placement.height = h;
            placement.anchorX += w / 2 - left - measuredWidth / 2; // Resolves to w / 2 - left.
            placement.anchorY += top; // Resolves to ascent + top
        } else {
            const placement = this.placements[char];
            this.ctx.fillText(char, placement.x, placement.y + placement.anchorY);
        }
    }
}

function defaultCanvas(width: number, height = width): HTMLCanvasElement | OffscreenCanvas {
    if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
    if (typeof document === "undefined") throw new Error("No canvas available; pass createCanvas");
    return Object.assign(document.createElement("canvas"), { width, height });
}
