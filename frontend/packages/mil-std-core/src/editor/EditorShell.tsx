// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { CollapsibleSections, ToolEditorShell } from "@opencop/ui";
import type { ReactElement, ReactNode } from "react";
import { HistoryDropdowns } from "./HistoryDropdowns.tsx";
import { useMilStdEditor } from "./MilStdEditorContext.tsx";
import { Preview } from "./Preview.tsx";

export interface EditorShellProps {
    title: string;
    children: ReactNode;
    /** Controls placed in the title bar, before the pin and collapse controls. */
    headerActions?: ReactNode;
    /**
     * Show the code preview under the body and the recents and favorites dropdowns in the title
     * bar. Needs a surrounding `SidcProvider`.
     */
    showPreview?: boolean;
}

/**
 * The plugin's editor panel: `ToolEditorShell` with the plugin's panel labels and auto-hide
 * preference, the history dropdowns in its title bar and the code preview as its footer. The
 * body is in `CollapsibleSections`, so each `Section` in it draws a collapsible header band.
 */
export function EditorShell({
    title,
    children,
    headerActions,
    showPreview = true,
}: EditorShellProps): ReactElement {
    const { autoHide, onAutoHideChange, labels } = useMilStdEditor();

    return (
        <ToolEditorShell
            title={title}
            headerActions={
                <>
                    {headerActions}
                    {showPreview && <HistoryDropdowns />}
                </>
            }
            footer={showPreview ? <Preview /> : undefined}
            autoHide={autoHide}
            onAutoHideChange={onAutoHideChange}
            labels={labels.panel}
        >
            <CollapsibleSections>{children}</CollapsibleSections>
        </ToolEditorShell>
    );
}
