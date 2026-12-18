// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Resolving a descriptor and its draw grammar, contained.
 *
 * A params-derived `grammar` is contributed code fed the operator's current
 * params, so it can throw for two reasons and neither may take the map down.
 * `ToolError` is the contract's declared refusal ("no drawable tool for these
 * params"); anything else is a defect in the subject — reported to the host's
 * environment, which attributes it to the tool's origin, rather than rethrown
 * into MapView's boundary, which would replace the whole map because one tool
 * is broken.
 */
import {
    ToolError,
    resolveGrammar,
    type DrawGrammar,
    type EditModel,
    type ToolDescriptor,
    type ToolParams,
} from "@opencop/tools";
import { getHost } from "../host";
import { genericDragModel } from "./edit-models/generic-drag.model";
import type { RuntimeState } from "../state";

/**
 * The descriptor for a session's `descriptorId` — undefined when idle,
 * unregistered, or before the runtime is attached (every command refuses then
 * anyway). Resolved through the attached host's environment: the runtime
 * never imports the registry.
 */
export function descriptorOf(rt: RuntimeState, id: string | null): ToolDescriptor | undefined {
    return id === null ? undefined : getHost(rt)?.environment.tool(id);
}

/**
 * The edit model that interprets drags over a descriptor's product — its own
 * `editModel`, else the host's generic vertex-drag model. The one resolution
 * for both halves of an edit: the drag loop hit-tests these control points and
 * the interaction layer draws them, so what is drawn is what can be grabbed.
 */
export function editModelOf(descriptor: ToolDescriptor | undefined): EditModel {
    return descriptor?.draw.editModel ?? genericDragModel;
}

export type GrammarResolution =
    /** The grammar resolved. */
    | { readonly kind: "tool"; readonly grammar: DrawGrammar }
    /** The subject declined these params (`ToolError`) — expected, nothing reported. */
    | { readonly kind: "refused"; readonly message: string }
    /** The subject threw — reported and attributed to the tool. */
    | { readonly kind: "defect" };

/**
 * A descriptor's grammar for a session's params, resolved once and contained: a refusal or
 * a defect is reported on the first resolution only.
 */
export function sessionGrammar(
    rt: RuntimeState,
    descriptor: ToolDescriptor,
    params: ToolParams,
): GrammarResolution {
    const held = rt.grammarResolutions.get(descriptor);
    if (held && held.params === params) return held.resolution;
    const resolution = resolveGrammarContained(rt, descriptor, params);
    rt.grammarResolutions.set(descriptor, { params, resolution });
    return resolution;
}

/** The grammar for the session's params, or `undefined` when there is none, or it refused or threw. */
export function grammarOf(
    rt: RuntimeState,
    descriptor: ToolDescriptor | undefined,
    params: ToolParams,
): DrawGrammar | undefined {
    if (!descriptor) return undefined;
    const resolution = sessionGrammar(rt, descriptor, params);
    return resolution.kind === "tool" ? resolution.grammar : undefined;
}

function resolveGrammarContained(
    rt: RuntimeState,
    descriptor: ToolDescriptor,
    params: ToolParams,
): GrammarResolution {
    const environment = getHost(rt)?.environment;
    let grammar: DrawGrammar;
    try {
        grammar = resolveGrammar(descriptor, params);
        // An untrusted factory may return nothing; that is a defect like a throw.
        if (!grammar) throw new Error(`"${descriptor.id}" draw.grammar resolved to nothing`);
        // Reopen the once-per-tool log latch on success, or a second, different
        // defect in the same tool is never reported.
        environment?.clearToolDefect(descriptor.id);
    } catch (err) {
        if (err instanceof ToolError) return { kind: "refused", message: err.message };
        environment?.reportToolDefect(descriptor.id, err);
        return { kind: "defect" };
    }
    return { kind: "tool", grammar };
}
