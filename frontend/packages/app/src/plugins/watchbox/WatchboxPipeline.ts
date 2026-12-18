// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { PipelineSink } from "@opencop/contributions";
import { RenderPipeline, type Primitive, type RenderPipelineProps } from "@opencop/scene";
import type { WatchboxPanelStore } from "./watchbox-panel.store";
import { isWatchboxVisible, watchboxPrimitives } from "./watchbox.mapper";
import type { WatchboxObject, WatchboxStore } from "./watchbox.store";

export type WatchboxPipelineProps = RenderPipelineProps<WatchboxStore> & {
    readonly sink: PipelineSink;
    /** The install's panel state: what is selected, hovered and hidden. */
    readonly panel: WatchboxPanelStore;
};

/**
 * Draws what the watchbox store holds, in live mode only: an alert cannot be replayed,
 * so History shows no saved watchbox. The one being drawn is cleared by the host, which
 * ends the session when the map changes mode. A watchbox is labelled while it is
 * selected in the Watchbox panel or under the map's pointer, and disabled ones
 * disappear while the hide-disabled setting is on.
 */
export class WatchboxPipeline extends RenderPipeline<WatchboxStore> {
    private readonly sink: PipelineSink;
    private readonly panel: WatchboxPanelStore;
    private readonly detach: (() => void)[] = [];

    constructor({ sink, panel, ...props }: WatchboxPipelineProps) {
        super(props);
        this.sink = sink;
        this.panel = panel;
    }

    public override initialize(): void {
        super.initialize();
        const redrawAll = () => {
            for (const object of this.store.getAll()) this.update(object);
        };
        // Pushed one at a time, so a throw part-way leaves dispose all it must undo.
        this.detach.push(this.sink.subscribe({ select: (state) => state.historical }, redrawAll));
        this.detach.push(
            this.panel.subscribe((state, previous) => {
                if (state.selected === previous.selected && state.hovered === previous.hovered)
                    return;
                const keys = new Set([
                    state.selected,
                    state.hovered,
                    previous.selected,
                    previous.hovered,
                ]);
                for (const key of keys) {
                    const object = key ? this.store.get(key) : undefined;
                    if (object) this.update(object);
                }
            }),
        );
        this.detach.push(
            this.panel.subscribe((state, previous) => {
                if (state.hideDisabled !== previous.hideDisabled) redrawAll();
            }),
        );
    }

    public override dispose(): void {
        super.dispose();
        for (const detach of this.detach.splice(0).reverse()) detach();
    }

    protected map(object: WatchboxObject): Primitive[] | undefined {
        const { selected, hovered, hideDisabled } = this.panel.getState();
        if (this.sink.get().historical || !isWatchboxVisible(object, hideDisabled)) return;
        const labelled = object.key === selected || object.key === hovered;
        return watchboxPrimitives(object, labelled);
    }
}
