// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * `@opencop/mil-std-core/editor` — the editor parts the MIL-STD plugins share. A plugin wraps
 * its editor in a `SidcProvider` (the code being edited) and a `MilStdEditorProvider` (its own
 * rules, history, panel preference and strings); nothing here names a plugin, a tool or a
 * translation namespace.
 */
export { MilStdEditorProvider } from "./MilStdEditorContext.tsx";
export type { CodeRefusal, MilStdEditor, MilStdEditorLabels } from "./MilStdEditorContext.tsx";
export { SidcProvider, useSidc } from "./SidcContext.tsx";
export type { SidcProviderProps } from "./SidcContext.tsx";
export { EditorShell } from "./EditorShell.tsx";
export type { EditorShellProps } from "./EditorShell.tsx";
export { HistoryDropdowns } from "./HistoryDropdowns.tsx";
export { Preview } from "./Preview.tsx";
export { SIDCInput } from "./SIDCInput.tsx";
export type { SIDCInputProps } from "./SIDCInput.tsx";
export { createEditorPreferencesStore } from "./editor-preferences.store.ts";
export { MIL_STD_OWN_LABEL_KEYS, milStdChromeLabels } from "./editor-labels.ts";
export type { MilStdChromeLabels, MilStdOwnLabelKey } from "./editor-labels.ts";
export { selectProps } from "./layout.const.ts";
export { EditorField, EditorSection } from "./EditorLayout.tsx";
export { useEditOrigin } from "./edit-origin.hook.ts";
