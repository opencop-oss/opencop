// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { createContext, use, type ReactElement, type ReactNode } from "react";
import type { InteractionRuntime } from "./contract";

const RuntimeContext = createContext<InteractionRuntime | null>(null);

/**
 * Hands `runtime` to the tree below: the interaction runtime the composition root built. A thin
 * wrapper over the plain object — it holds no state and no logic — so React code reads the same
 * runtime non-React code is handed as an argument.
 */
export function InteractionRuntimeProvider({
    runtime,
    children,
}: {
    readonly runtime: InteractionRuntime;
    readonly children?: ReactNode;
}): ReactElement {
    return <RuntimeContext value={runtime}>{children}</RuntimeContext>;
}

/** The interaction runtime the tree runs on: the object {@link InteractionRuntimeProvider} was handed. */
export function useInteractionRuntime(): InteractionRuntime {
    const runtime = use(RuntimeContext);
    if (!runtime)
        throw new Error(
            "useInteractionRuntime: render inside an InteractionRuntimeProvider (HostProviders provides one)",
        );
    return runtime;
}
