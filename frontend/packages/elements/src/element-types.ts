// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { Element } from "./Element.ts";
import type { PartialOCFeature } from "./event.ts";
import type { ElementMeta } from "./types/TypeDef.ts";

/** A persisted row's identity, read once: what a type's `fromFeature` spreads into its element. */
export interface FeatureMeta extends Partial<ElementMeta> {
    attributes?: Record<string, unknown>;
}

/**
 * What decoding an element of one type takes, from its two sources: a message off the wire
 * (a live source's websocket message, a history chunk's) and a persisted row (IndexedDB,
 * written by `Element.toFeature()`). Encoding is generic: `toFeature()` writes every type's
 * row, so nothing here encodes.
 *
 * `M` is the wire message's type. This package does not import the wire format; whoever
 * registers decoders states it.
 */
export interface ElementDecoders<M = unknown> {
    /**
     * The element type the decoders build. Where the host looks decoders up, it is the stored
     * name, the one every element of the type carries and the backend stores and sends:
     * `<ownerId>:<name>` for a type an owner adds, a legacy name as it is (see
     * {@link LEGACY_TYPE_NAMES}). An owner registering decoders writes its own type short.
     */
    readonly type: string;
    /**
     * Builds the element a wire message describes. `meta` is its identity, already read, and
     * `meta.type` the stored name the element must carry. `undefined` drops the message as one
     * this type cannot decode.
     */
    fromMessage(message: M, meta: Partial<ElementMeta>): Element | undefined;
    /**
     * Builds the element a persisted row describes. `meta` is its identity, already read
     * from the row, and `meta.type` the stored name the element must carry; the row's element
     * properties and geometry are the decoder's to read (`featureCoordinates`,
     * `featureModifiers`).
     */
    fromFeature(feature: PartialOCFeature, meta: FeatureMeta): Element | undefined;
}

/** Looks up the decoders of one element type; `undefined` when no owner registered it. */
export interface ElementTypeLookup {
    decodersFor(type: string): ElementDecoders | undefined;
}

/**
 * The element types that can be decoded now, as ingest follows them: each type's decoders, the
 * registered types, and a signal when either changes. The host's element-type registry
 * implements it; registering goes through the host, never through this interface.
 */
export interface ElementTypeSource extends ElementTypeLookup {
    /** The registered types' stored names; a fresh array on each change. */
    types(): readonly string[];
    /** Called after every registration and removal; returns the unsubscribe. */
    subscribe(listener: () => void): () => void;
}

/**
 * The element type names that existed before types became a registration. They are wire and
 * storage data, so they never change and are never prefixed: one owner registers each as it is,
 * and no other owner may. The set is closed: a new type is `<ownerId>:<name>`. Which owner holds
 * each is the host's to say.
 */
export const LEGACY_TYPE_NAMES: ReadonlySet<string> = new Set([
    "point",
    "line",
    "arrow",
    "angle",
    "polygon",
    "circle",
    "ellipse",
    "rectangle",
    "media-icon",
    "symbol",
    "graphic",
    "textbox",
]);
