// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { Element } from "@opencop/elements";
import type { ElementMapper } from "../element-mapper.ts";
import {
    containElementMapper,
    type Containment,
    type ContributionOwner,
} from "../containment/index.ts";
import { validateElementMapper, type ValidationEnvironment } from "../validation/index.ts";
import { storedElementType } from "./element-types.ts";
import { createSurfaceRegistry, type SurfaceDescriptor } from "./surface.ts";

/** A registration, with its owner and its mapper contained. */
export interface ElementMapperEntry extends ContributionOwner {
    readonly mapper: ElementMapper<Element, unknown>;
}

export interface ElementMapperRegistry {
    /**
     * Register how `mapper.type` is drawn, owned by `owner`. The type is a reference: short,
     * the owner's own type; with `:`, full; a legacy name as it is. Refuses a malformed mapper,
     * a type another mapper draws, and a type another owner registered.
     */
    register<E extends Element, S>(
        owner: ContributionOwner,
        mapper: ElementMapper<E, S>,
    ): () => void;
    /**
     * A type just registered to `ownerId`: turn off every mapper of that type another owner
     * registered before it, reporting each against its owner. Only the type's owner draws it.
     */
    retireForeignMappers(type: string, ownerId: string): void;
    /** Every registration, with its owner. A fresh array on each change. */
    readonly getEntries: () => readonly ElementMapperEntry[];
    readonly subscribe: (listener: () => void) => () => void;
}

/**
 * The element-mapper kind: shared rules, one mapper per element type (a reference by the one
 * rule), only from the type's owner, every member contained.
 */
export function elementMapperSurface({
    containment,
    environment,
    typeOwner = () => undefined,
}: {
    readonly containment: Containment;
    readonly environment: ValidationEnvironment;
    readonly typeOwner?: (type: string) => string | undefined;
}): SurfaceDescriptor<ElementMapper<Element, unknown>, ElementMapper<Element, unknown>, "mapper"> {
    return {
        kind: "element-mapper",
        entryKey: "mapper",
        collision: "refuse",
        validate: (mapper) => validateElementMapper(mapper, environment),
        scope: (owner, mapper) => {
            const type = storedElementType(owner.ownerId, mapper.type);
            return type === mapper.type ? mapper : { ...mapper, type };
        },
        identity: (mapper) => mapper.type,
        references(owner, mapper) {
            const typeHolder = typeOwner(mapper.type);
            return typeHolder !== undefined && typeHolder !== owner.ownerId
                ? [
                      `"${mapper.type}" is an element type of "${typeHolder}"; only its owner draws it.`,
                  ]
                : [];
        },
        contain: (owner, mapper) => containElementMapper(containment, owner, mapper),
        origin: (mapper) => `element-mapper/${mapper.type}`,
    };
}

/**
 * The registry of element mappers: how each element type is drawn in the scene. One
 * mapper per type, and only from the type's owner: a mapper for a type another owner
 * registered is refused, and one registered before its type is active until the type
 * registers to another owner, then turned off and reported. Each mapper is checked against
 * the shared rules and contained once, at registration — which also hands its selector
 * only the state a mapper may read. One instance per host.
 */
export function createElementMapperRegistry({
    containment,
    environment,
    typeOwner = () => undefined,
}: {
    readonly containment: Containment;
    /** What the rules ask the host: whether a mapper's text-setting label resolves. */
    readonly environment: ValidationEnvironment;
    /** Who registered an element type, if anyone: the element-type registry's `ownerOf`. */
    readonly typeOwner?: (type: string) => string | undefined;
}): ElementMapperRegistry {
    const surface = createSurfaceRegistry(
        elementMapperSurface({ containment, environment, typeOwner }),
        { containment },
    );
    return {
        register: (owner, mapper) =>
            // Sound to widen: the scene pipeline hands a mapper only elements of its type.
            surface.register(owner, mapper as unknown as ElementMapper<Element, unknown>),
        retireForeignMappers(type, ownerId) {
            for (const entry of surface.getEntries()) {
                if (entry.mapper.type !== type || entry.ownerId === ownerId) continue;
                surface.evict(
                    entry,
                    "type-owner",
                    new Error(
                        `"${type}" registered as an element type of "${ownerId}"; this mapper is turned off, since only the type's owner draws it.`,
                    ),
                );
            }
        },
        getEntries: surface.getEntries,
        subscribe: surface.subscribe,
    };
}
