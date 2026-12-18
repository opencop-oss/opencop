// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The core's one seam to mil-sym-ts: no other production module in this package imports the
 * library (enforced by `no-restricted-imports`; the contract tests in `__contract__/` test the
 * library itself).
 */
export { convert2525C } from "./convert-2525c";
export { createStandard, renderNotFoundIcon } from "./standard";
export type { ResolvedCode, Standard, StandardOptions } from "./standard";
export type { WrapperIconResult } from "../icon-result";
