// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { Element, ElementDecoders } from "@opencop/elements";
import type { StyleSpec } from "@opencop/tools";

/**
 * An element type an owner adds: how its elements are decoded from the wire and from a
 * persisted row, and how they are edited. One registration per type; a second is refused.
 *
 * `type` is written short, like every id an owner declares: the host stores it as
 * `<ownerId>:<type>`, and that full name is what the backend sends and stores. The types that
 * existed before types became a registration keep their names (`LEGACY_TYPE_NAMES` in
 * `@opencop/elements`): the host assigns each to one owner, which registers it as it is; any
 * other owner is refused it. A type's name never changes once shipped.
 *
 * The elements themselves carry the stored name, since every lookup keys by it: the decoders
 * are handed it as `meta.type`, and an element they build of any other type is dropped and
 * reported against the owner. An element the owner's tool drafts carries it too (its
 * `TypeDef.type` is `<ownerId>:<type>`); the host refuses a draft of any other type.
 *
 * The host contains both decoders: one that throws drops that message or row, reported
 * against the owner, and never stops ingest. Encoding is generic (`Element.toFeature()`).
 *
 * `M` is the wire message's type: `ElementMessage` from `@opencop/proto` for the host's
 * sources.
 */
export interface ElementTypeRegistration<M = unknown> extends ElementDecoders<M> {
    /** The formatting bar's inputs for an element of the type being drawn or edited. */
    readonly style?: readonly StyleSpec[];
    /** Runs after an element of the type is saved. */
    onCommit?(element: Element): void;
}
