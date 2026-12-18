// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { createContext, use, useEffect, useMemo, type PropsWithChildren } from "react";
import { useAppHost } from "~/features/contributions/HostContext";
import { useQueryClient } from "@tanstack/react-query";
import { useScene } from "@opencop/scene";
import { _useIngestContext } from "@opencop/ingest";
import { useHiddenObjectGroups } from "~/features/filters/HiddenObjectGroupsContext";
import { RenderSink } from "./RenderSink";
import { ElementPipeline } from "./elements/ElementPipeline";
import { getElementMappers } from "~/features/contributions/element-mapper-registry";
import { usePipelineEntries, type PipelineEntry } from "~/features/contributions/pipeline-registry";
import { useHistoricalDataManager } from "~/features/historical/data-plane/HistoricalDataContext";
import { mountContributedPipeline, pipelineSink } from "./contributed-pipeline";
import { SessionPipeline } from "./session/SessionPipeline";
import { createSessionStore } from "./session/SessionStore";
import { useInteractionRuntime } from "~/features/map/interaction-runtime/RuntimeContext";

export type SceneBindingContextValue = {
    /** The render state every pipeline reads. */
    sink: RenderSink;
    /** The pipeline drawing the element store. */
    elements: ElementPipeline;
};

const SceneBindingContext = createContext<SceneBindingContextValue | null>(null);

/** Binds the app's stores to the scene. Must be rendered inside a `SceneProvider`. */
export function SceneBindingProvider({ children }: PropsWithChildren) {
    const client = useQueryClient();
    const { store } = _useIngestContext();
    const hidden = useHiddenObjectGroups();
    const { scene } = useScene();
    const historical = useHistoricalDataManager();
    const interaction = useInteractionRuntime();
    const sink = useMemo(
        () => new RenderSink(client, interaction, hidden ?? undefined),
        [client, interaction, hidden],
    );
    useEffect(() => sink.setHistorical(historical), [sink, historical]);
    const elements = useMemo(
        () => new ElementPipeline({ store, scene, sink }),
        [store, scene, sink],
    );

    const value = useMemo(() => ({ sink, elements }), [sink, elements]);

    return <SceneBindingContext value={value}>{children}</SceneBindingContext>;
}

export function useSceneBinding(): SceneBindingContextValue {
    const ctx = use(SceneBindingContext);
    if (!ctx) throw new Error("useSceneBinding must be used within a SceneBindingProvider");
    return ctx;
}

/** Draws the running interaction session's construction path through the scene while mounted. */
export function useInitializeSessionPipeline(): void {
    const { scene } = useScene();
    const host = useAppHost();
    const interaction = useInteractionRuntime();

    useEffect(() => {
        const store = createSessionStore(interaction, host.registries.tools.get);
        const disconnect = store.connect();
        const pipeline = new SessionPipeline({ scene, store });
        pipeline.initialize();
        return () => {
            pipeline.dispose();
            disconnect();
        };
    }, [host, interaction, scene]);
}

/** Draws the element store through the scene while mounted, with every registered mapper. */
export function useInitializeElementPipeline(): void {
    const { elements } = useSceneBinding();
    const host = useAppHost();

    useEffect(() => {
        const removals = new Map<object, () => void>();
        const syncContributed = () => {
            const current = new Set(getElementMappers(host));
            for (const [mapper, remove] of removals) {
                if (current.has(mapper as never)) continue;
                remove();
                removals.delete(mapper);
            }
            for (const mapper of current) {
                if (!removals.has(mapper)) removals.set(mapper, elements.registerMapper(mapper));
            }
        };
        syncContributed();
        const unsubscribe = host.registries.elementMappers.subscribe(syncContributed);

        elements.initialize();
        return () => {
            unsubscribe();
            for (const remove of removals.values()) remove();
            elements.dispose();
        };
    }, [elements, host]);
}

/** Creates one registered pipeline on the scene while rendered; disposes it, and erases what it drew, after. */
function ContributedPipelineMount({ entry }: { entry: PipelineEntry }) {
    const { scene } = useScene();
    const host = useAppHost();
    const { sink } = useSceneBinding();
    const interaction = useInteractionRuntime();
    useEffect(
        () =>
            mountContributedPipeline(
                interaction,
                scene,
                pipelineSink(sink),
                entry.pipeline,
                host.registries.tools.get,
                (error) =>
                    host.registries.containment.reportContributionFailure(
                        {
                            owner: entry,
                            contribution: `pipeline/${entry.pipeline.id}`,
                            phase: "scene",
                        },
                        error,
                    ),
            ),
        [host, interaction, scene, sink, entry],
    );
    return null;
}

/**
 * Runs every registered pipeline while rendered: one registered later is created then,
 * and one removed is disposed and what it drew erased. Live or historical is each
 * pipeline's own concern.
 */
export function ContributedPipelines() {
    return usePipelineEntries().map((entry) => (
        <ContributedPipelineMount key={`${entry.ownerId}/${entry.pipeline.id}`} entry={entry} />
    ));
}
