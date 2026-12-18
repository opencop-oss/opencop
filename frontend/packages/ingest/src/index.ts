// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

export { ElementStore } from "./ElementStore";
export { decodeHistoricalElement } from "./historical";
export { MessageProcessor } from "./MessageProcessor";
export { Source, type SourceState } from "./sources/Source";
export { WebSocketSource, destinationPrefix } from "./sources/WebSocketSource";
export { LocalSource } from "./sources/LocalSource";
export {
    useElementCount,
    useAllElements,
    useElementsBySource,
    useElement,
    useDraftElement,
    useElementsByType,
    useSourceCount,
    createActions,
    useElementActions,
    type ElementActions,
    type UseAllElementsOptions,
} from "./react/use-elements.hook.ts";
export {
    useSources,
    useSourceActions,
    useSourceState,
    useSourcesWithState,
    type SourceActions,
    useLocalSource,
    useMessageProcessor,
    useContributeSources,
} from "./react/use-sources.hook.ts";
export { type SourceInfo } from "./source-controller.store.ts";
export {
    useObjectGroups,
    useObjectGroupsOf,
    useObjectGroupActions,
} from "./react/use-object-groups.hook.ts";
export type { ObjectGroup } from "./object-group.util.ts";
export type { ObjectGroupsStatus } from "./ObjectGroupStore.ts";
export { useGeometrySubscription } from "./react/use-geometry-subscription.hook.ts";
/** EXPORTED ONLY FOR MAPMANAGER COUPLING */
export { useIngestContext as _useIngestContext } from "./react/IngestContext.tsx";
