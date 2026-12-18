// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The app-level environment the interaction runtime requires, gathered in one
 * place: the host's tool, element-type and pick-response registries, the
 * toolbar's persisted style values, the containment a throwing tool is reported
 * to, and the live/historical mode. The runtime declares the shape
 * (`InteractionEnvironment`) and imports none of these features; the map's
 * composition point builds it from the host it is handed.
 */
import type { Host } from "@opencop/contributions/host";
import type { ContributionOrigin } from "@opencop/contributions/containment";
import { getCurrentStyleValue } from "~/features/toolbar/tool.hooks";
import { useHistoricalStore } from "~/features/historical/data-plane/historical.store";
import type { InteractionEnvironment } from "./interaction-runtime/contract";

export function createInteractionEnvironment(host: Host): InteractionEnvironment {
    const { tools, toolbarItems, elementTypes, pipelines, pickResponses, containment } =
        host.registries;
    /** A tool's `grammar` as the guard attributes it — to the owner that registered the tool. */
    const grammarOrigin = (toolId: string): ContributionOrigin => ({
        owner: tools.ownerOf(toolId),
        contribution: toolId,
        phase: "grammar",
    });
    return {
        tool: tools.get,
        pickResponses,
        toolForShortcut: (key) => toolbarItems.toolForShortcut(key),
        elementType: (type) => elementTypes.concernsFor(type),
        ownsElement: (element) => elementTypes.owns(element),
        // The tool that produces the element's type edits it: the type owner's, else the first
        // by owner precedence; none, the host's generic edit.
        editToolFor: (element) => tools.toolForElementType(element.type),
        subscribeTools: (listener) => tools.subscribe(listener),
        beforeRemoved: (listener) => {
            const offTools = tools.onBeforeRemove(({ tool }) =>
                listener({ kind: "tool", id: tool.id }),
            );
            const offPipelines = pipelines.onBeforeRemove(({ pipeline }) =>
                listener({ kind: "pipeline", id: pipeline.id }),
            );
            return () => {
                offTools();
                offPipelines();
            };
        },
        styleValue: getCurrentStyleValue,
        reportToolDefect: (toolId, error) =>
            containment.reportContributionFailure(grammarOrigin(toolId), error),
        clearToolDefect: (toolId) => containment.clearContributionFailure(grammarOrigin(toolId)),
        isHistorical: () => useHistoricalStore.getState().mode === "historical",
    };
}
