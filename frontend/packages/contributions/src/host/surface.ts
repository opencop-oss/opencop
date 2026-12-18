// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { Containment, ContributionOwner } from "../containment/index.ts";
import type { Problem } from "../validation/index.ts";
import { refuseProblems } from "./refusal.ts";
import { Registry } from "./registry.ts";

/**
 * A registration as a surface registry holds it: its owner, and the stored item under the
 * kind's own key (`panel`, `field`, `mapper`, …), so a consumer reads one shape per kind.
 */
export type SurfaceEntry<Key extends string, Stored> = ContributionOwner & {
    readonly [K in Key]: Stored;
};

/**
 * Every decision one contribution kind makes about the four guarantees every surface owes
 * (validate, report, isolate, remove), as data a {@link createSurfaceRegistry} applies. A
 * kind is one descriptor: the registry is the same code for all of them, so a step cannot be
 * forgotten for one kind.
 *
 * `In` is what an owner passes; `Stored` is what the host keeps, its ids scoped by owner and
 * its code contained.
 */
export interface SurfaceDescriptor<In, Stored, Key extends string> {
    /** The kind, as a refusal names it: `panel`, `filter-field`. */
    readonly kind: string;
    /** The key an entry holds its stored item under. */
    readonly entryKey: Key;
    /**
     * What a second registration of a held identity does. Refused, for every kind: one owner
     * per identity, never load order. Stated per kind so the conformance suite and the docs
     * read it from one place.
     */
    readonly collision: "refuse";
    /**
     * The shape and key rules, the same for every owner (a rule may read the owner's id: a
     * legacy name only its owner may take). A problem of severity error refuses.
     */
    validate(item: In, owner: ContributionOwner): readonly Problem[];
    /** The item as the host stores it: ids scoped by its owner, references resolved. */
    scope(owner: ContributionOwner, item: In): Stored;
    /** The identity one owner at most may hold: a stored id, a type, an owner and a type. */
    identity(item: Stored, owner: ContributionOwner): string;
    /**
     * The refusal of a held identity, when the default ("`id` is already held by `owner`")
     * would misname what collided.
     */
    held?(item: Stored, holder: ContributionOwner): string;
    /** What the item names that is missing or not its owner's to name, one reason each. */
    references?(owner: ContributionOwner, item: Stored): readonly string[];
    /** The item with every member the host calls contained, once. */
    contain(owner: ContributionOwner, item: Stored): Stored;
    /**
     * The contribution name every origin of the item reports under: re-armed when the item
     * registers and when it leaves, so a fixed contribution is called again.
     */
    origin(item: Stored): string;
}

export interface SurfaceRegistry<In, Stored, Key extends string> {
    /** Register `item`, owned by `owner`; returns the disposer that removes exactly this entry. */
    register(owner: ContributionOwner, item: In): () => void;
    /** The entry holding `identity`, if any. */
    holderOf(identity: string): SurfaceEntry<Key, Stored> | undefined;
    /** Every registration, in registration order. A fresh array on each change. */
    readonly getEntries: () => readonly SurfaceEntry<Key, Stored>[];
    readonly subscribe: (listener: () => void) => () => void;
    /**
     * Hear an entry before it leaves, to end what depends on it — a session using it, an open
     * surface. Each listener is contained: a throw is reported against the entry's owner and
     * the removal goes on. Returns the unsubscribe.
     */
    onBeforeRemove(listener: (entry: SurfaceEntry<Key, Stored>) => void): () => void;
    /**
     * Remove an entry its owner did not withdraw (the host turned it off), reporting `reason`
     * against its owner. The owner's own disposer then does nothing.
     */
    evict(entry: SurfaceEntry<Key, Stored>, phase: string, reason: Error): void;
}

/**
 * The registry a contribution kind's descriptor builds: it applies `descriptor`'s decisions
 * in one order. Register: validate, scope, held identity, references, contain, add, re-arm.
 * Remove: dependents (contained), remove, re-arm.
 */
export function createSurfaceRegistry<In, Stored, Key extends string>(
    descriptor: SurfaceDescriptor<In, Stored, Key>,
    { containment }: { readonly containment: Containment },
): SurfaceRegistry<In, Stored, Key> {
    type Entry = SurfaceEntry<Key, Stored>;
    const { kind, entryKey } = descriptor;
    const registry = new Registry<Entry>();
    const beforeRemove = new Set<(entry: Entry) => void>();
    const stored = (entry: Entry): Stored => entry[entryKey] as Stored;
    const refuse = (reason: string): never => {
        throw new Error(`[${kind}]: refused: ${reason}`);
    };

    const holderOf = (identity: string) =>
        registry.getAll().find((entry) => descriptor.identity(stored(entry), entry) === identity);

    function remove(entry: Entry): void {
        if (!registry.getAll().includes(entry)) return;
        const item = stored(entry);
        for (const listener of [...beforeRemove]) {
            try {
                listener(entry);
            } catch (error) {
                containment.reportContributionFailure(
                    { owner: entry, contribution: descriptor.origin(item), phase: "before-remove" },
                    error,
                );
            }
        }
        registry.remove((candidate) => candidate === entry);
        containment.rearmContributions(descriptor.origin(item));
    }

    return {
        register(owner, contributed) {
            refuseProblems(kind, descriptor.validate(contributed, owner));
            const item = descriptor.scope(owner, contributed);
            const identity = descriptor.identity(item, owner);
            const holder = holderOf(identity);
            if (holder)
                refuse(
                    descriptor.held?.(item, holder) ??
                        `"${identity}" is already held by "${holder.ownerId}".`,
                );
            const dangling = descriptor.references?.(owner, item) ?? [];
            if (dangling.length > 0) refuse(dangling.join("; "));

            const entry = {
                ownerId: owner.ownerId,
                ownerKind: owner.ownerKind,
                [entryKey]: descriptor.contain(owner, item),
            } as Entry;
            registry.add(entry);
            containment.rearmContributions(descriptor.origin(item));
            return () => remove(entry);
        },
        holderOf,
        getEntries: registry.getAll,
        subscribe: registry.subscribe,
        onBeforeRemove(listener) {
            beforeRemove.add(listener);
            return () => void beforeRemove.delete(listener);
        },
        evict(entry, phase, reason) {
            if (!registry.getAll().includes(entry)) return;
            remove(entry);
            containment.reportContributionFailure(
                { owner: entry, contribution: descriptor.origin(stored(entry)), phase },
                reason,
            );
        },
    };
}
