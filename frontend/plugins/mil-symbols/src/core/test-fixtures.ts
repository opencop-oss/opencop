// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Shared SIDC fixtures for the symbols core's tests. Each constant is chosen to exercise a
 * specific seam or renderer branch — names describe the library category, not the SIDC
 * structure, so tests read naturally.
 *
 * Tree-shaken from production builds (only consumed by `.test.ts` files).
 */

/** Single-point unit symbol. */
export const FRIEND_INFANTRY = "10031000001211000000";

/** Multipoint Control Measure (Light Line): outside the Symbol tool's capability. */
export const LIGHT_LINE = "10032500001102000000";

/** Single-point Control Measure (Action Point): a control-measure point the Symbol tool draws. */
export const ACTION_POINT = "10032500001301000000";

/** Not a SIDC at all — exercises the catch/return-false defensive paths. */
export const GARBAGE = "this-is-not-a-sidc";
