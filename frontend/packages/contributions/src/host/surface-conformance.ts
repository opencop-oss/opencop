// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    CONSECUTIVE_FAILURE_LIMIT,
    createContainment,
    describeOrigin,
    type Containment,
    type ContributionOrigin,
    type ContributionOwner,
} from "../containment/index.ts";
import { ContributionRefusal } from "./refusal.ts";
import { createSurfaceRegistry, type SurfaceDescriptor, type SurfaceEntry } from "./surface.ts";

/* The conformance suite's descriptors are of every kind, so their item types are erased here. */
type AnyDescriptor = SurfaceDescriptor<never, unknown, string>;
type AnyEntry = SurfaceEntry<string, unknown>;

/** How the suite throws from one contained member, and calls it on the stored item. */
export interface ConformanceMember {
    /** A valid item whose member throws on every call or render. */
    readonly throwing: () => object;
    /** Calls (or renders) the member on the stored, contained item. Must not throw. */
    readonly call: (stored: never) => unknown;
    /** A component: a throw is reported each render, and never trips its origin. */
    readonly render?: true;
    /** A data path (a decoder): a throw is reported each call, and never trips its origin. */
    readonly neverTrips?: true;
}

/** One contribution kind's fixtures: what the suite registers to prove the four guarantees. */
export interface ConformanceRow {
    /** The kind's descriptor, on the suite's containment. */
    readonly descriptor: (containment: Containment) => AnyDescriptor;
    /** The owner every registration is made under. */
    readonly owner: ContributionOwner;
    /** A valid item. */
    readonly valid: () => object;
    /** An item breaking one rule, and the rule's id. */
    readonly malformed: { readonly item: object; readonly rule: string };
    /** An item taking an identity the kind's rules reserve, where it has any, and the rule's id. */
    readonly reserved?: { readonly item: () => object; readonly rule: string };
    /**
     * An item naming what is missing or not its owner's, where the kind checks references,
     * and what the refusal must name.
     */
    readonly dangling?: { readonly item: () => object; readonly names: string };
    /** Every member the kind contains, by name. */
    readonly members: Readonly<Record<string, ConformanceMember>>;
}

/** One check of the suite: its name, and a run that throws when the guarantee does not hold. */
export interface ConformanceCheck {
    readonly name: string;
    run(): void;
}

function fail(message: string): never {
    throw new Error(message);
}

/**
 * The refusal `register` throws: a rule's {@link ContributionRefusal}, or the registry's own
 * `[<kind>]: refused: …`. Any other throw is a crash, not a refusal, and fails the check.
 */
function refusalOf(kind: string, register: () => unknown): Error {
    try {
        register();
    } catch (error) {
        if (error instanceof ContributionRefusal) return error;
        if (error instanceof Error && error.message.startsWith(`[${kind}]: refused:`)) return error;
        return fail(`expected a refusal, and it threw: ${String(error)}`);
    }
    return fail("expected the registration to be refused, and it registered");
}

/** A holder no fixture is registered under, so a refusal that names it names the holder. */
const STAND_IN_HOLDER: ContributionOwner = { ownerKind: "plugin", ownerId: "conformance.holder" };

/** A fresh registry for the row, on a containment that records every reported failure. */
function rig(row: ConformanceRow) {
    const failures: ContributionOrigin[] = [];
    const containment = createContainment({
        log: { error: () => undefined, warn: () => undefined },
        onFailure: (origin) => failures.push(origin),
    });
    const descriptor = row.descriptor(containment);
    const registry = createSurfaceRegistry(descriptor, { containment });
    const register = (item: object) => registry.register(row.owner, item as never);
    const stored = (entry: AnyEntry) => entry[descriptor.entryKey];
    const only = (): AnyEntry => {
        const entries = registry.getEntries();
        if (entries.length !== 1) fail(`expected one entry, found ${entries.length}`);
        return entries[0];
    };
    return { failures, containment, descriptor, registry, register, stored, only };
}

/**
 * The checks every descriptor must pass, proving the four guarantees for its kind: a
 * malformed item refused with its rule; a held identity refused naming its holder; an
 * identity the kind's rules reserve refused with its rule; a dangling reference refused by
 * the kind's references, naming what it names; a throw from each contained member
 * reported with its origin and not escaping; a tripped origin re-armed by removal and by
 * registration; removal running dependents first, contained, and once.
 */
export function surfaceConformance(row: ConformanceRow): readonly ConformanceCheck[] {
    const checks: ConformanceCheck[] = [
        {
            name: "declares refuse as its collision policy",
            run() {
                const { descriptor } = rig(row);
                if (descriptor.collision !== "refuse")
                    fail(`collision is ${String(descriptor.collision)}`);
            },
        },
        {
            name: "registers a valid item under its owner, and its disposer removes it",
            run() {
                const { register, registry, only } = rig(row);
                const dispose = register(row.valid());
                const entry = only();
                if (entry.ownerId !== row.owner.ownerId || entry.ownerKind !== row.owner.ownerKind)
                    fail(`the entry's owner is ${entry.ownerKind}:${entry.ownerId}`);
                dispose();
                if (registry.getEntries().length !== 0) fail("the entry was not removed");
            },
        },
        {
            name: `refuses a malformed item with its rule (${row.malformed.rule})`,
            run() {
                const { register, registry, descriptor } = rig(row);
                const error = refusalOf(descriptor.kind, () => register(row.malformed.item));
                if (!(error instanceof ContributionRefusal))
                    fail(`refused with a plain error: ${error.message}`);
                if (!error.problems.some(({ rule }) => rule === row.malformed.rule))
                    fail(`refused for ${error.problems.map(({ rule }) => rule).join(", ")}`);
                if (registry.getEntries().length !== 0) fail("a refused item was registered");
            },
        },
        {
            name: "refuses a held identity, naming its holder",
            run() {
                const { register, registry, descriptor } = rig(row);
                register(row.valid());
                const error = refusalOf(descriptor.kind, () => register(row.valid()));
                if (!error.message.includes(row.owner.ownerId))
                    fail(`the refusal does not name the holder: ${error.message}`);
                if (registry.getEntries().length !== 1) fail("the second registration landed");
                // The identity carries its owner's id, so the message above may name it only by
                // echoing the identity: the kind's own text must name any holder it is given.
                const item = descriptor.scope(row.owner, row.valid() as never);
                const text = descriptor.held?.(item, STAND_IN_HOLDER);
                if (text !== undefined && !text.includes(STAND_IN_HOLDER.ownerId))
                    fail(`the kind's held text does not name the holder: ${text}`);
            },
        },
        {
            name: "runs dependents before removal, contained, and removes once",
            run() {
                const { register, registry, failures, descriptor, stored } = rig(row);
                const dispose = register(row.valid());
                const seen: string[] = [];
                registry.onBeforeRemove((entry) => {
                    seen.push(registry.getEntries().includes(entry) ? "present" : "gone");
                    throw new Error("dependent threw");
                });
                registry.onBeforeRemove(() => void seen.push("second"));
                let notified = 0;
                registry.subscribe(() => void (notified += 1));
                const item = stored(registry.getEntries()[0]);
                dispose();
                dispose();
                if (seen.join() !== "present,second")
                    fail(`dependents saw ${seen.join() || "nothing"}`);
                if (registry.getEntries().length !== 0) fail("a throwing dependent kept the entry");
                if (notified !== 1) fail(`subscribers heard ${notified} changes`);
                const reported = failures.map(describeOrigin);
                const expected = describeOrigin({
                    owner: row.owner,
                    contribution: descriptor.origin(item),
                    phase: "before-remove",
                });
                if (!reported.includes(expected))
                    fail(
                        `the dependent's throw was not reported as ${expected}: ${reported.join()}`,
                    );
            },
        },
    ];

    if (row.reserved) {
        const reserved = row.reserved;
        checks.push({
            name: `refuses an identity the kind's rules reserve (${reserved.rule})`,
            run() {
                const { register, registry, descriptor } = rig(row);
                const error = refusalOf(descriptor.kind, () => register(reserved.item()));
                if (!(error instanceof ContributionRefusal))
                    fail(`refused by the registry, not by a rule: ${error.message}`);
                if (!error.problems.some(({ rule }) => rule === reserved.rule))
                    fail(`refused for ${error.problems.map(({ rule }) => rule).join(", ")}`);
                if (registry.getEntries().length !== 0) fail("a reserved identity registered");
            },
        });
    }
    if (row.dangling) {
        const dangling = row.dangling;
        checks.push({
            name: "refuses a dangling reference",
            run() {
                const { register, registry, descriptor } = rig(row);
                const error = refusalOf(descriptor.kind, () => register(dangling.item()));
                // A rule's refusal means the item never reached the kind's references.
                if (error instanceof ContributionRefusal)
                    fail(`refused by a rule, not by references: ${error.message}`);
                if (!error.message.includes(dangling.names))
                    fail(`the refusal does not name "${dangling.names}": ${error.message}`);
                if (registry.getEntries().length !== 0) fail("a dangling reference registered");
            },
        });
    }

    for (const [member, { throwing, call }] of Object.entries(row.members)) {
        checks.push({
            name: `contains a throw from ${member}, reported against its origin`,
            run() {
                const { register, only, failures, descriptor, stored } = rig(row);
                register(throwing());
                const item = stored(only());
                try {
                    call(item as never);
                } catch (error) {
                    fail(`${member}'s throw escaped: ${String(error)}`);
                }
                const expected = describeOrigin({
                    owner: row.owner,
                    contribution: descriptor.origin(item),
                    phase: member,
                });
                const reported = failures.map(describeOrigin);
                if (!reported.includes(expected))
                    fail(`expected a failure at ${expected}, saw ${reported.join() || "none"}`);
            },
        });
    }

    const rearmable = Object.entries(row.members).find(
        ([, { render, neverTrips }]) => !render && !neverTrips,
    );
    if (rearmable) {
        const [member, { throwing, call }] = rearmable;
        checks.push({
            name: `re-arms a tripped origin on removal and on registration (${member})`,
            run() {
                const { register, only, failures, stored } = rig(row);
                const calls = () => failures.length;
                const dispose = register(throwing());
                const item = stored(only()) as never;
                for (let i = 0; i < CONSECUTIVE_FAILURE_LIMIT + 2; i++) call(item);
                const tripped = calls();
                call(item);
                if (calls() !== tripped) fail("the origin did not trip");
                dispose();
                call(item);
                if (calls() === tripped) fail("removal did not re-arm the origin");
                for (let i = 0; i < CONSECUTIVE_FAILURE_LIMIT + 2; i++) call(item);
                const trippedAgain = calls();
                register(throwing());
                call(item);
                if (calls() === trippedAgain) fail("registration did not re-arm the origin");
            },
        });
    }
    return checks;
}
