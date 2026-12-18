// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The ids watchbox registers under. A module of their own, so a panel, a click and a
 * descriptor can name each other without importing each other.
 */

/** The owner id watchbox installs under. Its own query keys start with it. */
export const WATCHBOX_OWNER_ID = "opencop.watchbox";

/** The watchbox tool's descriptor id. */
export const WATCHBOX_TOOL_ID = "watchboxTool";

/** The id watchbox registers its mapbar panel under. */
export const WATCHBOX_PANEL_ID = "watchbox";
