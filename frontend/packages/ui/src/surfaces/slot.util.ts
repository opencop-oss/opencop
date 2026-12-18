// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from "react";

/** Whether a slot was given something to render; `null`, `undefined` and `false` leave it empty. */
export function present(node: ReactNode): boolean {
    return node != null && node !== false;
}
