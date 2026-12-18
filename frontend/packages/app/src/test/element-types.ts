// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { OWNER_COMPOSITION } from "@opencop/contributions/host";
import { LEGACY_TYPE_NAMES } from "@opencop/elements";
import { nativeOwner } from "~/features/contributions/contribution-guard";
import { testHost } from "./host";

/** The owner the default gives a legacy type no native subject owns (a plugin claims those). */
const PLUGIN_STAND_IN = "acme.legacy-types";

const legacyTypeOwners: Readonly<Record<string, string>> = OWNER_COMPOSITION.legacyTypeOwners;

/** Every legacy type, for its native owner, else for a plugin stand-in. */
const EVERY_LEGACY_TYPE: Readonly<Record<string, string>> = Object.fromEntries(
    [...LEGACY_TYPE_NAMES].map((type) => [
        type,
        Object.hasOwn(legacyTypeOwners, type) ? legacyTypeOwners[type] : PLUGIN_STAND_IN,
    ]),
);

/**
 * Register each element type on the test's host, keyed by type, for the owner it names, with decoders that decode
 * nothing; returns the removal. A legacy name no native subject owns is first claimed for that
 * owner, as a plugin's manifest claims it. Without an argument, every legacy type: a native
 * subject's for that subject, the rest for one plugin stand-in. Host code gives an element to
 * its type's owner (its details, its menu items, its tool) only while that owner holds the type.
 */
export function ownElementTypes(
    owners: Readonly<Record<string, string>> = EVERY_LEGACY_TYPE,
): () => void {
    const host = testHost();
    const registrar = host.pluginRegistrar({ reservedOwnerIds: [] });
    const removals = Object.entries(owners).flatMap(([type, ownerId]) => [
        ...(LEGACY_TYPE_NAMES.has(type) && !Object.hasOwn(legacyTypeOwners, type)
            ? [registrar.claimLegacyType(type, ownerId)]
            : []),
        host.registries.elementTypes.register(nativeOwner(ownerId), {
            type,
            fromMessage: () => undefined,
            fromFeature: () => undefined,
        }),
    ]);
    return () => removals.reverse().forEach((remove) => remove());
}
