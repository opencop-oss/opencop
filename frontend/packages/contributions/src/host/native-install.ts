// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ContributionContext } from "../contribution-context.ts";
import type { ContainmentLog } from "../containment/index.ts";
import {
    createContributionRecorder,
    errorsOf,
    validateContributionSet,
    type CommitTarget,
    type HeldLookup,
    type Problem,
    type ValidationEnvironment,
} from "../validation/index.ts";
import { createJournal } from "./journal.ts";
import { ContributionRefusal } from "./refusal.ts";
import { Registry } from "./registry.ts";

/** A native plugin as the composition root lists it. */
export interface NativeSubject {
    /** The subject's namespaced owner id (`opencop.shapes`). */
    readonly id: string;
    /**
     * Register the subject's contributions through `ctx`. May return a disposer
     * for side effects outside the context (a subscription it opened), as a
     * plugin's `uninstall` does.
     */
    install(ctx: ContributionContext): void | (() => void);
}

/**
 * How one native subject's install went. `failed` carries the reason — the registry's
 * own refusal message, or `subject threw during install: …` — and, for a refusal, the
 * rules it broke.
 */
export interface NativeSubjectRecord {
    readonly id: string;
    readonly status: "active" | "failed";
    readonly error?: string;
    readonly problems?: readonly Problem[];
}

export interface NativeInstaller {
    /**
     * Install native subjects, each as its own transaction, and return one disposer
     * for all of them.
     *
     * Each subject installs as a plugin does: its `install` runs against a recorder, the
     * recorded set is checked by the same rules a plugin's is, and only then committed
     * through `contextFor(subject.id)`, each disposer journaled as it lands. A subject
     * **fails as a whole** when its `install` throws, its set breaks a rule, a registry
     * refuses one of its registrations, or a gate's set fails on a later turn on. Failing
     * rolls its journal back newest first, records it `failed` with every problem, and
     * logs it once, so it leaves nothing behind. The next subject installs either way. A
     * register call after `install` returned is refused and warned about.
     *
     * Disposing runs every journal, subjects in reverse, each disposer contained,
     * clears the records, and returns what the disposers threw (also logged).
     */
    install(
        subjects: readonly NativeSubject[],
        contextFor: (subjectId: string) => ContributionContext,
    ): () => readonly unknown[];
    /** Every native subject's record, in install order. A fresh array on each change. */
    readonly getRecords: () => readonly NativeSubjectRecord[];
}

/** What the native installer checks a subject's set against. */
export interface NativeInstallerOptions {
    readonly log: ContainmentLog;
    /** The host facts the set rules need: whether a key resolves, who holds a namespace. */
    readonly environment: ValidationEnvironment;
    /** What an owner already holds, for the references a gate's set makes to its install's. */
    readonly heldBy: (ownerId: string) => HeldLookup;
}

/** The native install path. One instance per host. */
export function createNativeInstaller({
    log,
    environment,
    heldBy,
}: NativeInstallerOptions): NativeInstaller {
    const records = new Registry<NativeSubjectRecord>();

    function setRecord(record: NativeSubjectRecord): void {
        const current = records.getAll();
        records.replace(
            current.some(({ id }) => id === record.id)
                ? current.map((existing) => (existing.id === record.id ? record : existing))
                : [...current, record],
        );
    }

    function logContained(subjectId: string, errors: readonly unknown[]): void {
        for (const error of errors)
            log.error(`[native-install]: undo threw for native subject "${subjectId}":`, error);
    }

    function installOne(
        subject: NativeSubject,
        live: ContributionContext,
    ): () => readonly unknown[] {
        const journal = createJournal();
        let installing = true;
        let inert = false;

        const fail = (reason: string, error: unknown) => {
            if (inert) return;
            inert = true;
            logContained(subject.id, journal.rollback());
            setRecord({
                id: subject.id,
                status: "failed",
                error: reason,
                ...(error instanceof ContributionRefusal ? { problems: error.problems } : null),
            });
            log.error(`[native-install]: native subject "${subject.id}" failed: ${reason}`, error);
        };

        const reportLate = (method: string) =>
            log.warn(
                `[native-install]: native subject "${subject.id}" called ${method} after its install returned; nothing was registered`,
            );
        const recorder = createContributionRecorder({
            passthrough: live,
            // A gate's set is checked on each turn on, with references to what the install holds.
            gate: {
                validate: (set) =>
                    validateContributionSet(set, subject.id, environment, heldBy(subject.id)),
                refuse: (problems) => {
                    throw new ContributionRefusal("whileAvailable", problems);
                },
            },
            onLateInGate: reportLate,
        });
        // A gate's install that fails fails the subject whole, as an install does: on a turn
        // on after the install, the throw would otherwise reach only the gate's report.
        const target: CommitTarget = {
            ...live,
            whileAvailable: (feature, install) =>
                live.whileAvailable(feature, (gated) => {
                    if (inert) return;
                    try {
                        install(gated);
                    } catch (error) {
                        fail(
                            `subject threw as feature "${feature}" turned on: ${String(error)}`,
                            error,
                        );
                        if (installing) throw error;
                    }
                }),
        };

        let dispose: void | (() => void) = undefined;
        try {
            dispose = subject.install(recorder.ctx);
        } catch (error) {
            fail(`subject threw during install: ${String(error)}`, error);
        }
        recorder.close(reportLate);

        if (!inert) {
            const problems = validateContributionSet(recorder.contributes, subject.id, environment);
            if (errorsOf(problems).length > 0) {
                const refusal = new ContributionRefusal("native-install", problems);
                fail(refusal.message, refusal);
            }
        }
        // Journaled before the commit, so a rollback (unload, or a failed commit) unregisters
        // the subject's contributions first and releases its install state last.
        if (dispose && !inert) {
            journal.add(dispose);
            dispose = undefined;
        }
        if (!inert) {
            try {
                recorder.commit(target, (undo) => journal.add(undo));
            } catch (error) {
                fail(String(error), error);
            }
        }
        installing = false;
        // Refused before its commit: never journaled, so released here.
        if (dispose) logContained(subject.id, runContained(dispose));
        if (!inert) setRecord({ id: subject.id, status: "active" });

        return () => {
            inert = true;
            const errors = journal.rollback();
            logContained(subject.id, errors);
            return errors;
        };
    }

    return {
        install(subjects, contextFor) {
            const disposers = subjects.map((subject) =>
                installOne(subject, contextFor(subject.id)),
            );
            return () => {
                const errors = disposers.reverse().flatMap((dispose) => dispose());
                records.replace([]);
                return errors;
            };
        },
        getRecords: records.getAll,
    };
}

function runContained(dispose: () => void): unknown[] {
    try {
        dispose();
        return [];
    } catch (error) {
        return [error];
    }
}
