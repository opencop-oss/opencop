// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ContributionContext } from "../contribution-context.ts";
import type { FeatureAvailability } from "../feature.ts";
import type { Containment, ContributionOwner } from "../containment/index.ts";
import { noop } from "lodash";
import { createJournal, type Journal } from "./journal.ts";
import { wrapRegistrations, type Registrations } from "./wrap-registrations.ts";

/**
 * The availability gate for `owner`'s context `ctx`: what `install` registers on the gated
 * context it is handed exists exactly while `features` reports the feature available.
 *
 * The host subscribes once. On "available" it hands `install` a recording child of `ctx`
 * that journals every registration's disposer. On "unavailable", or when the returned
 * disposer runs, the journal runs newest first, each disposer contained and reported for
 * the owner. One removal path serves a flag flip, a failed install and an unload. A
 * gated context kept past that point refuses further registrations, and reports them.
 *
 * If `install` throws, what it registered is rolled back. When the feature is available
 * at the call, the throw reaches the caller, as an install-time failure; on a later turn
 * on it is reported for the owner, since its caller is the host's subscription. The gated
 * context refuses a gate of its own: nothing nests one.
 */
export function whileAvailableOn(
    ctx: Registrations,
    features: FeatureAvailability,
    containment: Pick<Containment, "reportContributionFailure">,
    owner: ContributionOwner,
): ContributionContext["whileAvailable"] {
    return (feature, install) => {
        const origin = { owner, contribution: `feature/${feature}`, phase: "whileAvailable" };
        const report = (errors: readonly unknown[]) => {
            for (const error of errors) containment.reportContributionFailure(origin, error);
        };
        /** One turn on: its journal, and whether its gated context still takes registrations. */
        interface Run {
            readonly journal: Journal;
            installing: boolean;
            closed: boolean;
        }
        let current: Run | null = null;
        let stopped = false;

        /** Roll a run back. While `install` still runs it keeps recording, rolled back after. */
        const close = (run: Run) => {
            if (!run.installing) run.closed = true;
            report(run.journal.rollback());
        };

        const off = () => {
            const run = current;
            current = null;
            if (run) close(run);
        };

        /** Install the gated set; a throw is rolled back and handed back, not rethrown. */
        const on = (): { readonly error: unknown } | undefined => {
            const run: Run = { journal: createJournal(), installing: true, closed: false };
            current = run;
            const gated: ContributionContext = {
                ...wrapRegistrations(ctx, (register) => {
                    if (run.closed) {
                        report([
                            new Error(
                                `[whileAvailable]: refused: "${owner.ownerId}" registered on its gate for "${feature}" after the feature turned off.`,
                            ),
                        ]);
                        return noop;
                    }
                    return run.journal.add(register());
                }),
                whileAvailable: () => {
                    throw new Error(
                        `[whileAvailable]: refused: "${owner.ownerId}" opened a gate inside its gate for "${feature}".`,
                    );
                },
            };
            let failure: { readonly error: unknown } | undefined;
            try {
                install(gated);
            } catch (error) {
                failure = { error };
            }
            run.installing = false;
            // A throw, or the gate turned off (or disposed) while `install` ran: undo what landed.
            if (failure || current !== run) {
                if (current === run) current = null;
                close(run);
            }
            return failure;
        };

        let subscribing = true;
        let availableAtCall = false;
        const unsubscribe = features.subscribe(feature, (available) => {
            if (subscribing) {
                availableAtCall = available;
                return;
            }
            if (stopped) return;
            if (available && !current) {
                const failure = on();
                if (failure) report([failure.error]);
            } else if (!available && current) off();
        });
        subscribing = false;

        const dispose = () => {
            if (stopped) return;
            stopped = true;
            unsubscribe();
            off();
        };
        if (availableAtCall) {
            const failure = on();
            if (failure) {
                dispose();
                throw failure.error;
            }
        }
        return dispose;
    };
}

/** An in-memory {@link FeatureAvailability} a test drives: every feature off until `set`. */
export interface InMemoryFeatureAvailability extends FeatureAvailability {
    set(feature: string, available: boolean): void;
}

/**
 * Feature availability held in memory, for a host with no app metadata (a test host). Given
 * `declared`, it refuses a feature outside it, as the app refuses one its build does not
 * declare, so a test catches a gate on a misspelled feature id.
 */
export function createFeatureAvailability({
    declared,
}: { readonly declared?: readonly string[] } = {}): InMemoryFeatureAvailability {
    const on = new Set<string>();
    const listeners = new Map<string, Set<(available: boolean) => void>>();
    const check = (feature: string) => {
        if (declared && !declared.includes(feature))
            throw new Error(
                `[feature]: refused: "${feature}" is not a runtime feature this host declares.`,
            );
    };
    return {
        subscribe(feature, onChange) {
            check(feature);
            const forFeature = listeners.get(feature) ?? new Set();
            listeners.set(feature, forFeature);
            forFeature.add(onChange);
            onChange(on.has(feature));
            return () => void forFeature.delete(onChange);
        },
        set(feature, available) {
            check(feature);
            if (on.has(feature) === available) return;
            if (available) on.add(feature);
            else on.delete(feature);
            for (const listener of [...(listeners.get(feature) ?? [])]) listener(available);
        },
    };
}
