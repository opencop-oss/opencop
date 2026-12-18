// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { heldSource, type RenderSource } from "@opencop/scene";
import { SESSION_STORE_ID, type ToolDescriptor } from "@opencop/tools";
import {
    getInteractionState,
    subscribeInteraction,
} from "../../interaction-runtime/session/selectors";
import { sessionConstructionPath } from "./session-render";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";

/** What the running session draws for every tool: its construction path. */
export interface SessionObject {
    readonly key: "current";
    readonly construction: number[];
}

/** The running session as a store of at most one object. */
export interface SessionStore extends RenderSource<SessionObject> {
    /** Start following the interaction session; returns the stop. */
    connect(): () => void;
}

export function createSessionStore(
    interaction: InteractionRuntime,
    resolveTool: (descriptorId: string) => ToolDescriptor | undefined,
): SessionStore {
    const held = heldSource<SessionObject>(SESSION_STORE_ID);
    const sync = () => {
        const { session } = getInteractionState(interaction);
        const construction = sessionConstructionPath(interaction, session, resolveTool);
        held.set(construction ? { key: "current", construction } : null);
    };

    return {
        getAll: held.getAll,
        ref: held.ref,
        on: held.on,
        off: held.off,
        connect() {
            sync();
            return subscribeInteraction(interaction, (state, previous) => {
                if (state.session !== previous.session || state.rev !== previous.rev) sync();
            });
        },
    };
}
