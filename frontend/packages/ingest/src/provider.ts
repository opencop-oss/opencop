// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * `@opencop/ingest/provider`: the provider that creates the element store, the source controller
 * and the local source. Only the app's composition root mounts it; feature code reads ingest
 * through the hooks at the package root. Also exports `useIngestContext`, for host
 * composition code that must not go through the package root.
 */
export {
    IngestProvider,
    useIngestContext,
    type IngestProviderProps,
} from "./react/IngestContext.tsx";
