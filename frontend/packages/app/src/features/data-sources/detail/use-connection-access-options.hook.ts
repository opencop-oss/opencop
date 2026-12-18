// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { AccessMode, ConnectionSetup, TransportType } from "@opencop/api";
import { useQuery } from "@tanstack/react-query";
import {
    connectionAccessOptions,
    type ConnectionAccessOptions,
} from "../connection-setup/connection-access.model";
import {
    accessReads,
    accessWrites,
    findProtocolSetup,
} from "../connection-setup/protocol-setup.model";
import { egressMapperIds } from "../connection-setup/tcp-setup.model";
import { profileQueries } from "../data-source-profiles.queries";
import { integrationQueries } from "../integrations.queries";

interface ConnectionAccessOptionsInput {
    setup: ConnectionSetup | null | undefined;
    transportType: TransportType;
    storedAccess: AccessMode;
    /** Loads nothing until the options are needed. */
    enabled?: boolean;
}

/**
 * The access modes and mappers an existing connection may change to. `options` stays undefined
 * until the connection's setup and its integration's rules are known, and for a connection that
 * has neither, so the form holds it on what it has.
 */
export function useConnectionAccessOptions({
    setup,
    transportType,
    storedAccess,
    enabled = true,
}: ConnectionAccessOptionsInput) {
    const integration = enabled ? setup?.integration : undefined;
    const { data: integrationSetup } = useQuery({
        ...integrationQueries.connectionSetup(
            integration?.id ?? "",
            integration?.schemaVersion ?? 0,
        ),
        enabled: !!integration,
    });
    const protocolSetup = integrationSetup
        ? findProtocolSetup(integrationSetup.protocols, transportType)
        : undefined;
    const options: ConnectionAccessOptions | undefined =
        protocolSetup && setup && integration
            ? connectionAccessOptions(protocolSetup, setup, integration.id, storedAccess)
            : undefined;

    const { data: mapperProfiles = [], isLoadingError: mappersFailed } = useQuery({
        ...profileQueries.mapperProfileList(),
        enabled: !!options?.modes.some(accessReads),
    });
    const { data: egressProfiles = [], isLoadingError: egressMappersFailed } = useQuery({
        ...profileQueries.egressMapperProfileList(),
        enabled: !!options?.modes.some(accessWrites),
    });

    const mappers = options?.mappers;
    const permittedMapperIds =
        mappers?.kind === "ANY"
            ? mapperProfiles.map((mapper) => mapper.id)
            : (mappers?.mapperIds ?? []);

    return {
        options,
        permittedMapperIds,
        permittedEgressIds: egressMapperIds(options?.egress ?? null, egressProfiles),
        mapperProfiles,
        egressProfiles,
        mappersFailed,
        egressMappersFailed,
    };
}
