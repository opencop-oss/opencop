// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import Logger from "js-logger";
import type { Element, ElementDecoders, ElementTypeLookup } from "@opencop/elements";
import type { ElementMessage } from "@opencop/proto";
import { buildMeta, type DecodeOptions } from "./mappers/mappers.utils";

const logger = Logger.get("ingest");

/**
 * Decodes `ElementMessage`s into `Element`s with the decoders each type's owner registered
 * (`registerElementType`), read from `types` at each decode, so a type registered later
 * decodes from then on. A message of a type no owner registered is dropped; the application
 * starts ingest only once the plugin load has finished, so every type a plugin owns is
 * registered before the first message.
 */
export class MessageProcessor {
    private readonly types: ElementTypeLookup;

    constructor(types: ElementTypeLookup) {
        this.types = types;
    }

    /**
     * Decode an `ElementMessage`.
     *
     * Extracts identity metadata once via {@link buildMeta} and passes it to the type's
     * decoders. Options flow through meta (e.g. historical mode sets
     * `elementClass: "historical"` so the Element constructor picks the id-based key
     * strategy).
     *
     * @param message The `ElementMessage`.
     * @param options Optional decode-time overrides (e.g. elementClass).
     * @returns The decoded `Element`, or `undefined` when no owner registered the type or its
     * decoder dropped the message.
     */
    decode(message: ElementMessage, options?: DecodeOptions): Element | undefined {
        const decoders = this.types.decodersFor(message.type) as
            | ElementDecoders<ElementMessage>
            | undefined;
        if (decoders) return decoders.fromMessage(message, buildMeta(message, options));
        logger.debug("dropped a message of an unregistered element type:", message.type);
    }
}
