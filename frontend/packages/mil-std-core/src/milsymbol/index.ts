// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The core's one seam to milsymbol: no other production module in this package imports the
 * library (enforced by `no-restricted-imports`; the contract tests in `__contract__/` test the
 * library itself).
 */
export { MILSYMBOL_SIZE_PER_PIXEL, milsymbolAccepts, renderMilsymbolIcon } from "./milsymbol";
