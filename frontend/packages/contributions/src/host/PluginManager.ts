// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import Logger from "js-logger";
import { noop } from "lodash";
import type { HostServices } from "../host-services.ts";
import type { PluginManifest, PluginModule } from "../plugin/index.ts";
import {
    STOPPING_MANIFEST_RULES,
    legacyTypesOf,
    validateManifest,
    type ManifestProblem,
    type Problem,
} from "../validation/index.ts";
import {
    createContributionRecorder,
    formatProblem,
    validateContributionSet,
    type CommitTarget,
    type ContributionRecorder,
    type HeldLookup,
} from "../validation/index.ts";
import { createJournal, type Journal } from "./journal.ts";
import { ContributionRefusal } from "./refusal.ts";

import type { ContributionOrigin } from "../containment/index.ts";
import type { ContributionContext } from "../contribution-context.ts";

const logger = Logger.get("plugin-host");

/**
 * A plugin's lifecycle status. `active-degraded`: loaded, but the host has stopped calling at
 * least one of its contributions after it threw too often in a row; re-registering or
 * reloading it re-arms them.
 */
export type PluginStatus = "active" | "active-degraded" | "failed";

/** Whether a plugin runs: loaded and committed, whatever its run-time health. */
export const isRunning = (status: PluginStatus): boolean =>
    status === "active" || status === "active-degraded";

/** The status the manager stores: `active-degraded` is derived from the trips on each read. */
type StoredStatus = Exclude<PluginStatus, "active-degraded">;

/** A contribution the host has stopped calling: which one, and which of its members. */
export interface TrippedContribution {
    readonly contribution: string;
    readonly phase: string;
}

/** Displayable record for the admin view. */
export interface PluginRecord {
    readonly manifest: PluginManifest;
    readonly status: PluginStatus;
    /**
     * Why the plugin is not running, when `status` is `failed`. On a
     * running plugin: why a newer version did not replace it, or why one of its gates did not
     * turn on.
     */
    readonly error?: string;
    /**
     * Every problem the manifest and the contributions raised, warnings included —
     * empty for a plugin that loaded clean. `error` is the operator's summary of the
     * errors among them.
     */
    readonly problems: readonly (Problem | ManifestProblem)[];
    /** The contributions tripped now, when `status` is `active-degraded`; empty otherwise. */
    readonly tripped: readonly TrippedContribution[];
}

/**
 * What a host supplies the manager — built by `createHost`'s `pluginRegistrar` from the
 * app's own options: the context a plugin's recorded set commits through, and the facts its
 * rules check against. A plugin's `install` receives the same context a native subject does.
 */
export interface PluginRegistrar {
    /**
     * The live context the plugin `pluginId` registers through, on the host's registries:
     * the same one a native subject's recorded set commits through, under a plugin owner.
     */
    contextFor(pluginId: string): ContributionContext;
    /**
     * What the plugin `pluginId` already holds, for the references its gate's set makes to its
     * install's. Omitted, a gate's set resolves only within itself.
     */
    heldBy?(pluginId: string): HeldLookup;
    /**
     * The owner ids the app's native plugins hold. A plugin may not take one, so
     * an owner id in a log line or a registry entry names exactly one owner.
     */
    readonly reservedOwnerIds: readonly string[];
    /**
     * Whether a translation key resolves in the host's i18n instance, for the rules
     * that check a contribution's keys. The plugin's own bundles are counted on top.
     */
    translationExists(key: string): boolean;
    /** The owner holding a translation namespace, if any: a plugin may not take one another holds. */
    namespaceHolder(namespace: string): string | undefined;
    /** The owner a legacy element type name is assigned to, if any. */
    legacyTypeOwner(type: string): string | undefined;
    /**
     * Assign a legacy element type name to a plugin (its manifest's `legacyTypes`) until the
     * returned undo runs. Throws for a name another owner holds.
     */
    claimLegacyType(type: string, pluginId: string): () => void;
    /**
     * Every record, after each load and unload — for an admin view to mirror. The
     * manager keeps no state outside the instance, so one constructed in a test shares
     * nothing with the app's.
     */
    onRecordsChange?(records: readonly PluginRecord[]): void;
    /**
     * A plugin called a register method after its `install` returned or threw. The call
     * registered nothing; omitted, it is logged as a warning.
     */
    onLateRegistration?(pluginId: string, method: string): void;
    /**
     * Close what the plugin opened through its host services (its realtime subscriptions).
     * Called once no version of the plugin stays loaded: on unload, and on a failed load with
     * none running. Not on a reload, where the new version holds the same owner.
     */
    releaseOwner?(pluginId: string): void;
    /**
     * The host's tripped origins, and a change signal for them: a plugin whose contribution
     * trips reads `active-degraded` until every one of its origins is re-armed. Omitted, the
     * manager reports no run-time status.
     */
    readonly trips?: {
        tripped(): readonly ContributionOrigin[];
        subscribe(listener: () => void): () => void;
        /**
         * Re-arm every origin the plugin `pluginId` contributed, when a new version of it
         * commits or it unloads — the origins no registry re-arms on its own included.
         */
        rearm?(pluginId: string): void;
    };
}

interface ManagedPlugin {
    manifest: PluginManifest;
    status: StoredStatus;
    error?: string;
    problems: readonly (Problem | ManifestProblem)[];
    /** Undoes everything this plugin registered. */
    journal: Journal;
    module?: PluginModule;
    /** What `install` recorded, kept so a reload whose commit fails can put this version back. */
    recorder?: ContributionRecorder;
    /**
     * The disposer `install` returned, if any: run with `uninstall`, never by a rollback, so a
     * retired version's state stays alive until its replacement commits.
     */
    installDispose?: () => void;
    /** Closes what this version's `ctx.host` opened, and refuses what it opens after. */
    closeHost?: () => readonly unknown[];
    /** A gate that did not turn on, by feature: its refusal or throw, until a clean turn on. */
    readonly gateFailures: Map<string, GateFailure>;
}

/** Why a plugin's gate did not turn on. */
interface GateFailure {
    readonly message: string;
    readonly problems: readonly Problem[];
}

/**
 * One plugin version's `ctx.host`: the owner's services, with the subscriptions this version
 * opens tracked, so the manager can close them once the version is refused, replaced or
 * unloaded. A subscribe after that is refused and reported to `onLate`. Built on first read,
 * so a context with no host members fails only when the plugin reads one.
 */
function versionHost(owner: () => HostServices, onLate: (method: string) => void) {
    const open = new Set<() => void>();
    let closed = false;
    let host: HostServices | undefined;
    return {
        get host(): HostServices {
            if (host) return host;
            const services = owner();
            host = {
                ...services,
                realtime: {
                    subscribe(destination, handler) {
                        if (closed) {
                            onLate("host.realtime.subscribe");
                            return noop;
                        }
                        const close = services.realtime.subscribe(destination, handler);
                        const dispose = () => {
                            if (open.delete(dispose)) close();
                        };
                        open.add(dispose);
                        return dispose;
                    },
                },
            };
            return host;
        },
        close(): readonly unknown[] {
            closed = true;
            const errors: unknown[] = [];
            for (const dispose of [...open]) {
                try {
                    dispose();
                } catch (err) {
                    errors.push(err);
                }
            }
            return errors;
        },
    };
}

/** A problem as the operator reads it: a manifest's by its message, a contribution's by kind and message. */
function summarize(problem: Problem | ManifestProblem): string {
    return problem.kind === "manifest" ? problem.message : formatProblem(problem);
}

function isPluginModule(value: unknown): value is PluginModule {
    if (typeof value !== "object" || value === null) return false;
    const module = value as Record<string, unknown>;
    // `typeof null === "object"`, so null-check both — otherwise a `manifest: null`
    // slips through here and throws later in validateManifest (`manifest.id`).
    return (
        typeof module.manifest === "object" &&
        module.manifest !== null &&
        typeof module.install === "function"
    );
}

/**
 * The single install path for plugins. Loads, validates (atomically), registers
 * contributions, drives the lifecycle, and isolates runtime failures so a bad
 * plugin degrades rather than white-screening the app.
 */
export class PluginManager {
    private readonly plugins = new Map<string, ManagedPlugin>();
    private readonly registrar: PluginRegistrar;
    private readonly offTrips: () => void;

    constructor(registrar: PluginRegistrar) {
        this.registrar = registrar;
        // A trip or a re-arm changes a record's status: mirror it to the admin view.
        this.offTrips = registrar.trips?.subscribe(() => this.syncRecords()) ?? noop;
    }

    /**
     * Stop mirroring records: the manager reports nothing after this. Unload its plugins
     * first; a manager replaced by another must not write over the new one's records.
     */
    dispose(): void {
        this.offTrips();
    }

    /**
     * Install → validate → register a plugin module. All-or-nothing: `install`
     * only records what the plugin contributes, so a throw or any validation miss
     * leaves nothing registered and marks the plugin failed.
     */
    load(module: unknown): PluginRecord {
        if (!isPluginModule(module)) {
            return this.fail(
                { id: "<unknown>", name: "<unknown>", version: "0" },
                "invalid plugin: missing manifest/install",
            );
        }

        const { manifest } = module;
        const manifestProblems = validateManifest(
            manifest,
            this.registrar.reservedOwnerIds,
            (type) => this.registrar.legacyTypeOwner(type),
        );
        const stopping = manifestProblems.filter(({ rule }) => STOPPING_MANIFEST_RULES.has(rule));
        if (stopping.length > 0) {
            return this.fail(
                manifest,
                manifestProblems.map(({ message }) => message).join("; "),
                manifestProblems,
            );
        }

        // Run `install` against a recorder rather than the live registries, so the
        // plugin's registrations are buffered. This keeps an imperative install
        // API atomic: a plugin that throws part-way through has registered
        // nothing, so there is no partial state to unwind. The recorder closes when
        // `install` returns or throws: a later call is reported and records nothing.
        const reportLate = (method: string) => this.reportLateRegistration(manifest.id, method);
        const live = this.registrar.contextFor(manifest.id);
        const scoped = versionHost(() => live.host, reportLate);
        // The plugin's legacy type claims are checked as if made: they are committed only with
        // the rest.
        const claimed = new Set(legacyTypesOf(manifest));
        const environment = {
            translationExists: (key: string) => this.registrar.translationExists(key),
            namespaceHolder: (namespace: string) => this.registrar.namespaceHolder(namespace),
            legacyTypeOwner: (type: string) =>
                claimed.has(type) ? manifest.id : this.registrar.legacyTypeOwner(type),
        };
        const recorder = createContributionRecorder({
            // The members that register nothing come from the plugin's live context; its
            // `host` is this version's, so what it opens closes with this version.
            passthrough: {
                get panels() {
                    return live.panels;
                },
                get queryClient() {
                    return live.queryClient;
                },
                get host() {
                    return scoped.host;
                },
            },
            // A gate's set is checked on each turn on, as a native's is.
            gate: {
                validate: (set) =>
                    validateContributionSet(
                        set,
                        manifest.id,
                        environment,
                        this.registrar.heldBy?.(manifest.id),
                    ),
                refuse: (problems) => {
                    throw new ContributionRefusal("whileAvailable", problems);
                },
            },
            onLateInGate: reportLate,
        });
        let installDispose: (() => void) | void;
        try {
            installDispose = module.install(recorder.ctx);
        } catch (err) {
            recorder.close(reportLate);
            this.discard(manifest, undefined, scoped.close);
            return this.fail(manifest, `plugin threw during install: ${String(err)}`);
        }
        recorder.close(reportLate);

        const problems = [
            ...manifestProblems,
            ...validateContributionSet(recorder.contributes, manifest.id, environment),
        ];
        const errors = problems.filter(({ severity }) => severity === "error");
        if (errors.length > 0) {
            this.discard(manifest, installDispose, scoped.close);
            return this.fail(manifest, errors.map(summarize).join("; "), problems);
        }

        // A reload retires the running version, commits the new one, and puts the running one
        // back if the commit fails. Retiring removes the running version's registrations (the
        // new version declares the same ids, so both cannot be held at once) but defers its
        // `uninstall`: its registrations close over state its `install` made, and a restore
        // needs that state alive. Deferred to here, so a version that fails its manifest,
        // `install` or validation never disturbs the running one.
        const incumbent = this.plugins.get(manifest.id);
        const retiring = incumbent?.status === "active" ? incumbent : undefined;
        if (retiring) this.rollback(retiring);

        const managed: ManagedPlugin = {
            manifest,
            status: "active",
            problems,
            journal: createJournal(),
            module,
            recorder,
            ...(typeof installDispose === "function" && { installDispose }),
            closeHost: scoped.close,
            gateFailures: new Map(),
        };

        // Committing the validated set is the last throw-prone step: a registry may refuse
        // an id another owner holds. Roll back whatever registered, so one bad plugin is a
        // `failed` record rather than an aborted load loop or partial state.
        try {
            this.registerContributions(managed);
        } catch (err) {
            this.rollback(managed);
            this.discard(manifest, managed.installDispose, scoped.close);
            const reason = `plugin threw during load: ${String(err)}`;
            const refused = err instanceof ContributionRefusal ? err.problems : [];
            if (retiring) return this.restore(retiring, manifest, reason, refused);
            return this.fail(manifest, reason, refused);
        }

        if (retiring) this.uninstall(retiring);
        this.plugins.set(manifest.id, managed);
        // A new version starts clean: what tripped or was logged under the old one is re-armed.
        this.rearm(manifest.id);
        this.syncRecords();
        return this.toRecord(managed);
    }

    /**
     * Unregister everything the plugin contributed, newest first, then release what its
     * `install` made (the disposer it returned, its `uninstall`, what its `ctx.host` opened):
     * the reverse of setup, so a dependent torn down by an unregister still finds the
     * plugin's state alive. Returns what threw, each also logged, so a caller that ignores it
     * loses nothing.
     */
    unload(id: string): readonly unknown[] {
        const managed = this.plugins.get(id);
        if (!managed) return [];
        const errors: unknown[] = [...this.rollback(managed)];
        errors.push(...this.uninstall(managed));
        errors.push(...this.releaseOwner(id));
        this.plugins.delete(id);
        this.rearm(id);
        this.syncRecords();
        return errors;
    }

    /** Manifest metadata + status for each loaded plugin (admin view). */
    list(): PluginRecord[] {
        return [...this.plugins.values()].map((managed) => this.toRecord(managed));
    }

    /**
     * Claim the plugin's legacy type names (its manifest's `legacyTypes`), then commit its
     * recorded set through its live context, journaling each undo.
     */
    private registerContributions(managed: ManagedPlugin): void {
        const { id } = managed.manifest;
        for (const type of legacyTypesOf(managed.manifest))
            managed.journal.add(this.registrar.claimLegacyType(type, id));
        managed.recorder?.commit(this.commitTarget(managed), (dispose) =>
            managed.journal.add(dispose),
        );
    }

    /**
     * The plugin's live context, with each gate's turn on watched: a gated set refused, or a
     * gated install that throws, once the plugin runs is put on its record — the admin view
     * shows it — and rethrown, so the gate rolls back what landed. A clean turn on clears it.
     * During the load's own commit the throw only fails the load.
     */
    private commitTarget(managed: ManagedPlugin): CommitTarget {
        const live = this.registrar.contextFor(managed.manifest.id);
        const whileAvailable: CommitTarget["whileAvailable"] = (feature, install) =>
            live.whileAvailable(feature, (gated) => {
                try {
                    install(gated);
                } catch (err) {
                    this.gateFailed(managed, feature, err);
                    throw err;
                }
                if (managed.gateFailures.delete(feature)) this.syncRecords();
            });
        // A proxy, not a spread: a test registrar's context answers its members on read.
        return new Proxy(live, {
            get: (target, member) =>
                member === "whileAvailable" ? whileAvailable : Reflect.get(target, member),
        });
    }

    /** Put a running plugin's gate failure on its record. A version still committing has none. */
    private gateFailed(managed: ManagedPlugin, feature: string, err: unknown): void {
        if (this.plugins.get(managed.manifest.id) !== managed) return;
        const problems = err instanceof ContributionRefusal ? err.problems : [];
        managed.gateFailures.set(feature, {
            message: `feature "${feature}" did not turn on: ${String(err)}`,
            problems,
        });
        this.syncRecords();
    }

    /**
     * Put a retired version back after its replacement failed to commit: commit its recorded
     * contributions again under a fresh journal. It stays `active`, and the replacement's
     * failure is returned under the replacement's manifest. If the restore throws too, both versions are gone and the record
     * is `failed`, naming both reasons.
     */
    private restore(
        retired: ManagedPlugin,
        manifest: PluginManifest,
        reason: string,
        problems: readonly (Problem | ManifestProblem)[],
    ): PluginRecord {
        retired.journal = createJournal();
        try {
            this.registerContributions(retired);
        } catch (restoreError) {
            this.rollback(retired);
            this.uninstall(retired);
            this.plugins.delete(retired.manifest.id);
            return this.fail(
                manifest,
                `${reason}; restoring the running version threw: ${String(restoreError)}`,
                problems,
            );
        }
        this.keptRunning(retired, manifest, reason);
        return { manifest, status: "failed", error: reason, problems, tripped: [] };
    }

    /**
     * A version that did not replace the running one: the running one stays, and its record
     * says why the new one did not load, until a later version loads. Logged as well.
     */
    private keptRunning(running: ManagedPlugin, manifest: PluginManifest, reason: string): void {
        running.error = `version ${manifest.version} did not load; ${running.manifest.version} kept: ${reason}`;
        logger.warn(`plugin "${manifest.id}": ${running.error}`);
        this.syncRecords();
    }

    /**
     * Release what a refused version's `install` made: the disposer it returned, and what
     * its `ctx.host` opened. Its registrations are already gone. Contained and logged.
     */
    private discard(
        manifest: PluginManifest,
        dispose: (() => void) | void,
        closeHost: () => readonly unknown[],
    ): void {
        const errors: unknown[] = [];
        if (typeof dispose === "function") {
            try {
                dispose();
            } catch (err) {
                errors.push(err);
            }
        }
        errors.push(...closeHost());
        for (const err of errors)
            logger.error(`releasing refused "${manifest.id}" ${manifest.version} threw:`, err);
    }

    /**
     * Release what the plugin's install made: the disposer `install` returned, then its
     * `uninstall`, then what its `ctx.host` opened, each contained. Returns what they threw,
     * also logged.
     */
    private uninstall(managed: ManagedPlugin): readonly unknown[] {
        const errors: unknown[] = [];
        for (const release of [managed.installDispose, managed.module?.uninstall]) {
            if (!release) continue;
            try {
                release.call(managed.module);
            } catch (err) {
                errors.push(err);
            }
        }
        errors.push(...(managed.closeHost?.() ?? []));
        for (const err of errors)
            logger.error(`uninstall threw for "${managed.manifest.id}":`, err);
        return errors;
    }

    /** Re-arm the plugin's origins, contained: a re-arm that throws must not fail a load. */
    private rearm(pluginId: string): void {
        try {
            this.registrar.trips?.rearm?.(pluginId);
        } catch (err) {
            logger.error(`re-arming "${pluginId}" threw:`, err);
        }
    }

    /** Release the plugin's host services, contained. Returns what threw, also logged. */
    private releaseOwner(pluginId: string): readonly unknown[] {
        try {
            this.registrar.releaseOwner?.(pluginId);
            return [];
        } catch (err) {
            logger.error(`releasing host services threw for "${pluginId}":`, err);
            return [err];
        }
    }

    private reportLateRegistration(pluginId: string, method: string): void {
        if (this.registrar.onLateRegistration) this.registrar.onLateRegistration(pluginId, method);
        else
            logger.warn(
                `plugin "${pluginId}" called ${method} after install returned; nothing was registered`,
            );
    }

    /**
     * Undo the plugin's registrations newest first, each contained, so a disposer
     * that throws neither strands the ones after it nor escapes into `unload`'s
     * caller (the loader's reconcile loop).
     */
    private rollback(managed: ManagedPlugin): readonly unknown[] {
        const errors = managed.journal.rollback();
        for (const error of errors) {
            logger.error(`unregister threw for "${managed.manifest.id}":`, error);
        }
        return errors;
    }

    private fail(
        manifest: PluginManifest,
        error: string,
        problems: readonly (Problem | ManifestProblem)[] = [],
    ): PluginRecord {
        const managed: ManagedPlugin = {
            manifest,
            status: "failed",
            error,
            problems,
            journal: createJournal(),
            gateFailures: new Map(),
        };

        // Never clobber an instance that is already installed and working. A
        // failed *reload* (bad new version, entitlement blip, transient fetch)
        // must leave the running one intact — overwriting its record here would
        // orphan its unregister thunks, stranding its contributions in the
        // registries with nothing able to remove them. The caller still gets the
        // failure; the admin view keeps showing the version that actually works.
        // (A previously *failed* record carries no registrations, so replacing it
        // is safe and keeps the reported error current.)
        const running = this.plugins.get(manifest.id);
        if (running?.status !== "active") {
            // No version runs: close what the failed one opened through its host services.
            this.releaseOwner(manifest.id);
            this.plugins.set(manifest.id, managed);
            this.syncRecords();
        } else if (running !== managed) {
            this.keptRunning(running, manifest, error);
        }

        return this.toRecord(managed);
    }

    /** Mirror the current records into the reactive registry the admin view reads. */
    private syncRecords(): void {
        this.registrar.onRecordsChange?.(this.list());
    }

    private toRecord(managed: ManagedPlugin): PluginRecord {
        const tripped = managed.status === "active" ? this.trippedOf(managed.manifest.id) : [];
        const gates = [...managed.gateFailures.values()];
        const error = [managed.error, ...gates.map(({ message }) => message)]
            .filter(Boolean)
            .join("; ");
        return {
            manifest: managed.manifest,
            status: tripped.length > 0 ? "active-degraded" : managed.status,
            ...(error && { error }),
            problems: [...managed.problems, ...gates.flatMap(({ problems }) => problems)],
            tripped,
        };
    }

    /** The plugin's own tripped origins: a native's trip, or another plugin's, is not its. */
    private trippedOf(pluginId: string): readonly TrippedContribution[] {
        return (this.registrar.trips?.tripped() ?? [])
            .filter(({ owner }) => owner?.ownerKind === "plugin" && owner.ownerId === pluginId)
            .map(({ contribution, phase }) => ({ contribution, phase }));
    }
}
