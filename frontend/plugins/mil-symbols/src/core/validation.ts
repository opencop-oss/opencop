// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { validateCode, type ValidationResult } from "@opencop/mil-std-core";
import { symbolEditable } from "./mil-sym-ts";

/**
 * Check a code for the Symbol tool's editor: units, control-measure points and weather points
 * it can edit. A code it draws but does not edit (only milsymbol knows it) is not found here.
 */
export function validateForSymbol(sidc: string): ValidationResult {
    return validateCode(sidc, symbolEditable);
}
