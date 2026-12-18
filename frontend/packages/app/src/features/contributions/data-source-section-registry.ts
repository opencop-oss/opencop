// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useMemo, useSyncExternalStore } from "react";
import type { DataSourceSectionContribution } from "@opencop/contributions";
import { useAppHost } from "./HostContext";

/**
 * The contributed sections for one integration's data sources on the host, contained and by
 * order, re-rendering when one is added or removed. Empty without an integration.
 */
export function useDataSourceSections(
    integrationId: string | undefined,
): readonly DataSourceSectionContribution[] {
    const { dataSourceSections } = useAppHost().registries;
    const entries = useSyncExternalStore(
        dataSourceSections.subscribe,
        dataSourceSections.getEntries,
    );
    return useMemo(
        () => (integrationId ? dataSourceSections.forIntegration(integrationId, entries) : []),
        [dataSourceSections, integrationId, entries],
    );
}
