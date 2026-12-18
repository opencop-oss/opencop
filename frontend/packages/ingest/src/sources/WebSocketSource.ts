// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { OCMPClient, OCMPSubscribeOptions } from "@opencop/websocket";
import { Source } from "./Source";
import Logger from "js-logger";
import { ElementMessage, SocketMessage } from "@opencop/proto";
import type { MessageProcessor } from "../MessageProcessor";
import type { Element } from "@opencop/elements";
import type { ObjectGroupActions } from "../ObjectGroupStore";
import { getFrameKind } from "../object-group-frame.util";
import { decodeObjectGroupsChanges } from "../object-group-changes.util";
import { decodeObjectGroupsSnapshot } from "../object-group.util";

const logger = Logger.get("ws_source");

export const destinationPrefix = "/topic/queue/event/";
export const messages = "/user/queue/messages";

export interface SyncMessage {
    source: string;
    state: "STARTING" | "FINISHED";
}

export function decodeMultiPayload(bytes: Uint8Array): Uint8Array[] {
    return SocketMessage.MultiPayload.decode(bytes).payload;
}

/**
 * Decodes a `MultiPayload` frame with `processor`, dropping an element of a type no owner
 * registered. `undefined` when it decoded none.
 */
export function decodeElements(
    bytes: Uint8Array,
    processor: MessageProcessor,
): Element[] | undefined {
    const elements: Element[] = [];

    for (const b of decodeMultiPayload(bytes)) {
        const elementMessage = ElementMessage.decode(b);
        const element: Element | undefined = processor.decode(elementMessage);
        if (element) {
            logger.debug("Decoded element: ", element);
            elements.push(element);
        }
    }

    if (elements.length > 0) {
        return elements;
    }
}

/** Websocket {@link Source source} using {@link OCMPClient}. */
export class WebSocketSource extends Source {
    private readonly client: OCMPClient;
    private readonly destination: string;
    private generation: number = 0;
    private objectGroups?: ObjectGroupActions;

    private sync!: (bytes: Uint8Array) => void;

    /** `processor` decodes this source's objects with the decoders each type's owner registered. */
    private readonly processor: MessageProcessor;

    constructor(id: string, client: OCMPClient, destination: string, processor: MessageProcessor) {
        super(id);
        this.client = client;
        this.destination = destination;
        this.processor = processor;
    }

    protected onEnable(): void {
        this.sync = this.getSync(++this.generation);
        this.client.subscribe(messages, this.sync);
        // The messages queue has no `onError`: only the event topic carries Object Groups, and its
        // failures are the ones this source reports.
        this.client.subscribe(this.destination, this.live, {
            onSubscribe: this.awaitSnapshot,
            onError: this.subscriptionEnded,
        });
    }

    protected onDisable(): void {
        this.client.unsubscribe(messages, this.sync);
        this.client.unsubscribe(this.destination, this.live);
    }

    /**
     * Bind where this source writes its Object Groups. The source owns its event topic: the
     * server sends one snapshot per subscription and a second `SUBSCRIBE` gets nothing, so a
     * handler added to the topic elsewhere would never be sent one.
     */
    bindObjectGroups(actions: ObjectGroupActions): this {
        this.objectGroups = actions;
        return this;
    }

    /**
     * A `SUBSCRIBE` for the event topic went out (enable, reconnect, resync or the client's retry
     * after a failure), so a snapshot will supersede what is held. Sends nothing, so it is not
     * gated.
     */
    private awaitSnapshot = () => {
        this.objectGroups?.awaitSnapshot(this.id);
    };

    /**
     * The server ended or refused the event topic's subscription. A refusal marks the groups
     * denied and a failure marks them failed; any other code is not about whether groups can be
     * served, so it is ignored here (the client's own sink has logged it).
     */
    private subscriptionEnded: NonNullable<OCMPSubscribeOptions["onError"]> = (error) => {
        if (error.code === "SUBSCRIBE_DENIED") {
            this.objectGroups?.markDenied(this.id);
        } else if (error.code === "SUBSCRIPTION_FAILED") {
            this.objectGroups?.markFailed(this.id);
        }
    };

    /** Reads a frame by the kind its headers name; a kind this client does not know is ignored. */
    private live = (bytes: Uint8Array, headers?: Readonly<Record<string, string>>) => {
        const kind = getFrameKind(headers);
        if (kind === "objects") {
            const elements = decodeElements(bytes, this.processor);
            if (elements) this.handler?.(elements);
        } else if (kind === "object-groups.snapshot") {
            this.liveSnapshot(bytes);
        } else if (kind === "object-groups.changes") {
            this.liveChanges(bytes);
        } else if (kind === "unknown") {
            logger.debug("Ignoring a frame of a kind this client does not know:", headers);
        } else {
            const _exhaustive: never = kind;
            throw new Error(`Unsupported frame kind: ${_exhaustive as string}`);
        }
    };

    /**
     * A snapshot replaces what is held. One that does not decode, or is not a single complete part,
     * is dropped and the held state stays; it does not end a wait for a snapshot, so a source
     * waiting for one keeps ignoring changes.
     */
    private liveSnapshot(bytes: Uint8Array) {
        try {
            const state = decodeObjectGroupsSnapshot(bytes);
            if (state) {
                this.objectGroups?.replace(this.id, state);
            } else {
                // The decoder logs why it was refused; this says what follows from it.
                logger.warn(
                    `Object groups of source ${this.id}: the snapshot was not read; what is held stays as it was, and if a snapshot was awaited, changes stay ignored until one is read`,
                );
            }
        } catch (error) {
            logger.warn("Failed to decode object group snapshot:", error);
        }
    }

    /**
     * Changes apply to the held groups when they are the next revision. A frame that does not
     * decode or cannot be applied leaves the held groups as they were, and never reaches the
     * objects, which are a separate path.
     */
    private liveChanges(bytes: Uint8Array) {
        try {
            const outcome = this.objectGroups?.apply(this.id, decodeObjectGroupsChanges(bytes));
            if (outcome === "gap" || outcome === "unreadable") this.resync(outcome);
        } catch (error) {
            logger.warn("Failed to apply object group changes:", error);
        }
    }

    /**
     * Where a source recovers from changes it cannot follow, a frame missing from the sequence or
     * one holding an operation it cannot read: it resubscribes to the event topic for a new
     * snapshot, and the store ignores the frames that follow until it arrives, so one resync is
     * made, not several.
     */
    private resync(reason: "gap" | "unreadable") {
        logger.warn(
            `Object groups of source ${this.id} cannot follow a ${reason} changes frame; asking the server for a new snapshot`,
        );
        // No minimum interval. The wait caps a burst at one resync; a bad frame after a
        // snapshot is a new event, so a server that sends one on every change gets a resync
        // on every change.
        this.client.resubscribe(this.destination);
    }

    /** Ensure stale FINISHED messages are ignored. */
    private getSync = (generation: number) => (bytes: Uint8Array) => {
        try {
            // Decode the message as JSON
            const text = new TextDecoder().decode(bytes);
            const message: SyncMessage = JSON.parse(text);

            // Only handle FINISHED state messages
            if (
                message.state === "FINISHED" &&
                message.source === this.id &&
                generation === this.generation
            ) {
                this.setState("enabled");
            }
        } catch (error) {
            // Silently ignore malformed messages
            logger.warn("Failed to parse source sync state message:", error);
            this.setState("error");
        }
    };
}
