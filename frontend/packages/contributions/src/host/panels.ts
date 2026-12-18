// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { PanelContribution, PanelControl, PanelSwitch } from "../panel.ts";
import { containPanel, type Containment, type ContributionOwner } from "../containment/index.ts";
import {
    resolveReference,
    scopedId,
    validatePanel,
    type ValidationEnvironment,
} from "../validation/index.ts";
import { createSurfaceRegistry, type SurfaceDescriptor } from "./surface.ts";

/** A registration, with its owner and its `Icon` and `Content` contained. */
export interface PanelEntry extends ContributionOwner {
    readonly panel: PanelContribution;
}

export interface PanelRegistry {
    /** Register a panel, owned by `owner`. Refuses a malformed panel or a taken id. */
    register(owner: ContributionOwner, panel: PanelContribution): () => void;
    /** The control `owner` opens its own panels with, on `panelSwitch`. */
    controlFor(owner: ContributionOwner, panelSwitch: PanelSwitch): PanelControl;
    /** Hear a panel before it leaves, to end what depends on it. Returns the unsubscribe. */
    onBeforeRemove(listener: (entry: PanelEntry) => void): () => void;
    /** Every registration, with its owner. A fresh array on each change. */
    readonly getEntries: () => readonly PanelEntry[];
    readonly subscribe: (listener: () => void) => () => void;
}

/** A panel as the host stores it: its id owner-scoped, and the tool it names resolved. */
function scopedPanel(owner: ContributionOwner, panel: PanelContribution): PanelContribution {
    return {
        ...panel,
        id: scopedId(owner.ownerId, panel.id),
        ...(panel.toolId !== undefined && {
            toolId: resolveReference(owner.ownerId, panel.toolId),
        }),
    };
}

/** The panel kind: shared rules, owner-scoped ids, contained. */
export function panelSurface({
    containment,
    environment,
}: {
    readonly containment: Containment;
    readonly environment: ValidationEnvironment;
}): SurfaceDescriptor<PanelContribution, PanelContribution, "panel"> {
    return {
        kind: "panel",
        entryKey: "panel",
        collision: "refuse",
        validate: (panel) => validatePanel(panel, environment),
        scope: scopedPanel,
        identity: (panel) => panel.id,
        contain: (owner, panel) => containPanel(containment, owner, panel),
        origin: (panel) => `panel/${panel.id}`,
    };
}

/**
 * The registry of contributed mapbar panels. Each panel is checked against the shared
 * rules and contained once, at registration; an id another owner holds is refused. One
 * instance per host.
 */
export function createPanelRegistry({
    containment,
    environment,
}: {
    readonly containment: Containment;
    /** What the rules ask the host: whether a panel's label key resolves. */
    readonly environment: ValidationEnvironment;
}): PanelRegistry {
    const surface = createSurfaceRegistry(panelSurface({ containment, environment }), {
        containment,
    });
    return {
        register: surface.register,
        onBeforeRemove: surface.onBeforeRemove,
        controlFor(owner, panelSwitch) {
            const owns = (id: string) => surface.holderOf(id)?.ownerId === owner.ownerId;
            return {
                open(reference) {
                    const id = resolveReference(owner.ownerId, reference, panelSwitch.hostPanelIds);
                    if (!owns(id))
                        throw new Error(
                            `[panel]: refused: "${owner.ownerId}" has no panel "${id}" to open.`,
                        );
                    panelSwitch.open(id);
                },
            };
        },
        getEntries: surface.getEntries,
        subscribe: surface.subscribe,
    };
}

/**
 * A `PanelSwitch` held in memory, for a host with no mapbar of its own (a test host);
 * `openPanelId` reads what was last opened.
 */
export function createPanelSwitch(
    hostPanelIds: Iterable<string> = [],
): PanelSwitch & { openPanelId(): string } {
    let openId = "";
    return {
        hostPanelIds: new Set(hostPanelIds),
        open: (id) => {
            openId = id;
        },
        openPanelId: () => openId,
    };
}
