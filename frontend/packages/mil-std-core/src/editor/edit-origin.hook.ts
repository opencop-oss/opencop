// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";

/**
 * The code `draft` held when this component first saw it: the code an edit started from, for
 * `mergeStoredExtension`. Kept per draft identity, so a new draft starts from its own code;
 * picks that change the draft's code in place do not move it.
 *
 * Assumes only the editor using it changes the draft's code in place, and only through
 * `mergeStoredExtension`. A draft first seen without a code has no positions 21-30 to keep.
 */
export function useEditOrigin(draft: object | null, code: string | undefined): string | undefined {
    const [origin, setOrigin] = useState({ draft, code });
    if (origin.draft !== draft) setOrigin({ draft, code });
    return origin.draft === draft ? origin.code : code;
}
