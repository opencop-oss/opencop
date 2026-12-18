// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useMemo } from "react";
import type { ParseKeys } from "i18next";
import { MAPBAR_PANEL_LAYOUT } from "@opencop/contributions";
import { resolveLayout } from "@opencop/contributions/host";
import { useAppHost } from "~/features/contributions/HostContext";
import { useContributedPanels } from "~/features/contributions/panel-registry";
import { panels, type PanelDefinition } from "./mapbar.config";

const hostPanels = new Map(panels.map((panel) => [panel.id, panel]));

/**
 * The mapbar's own panels and every registered one, laid out by `MAPBAR_PANEL_LAYOUT`: the
 * host's in their order, each contributed one beside the landmark it names.
 */
export function useVisiblePanels(): PanelDefinition[] {
    const contributed = useContributedPanels();
    const { ownerPrecedence } = useAppHost().registries;

    return useMemo(
        () =>
            resolveLayout(
                MAPBAR_PANEL_LAYOUT,
                contributed.map(({ ownerId, panel }) => ({
                    id: panel.id,
                    ownerId,
                    placement: panel.placement,
                    value: {
                        id: panel.id,
                        // Checked to resolve when the panel registered.
                        translationKey: panel.labelKey as ParseKeys,
                        icon: panel.Icon,
                        content: panel.Content,
                        toolId: panel.toolId,
                    } satisfies PanelDefinition,
                })),
                ownerPrecedence,
            ).flatMap((entry) => {
                if ("item" in entry) return [entry.item];
                const own = "host" in entry ? hostPanels.get(entry.host) : undefined;
                return own ? [own] : [];
            }),
        [contributed, ownerPrecedence],
    );
}
