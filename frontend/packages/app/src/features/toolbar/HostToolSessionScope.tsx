// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ReactElement, ReactNode } from "react";
import { ToolSessionScope } from "@opencop/tools";
import { useScopedToolSession, useScopedToolSessionRevision } from "./use-tool-session.hook";

/**
 * The host's scoped session for `toolId`, opened to `children`: around a tool's editor,
 * and around a panel that declares the tool whose controls it holds. `children` arrives
 * from a parent that does not re-render on a geometry change, so a revision bump
 * re-renders only what reads the revision.
 */
export function HostToolSessionScope({
    toolId,
    children,
}: {
    toolId: string;
    children: ReactNode;
}): ReactElement {
    const session = useScopedToolSession(toolId);
    const revision = useScopedToolSessionRevision(toolId);
    return (
        <ToolSessionScope session={session} revision={revision}>
            {children}
        </ToolSessionScope>
    );
}
