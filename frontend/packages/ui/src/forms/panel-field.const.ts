// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/** The look of a map-panel field label, for labels outside a `PanelField` (a `Field.Label`). */
export const panelLabelProps = { fontSize: "xs", fontWeight: "500", color: "fg.muted" } as const;

/**
 * How far a field's label sits in from its container's edge, lining up with a row's title text
 * (a `PanelCard` header's own padding).
 */
export const PANEL_FIELD_INSET = "1";
