// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ContributionContext } from "../contribution-context.ts";
import type { Contributions } from "./contributions.ts";
import type { Problem } from "./problem.ts";

/** The members a recorder passes through from the live context: they register nothing. */
const PASSTHROUGH = ["panels", "queryClient", "host"] as const;
type PassthroughMember = (typeof PASSTHROUGH)[number];
type Passthrough = Pick<ContributionContext, PassthroughMember>;

/** A context's register members: each registers something and returns its disposer. */
export type RegisterMethod = Exclude<keyof ContributionContext, PassthroughMember>;

/** What a recorded set commits through: a live context's register members. */
export type CommitTarget = Omit<ContributionContext, keyof Passthrough>;

/** The set kind each register method contributes to; `undefined` for one no rule checks. */
const KIND_OF = {
    registerTool: "tools",
    registerToolbarItem: "toolbarItems",
    registerElementType: "elementTypes",
    registerElementMapper: "elementMappers",
    registerTranslations: "translations",
    registerDetailsHeader: "detailsHeaders",
    registerFilterField: "filterFields",
    registerPipeline: "pipelines",
    registerDataSourceSection: "dataSourceSections",
    registerDetailsCoordinateRow: "detailsCoordinateRows",
    registerDetailsEditForm: "detailsEditForms",
    registerDetailsInfoSection: "detailsInfoSections",
    registerContextMenuItem: "contextMenuItems",
    registerBackgroundService: "backgroundServices",
    registerPanel: "panels",
    registerPickResponse: "pickResponses",
    onSelectionAct: undefined,
    whileAvailable: undefined,
} as const satisfies Record<RegisterMethod, keyof Contributions | undefined>;

/** Whether `member` is one of a context's register members: what a recorded set commits through. */
export const isRegisterMethod = (member: string): member is RegisterMethod =>
    Object.hasOwn(KIND_OF, member);

/** One recorded register call, in call order. */
interface RecordedCall {
    readonly method: RegisterMethod;
    readonly args: readonly unknown[];
    /** The live registration's disposer, once committed. */
    dispose?: () => void;
    /** Withdrawn by its owner, before or after the commit: a later commit leaves it out. */
    dropped: boolean;
}

/** How a recorder checks and commits the set a gate records on each turn on. */
export interface GateCommit {
    /** The gated set's problems, with references to what the owner already holds. */
    validate(set: Contributions): readonly Problem[];
    /** Refuse a gated set with errors: throw, so the gate rolls back what landed. */
    refuse(problems: readonly Problem[]): never;
}

export interface RecorderOptions {
    /** The live context's members that register nothing, handed through as they are. */
    readonly passthrough?: Passthrough;
    /** How a gate's set is checked when its feature turns on. Omitted, it is committed as recorded. */
    readonly gate?: GateCommit;
    /** A register call on a gated context after its install returned. */
    readonly onLateInGate?: (method: string) => void;
}

/** A recorder: the context handed to `install`, what it recorded, and how to commit it. */
export interface ContributionRecorder {
    /** Passed to an owner's `install(ctx)`, a native subject's or a plugin's: registrations recorded. */
    readonly ctx: ContributionContext;
    /**
     * What `install` registered, by kind — the set the rules check. Populated as the owner
     * calls the register methods; read it after `install` returns.
     */
    readonly contributes: Contributions;
    /**
     * Stop recording: `install` has returned or thrown. Each later register call records
     * nothing and reports the method it called to `onLate`, so a registration made from a
     * timer or a promise is refused loudly instead of buffered where nothing reads it.
     */
    close(onLate: (method: string) => void): void;
    /**
     * Register what was recorded through `live`: the owner's bundles first, so the keys
     * its other contributions name resolve, then its other registrations in call order, then
     * its gates, so a gate that turns on during the commit sees everything its install
     * registered, whatever order the install called them in. Each disposer is
     * passed through `track` (an owner's journal) as it lands. A throw stops the commit; the
     * caller undoes what `track` recorded. May run again after that undo (a restore).
     */
    commit(
        live: Omit<ContributionContext, keyof Passthrough>,
        track: (dispose: () => void) => () => void,
    ): void;
}

/** The item a register call contributes to its kind's slice of the set. */
function itemOf(method: RegisterMethod, args: readonly unknown[]): unknown {
    // A pick response is registered as (id, response); the set holds it as one item.
    return method === "registerPickResponse" ? { id: args[0], response: args[1] } : args[0];
}

/**
 * Record an owner's `install(ctx)` registrations instead of applying them.
 *
 * This is what lets registration be an imperative call while keeping the install atomic:
 * the owner calls `ctx.registerTool(...)` and friends, the calls are recorded, the whole set
 * is validated, and only then {@link ContributionRecorder.commit} registers it. An install
 * that throws halfway, or contributes one malformed item, registers nothing. The same
 * recorder serves a native subject and a plugin, and a gate's turn on.
 *
 * Each register method returns a disposer at once: before the commit it withdraws the call,
 * after it removes the live registration.
 */
export function createContributionRecorder(options: RecorderOptions = {}): ContributionRecorder {
    const calls: RecordedCall[] = [];
    const contributes: Record<string, unknown[]> = {};
    let onLate: ((method: string) => void) | undefined;

    const record =
        (method: RegisterMethod) =>
        (...args: unknown[]): (() => void) => {
            if (onLate) {
                onLate(method);
                return () => undefined;
            }
            const call: RecordedCall = { method, args, dropped: false };
            calls.push(call);
            const kind = KIND_OF[method];
            const item = itemOf(method, args);
            if (kind) (contributes[kind] ??= []).push(item);
            return () => {
                if (call.dropped) return;
                // Withdrawn for good: a restore that commits this set again leaves it out.
                call.dropped = true;
                if (call.dispose) return call.dispose();
                if (kind) {
                    const slice = contributes[kind];
                    slice.splice(slice.indexOf(item), 1);
                }
            };
        };

    const registrations = Object.fromEntries(
        (Object.keys(KIND_OF) as RegisterMethod[]).map((method) => [method, record(method)]),
    ) as unknown as CommitTarget;

    // Each pass-through member is read from the live context when the owner reads it.
    const ctx = Object.defineProperties(
        { ...registrations },
        Object.fromEntries(
            PASSTHROUGH.map((member) => [
                member,
                { get: () => required(options.passthrough)[member], enumerable: true },
            ]),
        ),
    ) as ContributionContext;

    /** A gate's install, as the live gate runs it on each turn on: recorded, checked, committed. */
    const gated =
        (install: (gated: ContributionContext) => void) =>
        (live: ContributionContext): void => {
            const child = createContributionRecorder({
                passthrough: live,
                gate: options.gate,
                onLateInGate: options.onLateInGate,
            });
            try {
                install(child.ctx);
            } finally {
                child.close((method) => options.onLateInGate?.(method));
            }
            if (options.gate) {
                const problems = options.gate.validate(child.contributes);
                if (problems.some(({ severity }) => severity === "error"))
                    options.gate.refuse(problems);
            }
            // The live gate journals each registration on its own context.
            child.commit(live, (dispose) => dispose);
        };

    return {
        ctx,
        contributes: contributes as Contributions,
        close(late) {
            onLate = late;
        },
        commit(live, track) {
            const ordered = [
                ...calls.filter(({ method }) => method === "registerTranslations"),
                ...calls.filter(
                    ({ method }) =>
                        method !== "registerTranslations" && method !== "whileAvailable",
                ),
                ...calls.filter(({ method }) => method === "whileAvailable"),
            ];
            for (const call of calls) call.dispose = undefined;
            for (const call of ordered) {
                if (call.dropped) continue;
                const args =
                    call.method === "whileAvailable"
                        ? [
                              call.args[0],
                              gated(call.args[1] as (gated: ContributionContext) => void),
                          ]
                        : call.args;
                const register = live[call.method] as (...a: readonly unknown[]) => () => void;
                call.dispose = track(register(...args));
            }
        },
    };
}

function required(passthrough: Passthrough | undefined): Passthrough {
    if (!passthrough) throw new Error("[recorder]: this context has no host members");
    return passthrough;
}
