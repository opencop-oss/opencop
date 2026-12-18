// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The registry watch — a session cannot outlive its descriptor, nor the pipeline
 * its product is drawn into. When a tool, or the pipeline its tool produces into,
 * is about to be deregistered (a plugin unloads, a feature's backend flag turns
 * off) while a session runs on it, the session exits first, while both still
 * resolve: the draft is aborted (or the edit rolled back) by the commands, the
 * runner rebinds to idle, and nothing is stranded. A removal the watch heard of
 * only afterwards (a registry change with no notice) exits the same way.
 */
import type { InteractionEnvironment } from "../contract";
import { getInteractionState } from "./interaction.store";
import { exit } from "./commands";
import type { RuntimeState } from "../state";

export function attachRegistryWatch(
    rt: RuntimeState,
    environment: InteractionEnvironment,
): () => void {
    const offBefore = environment.beforeRemoved(({ kind, id }) => {
        const { session } = getInteractionState(rt);
        if (session.kind === "idle" || !session.descriptorId) return;
        const runsOn =
            kind === "tool"
                ? session.descriptorId === id
                : environment.tool(session.descriptorId)?.produces?.store === id;
        if (runsOn) exit(rt);
    });
    const offAfter = environment.subscribeTools(() => {
        const { session } = getInteractionState(rt);
        if (session.kind === "idle" || !session.descriptorId) return;
        if (!environment.tool(session.descriptorId)) exit(rt);
    });
    return () => {
        offBefore();
        offAfter();
    };
}
