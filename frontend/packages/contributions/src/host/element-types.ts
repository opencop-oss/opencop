// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    LEGACY_TYPE_NAMES,
    type Element,
    type ElementDecoders,
    type ElementTypeSource,
} from "@opencop/elements";
import type { StyleSpec } from "@opencop/tools";
import type { ElementTypeRegistration } from "../element-type.ts";
import type { Containment, ContributionOwner } from "../containment/index.ts";
import {
    resolveReference,
    validateElementType,
    type ValidationEnvironment,
} from "../validation/index.ts";
import { createSurfaceRegistry, type SurfaceDescriptor } from "./surface.ts";

/** A registration as the host holds it: its stored type, its owner, and its code contained. */
export interface ElementTypeHostEntry extends ContributionOwner {
    readonly registration: ElementTypeRegistration;
}

/** What the host's editing reads of a type: its formatting-bar inputs and its after-save hook. */
export type ElementTypeConcerns = Pick<ElementTypeRegistration, "style" | "onCommit">;

/**
 * The registry of element types. It is also the {@link ElementTypeSource} ingest decodes with
 * and follows, so there is one store: a listener hears a type only once every lookup here
 * answers for it.
 */
export interface ElementTypeHostRegistry extends ElementTypeSource {
    /**
     * Register an element type, owned by `owner`; returns the disposer that removes it. Refuses
     * a malformed registration, a legacy type name another owner holds, and a type another
     * registration holds. The decoders are contained and handed the stored name as
     * `meta.type`; an element they build of any other type is dropped and reported against
     * the owner.
     */
    register(owner: ContributionOwner, registration: ElementTypeRegistration): () => void;
    /** The decoders of a stored type, or `undefined` when no owner registered it. */
    decodersFor(type: string): ElementDecoders | undefined;
    /** A type's editing concerns, or `undefined` when no owner registered it. */
    concernsFor(type: string): ElementTypeConcerns | undefined;
    /** Who registered `type`. */
    ownerOf(type: string): string | undefined;
    /**
     * Whether `element`'s type is registered: whether its type's owner's code (a details
     * contribution, a menu item, a tool) may receive it.
     */
    owns(element: Element): boolean;
    /** Every registration, a fresh array on each change. */
    readonly getEntries: () => readonly ElementTypeHostEntry[];
    readonly subscribe: (listener: () => void) => () => void;
}

/**
 * The stored name an owner's reference to an element type names, by the one reference rule: a
 * short name is the owner's own type, a name with `:` is already full, and a legacy name
 * (`LEGACY_TYPE_NAMES`) is reserved and never prefixed.
 */
export function storedElementType(ownerId: string, type: string): string {
    return resolveReference(ownerId, type, LEGACY_TYPE_NAMES);
}

/**
 * The registry of element types: each type's decoders and editing concerns, from one
 * registration, in one store. One instance per host.
 */
export function createElementTypeHostRegistry({
    containment,
    environment,
    onRegistered,
}: {
    readonly containment: Containment;
    /** What the rules ask the host: which owner holds a legacy type name. */
    readonly environment: ValidationEnvironment;
    /** Called as a type registers, before any listener hears it, with its stored name and owner. */
    readonly onRegistered?: (type: string, ownerId: string) => void;
}): ElementTypeHostRegistry {
    const surface = createSurfaceRegistry(elementTypeSurface({ containment, environment }), {
        containment,
    });
    let byType = new Map<string, ElementTypeHostEntry>();
    let types: readonly string[] = [];
    const listeners = new Set<() => void>();
    // Subscribed before anyone else, so every lookup answers for the new state, and a new
    // type's owner is reported, before any listener hears of it.
    surface.subscribe(() => {
        const previous = byType;
        byType = new Map(surface.getEntries().map((entry) => [entry.registration.type, entry]));
        types = [...byType.keys()];
        for (const [type, entry] of byType)
            if (previous.get(type) !== entry) onRegistered?.(type, entry.ownerId);
        for (const listener of listeners) listener();
    });
    const entryFor = (type: string) => byType.get(type);
    return {
        register: surface.register,
        decodersFor: (type) => entryFor(type)?.registration,
        types: () => types,
        concernsFor(type) {
            const registration = entryFor(type)?.registration;
            return registration && { style: registration.style, onCommit: registration.onCommit };
        },
        ownerOf: (type) => entryFor(type)?.ownerId,
        owns: (element) => entryFor(element.type) !== undefined,
        getEntries: surface.getEntries,
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
}

/**
 * The element-type kind: shared rules, a stored type (a legacy name as it is, any other
 * scoped), one registration per type, its decoders (handed the stored name, and held to it),
 * `onCommit` and every style input's `onChange` contained.
 */
export function elementTypeSurface({
    containment,
    environment,
}: {
    readonly containment: Containment;
    /** What the rules ask the host: which owner holds a legacy type name. */
    readonly environment: ValidationEnvironment;
}): SurfaceDescriptor<ElementTypeRegistration, ElementTypeRegistration, "registration"> {
    type FromMessage = ElementTypeRegistration["fromMessage"];
    type FromFeature = ElementTypeRegistration["fromFeature"];
    type OnCommit = NonNullable<ElementTypeRegistration["onCommit"]>;
    return {
        kind: "element-type",
        entryKey: "registration",
        collision: "refuse",
        validate: (registration, owner) =>
            validateElementType(registration, owner.ownerId, environment),
        scope: (owner, registration) => ({
            ...registration,
            type: storedElementType(owner.ownerId, registration.type),
        }),
        identity: (registration) => registration.type,
        contain(owner, registration) {
            const origin = (phase: string) => ({
                owner,
                contribution: `element-type/${registration.type}`,
                phase,
            });
            type OnChange = (element: Parameters<OnCommit>[0], value: unknown) => void;
            const containInput = <I extends StyleSpec["input"]>(input: I): I => ({
                ...input,
                onChange: containment.guard<Parameters<OnChange>, void>(
                    origin("onChange"),
                    (input.onChange as OnChange).bind(input),
                    () => undefined,
                ),
            });
            // A throwing decoder drops that one message or row and is reported; ingest goes on.
            // No breaker: on a data path its fallback would drop every later valid element too.
            const reporting = <A extends unknown[]>(
                phase: string,
                call: (...args: A) => Element | undefined,
            ) => {
                const at = origin(phase);
                return (...args: A): Element | undefined => {
                    try {
                        const element = call(...args);
                        containment.clearContributionFailure(at);
                        return element;
                    } catch (error) {
                        containment.reportContributionFailure(at, error);
                        return undefined;
                    }
                };
            };
            const { type } = registration;
            // The decoders are handed the stored name, and what they build must carry it: every
            // lookup (decoders, mapper, owner) keys by it. Anything else is the owner's defect.
            const ofType = (element: Element | undefined): Element | undefined => {
                if (element !== undefined && element.type !== type)
                    throw new Error(
                        `decoded an element of type "${element.type}", not "${type}"; build it with meta.type`,
                    );
                return element;
            };
            return {
                ...registration,
                fromMessage: reporting<Parameters<FromMessage>>("fromMessage", (message, meta) =>
                    ofType(registration.fromMessage(message, { ...meta, type })),
                ),
                fromFeature: reporting<Parameters<FromFeature>>("fromFeature", (feature, meta) =>
                    ofType(registration.fromFeature(feature, { ...meta, type })),
                ),
                // A formatting-bar input: a throw leaves the element as it was.
                ...(registration.style && {
                    style: registration.style.map((spec) => ({
                        ...spec,
                        input: containInput(spec.input),
                    })),
                }),
                // Bookkeeping after a save: a throw costs the bookkeeping, never the save.
                ...(registration.onCommit && {
                    onCommit: containment.guard(
                        origin("onCommit"),
                        (element: Parameters<OnCommit>[0]) => registration.onCommit!(element),
                        () => undefined,
                    ),
                }),
            };
        },
        origin: (registration) => `element-type/${registration.type}`,
    };
}
