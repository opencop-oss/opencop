// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type {
    AccessMode,
    ConnectionAccessChange,
    ConnectionSetup,
    EgressRule,
    ProtocolSetup,
} from "@opencop/api";
import { uniq } from "lodash";
import { ALL_ACCESS_MODES } from "~/features/data-sources/data-source-access.policy";
import {
    accessReads,
    accessWrites,
    ingressMapperChoice,
    supportedMapperOnlyAccessModes,
    type MapperChoice,
} from "./protocol-setup.model";
import { CUSTOM_FRAMING, mapperChoice, supportedTcpAccessModes } from "./tcp-setup.model";

/** What an existing connection may change to, under its integration's rules. */
export interface ConnectionAccessOptions {
    /** Selectable modes in the order R, W, RW; always includes the stored mode. */
    modes: AccessMode[];
    mappers: MapperChoice;
    egress: EgressRule | null;
}

const NO_MAPPERS: MapperChoice = { kind: "ONLY", mapperIds: [] };

/** The framing picker's value for a TCP connection's stored framing; undefined when it has none. */
function storedFramingValue(setup: ConnectionSetup): string | undefined {
    if (setup.kind !== "TCP" || !setup.framing) return undefined;
    return setup.framing.type === "CUSTOM" ? CUSTOM_FRAMING : setup.framing.framingId;
}

function canChooseIngress(mappers: MapperChoice): boolean {
    return mappers.kind === "ANY" || mappers.mapperIds.length > 0;
}

/**
 * Mirrors what Core accepts when reconfiguring a connection. The modes are the ones creation offers
 * for the integration. A TCP connection keeps its framing, so its ingress mappers are those paired
 * with the stored framing, and it can't read when it stores none or nothing pairs with it. The
 * stored mode stays selectable so a change can be undone before saving.
 */
export function connectionAccessOptions(
    protocolSetup: ProtocolSetup,
    setup: ConnectionSetup,
    integrationId: string,
    storedAccess: AccessMode,
): ConnectionAccessOptions {
    let supported: AccessMode[];
    let mappers: MapperChoice;
    let egress: EgressRule | null = null;
    if (protocolSetup.kind === "TCP") {
        const framing = storedFramingValue(setup);
        supported = supportedTcpAccessModes(protocolSetup, integrationId);
        mappers = framing ? mapperChoice(protocolSetup, framing) : NO_MAPPERS;
        egress = protocolSetup.egress;
    } else {
        supported = supportedMapperOnlyAccessModes(protocolSetup.accessModes);
        mappers = ingressMapperChoice(protocolSetup.ingress);
    }
    const allowed = canChooseIngress(mappers)
        ? supported
        : supported.filter((mode) => !accessReads(mode));
    return {
        modes: ALL_ACCESS_MODES.filter((mode) => mode === storedAccess || allowed.includes(mode)),
        mappers,
        egress,
    };
}

/**
 * The mappers a picker lists: what the rules permit, plus the stored mapper. A stored mapper the
 * list no longer holds (archived, say) still shows as the current value; Core rejects it only if
 * it is sent again.
 */
export function selectableMapperIds(permitted: readonly string[], stored: string): string[] {
    return uniq(stored ? [...permitted, stored] : permitted);
}

/** The user's choice while it is still listed, else the only option, else none. */
export function effectiveMapperId(chosen: string, selectable: readonly string[]): string {
    if (selectable.includes(chosen)) return chosen;
    return selectable.length === 1 ? selectable[0] : "";
}

/** The change to send. A mapper the mode doesn't use is left out, since Core rejects it. */
export function buildAccessChange(
    access: AccessMode,
    mapperId: string,
    egressMapperId: string,
): ConnectionAccessChange {
    return {
        access,
        ...(accessReads(access) ? { mapperId } : {}),
        ...(accessWrites(access) ? { egressMapperId } : {}),
    };
}
