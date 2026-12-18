// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * SIDC fixtures for the core's tests. Each names the library category it exercises, not the
 * code's structure. Only `.test.ts` files import this module.
 */

/** A single-point unit. */
export const FRIEND_INFANTRY = "11031000001211000000";
/** A unit stored as `10`, which APP-6D also has. */
export const FRIEND_INFANTRY_10 = "10031000001211000000";
/** A single-point control measure (Action Point): a tactical graphic drawn as one icon. */
export const ACTION_POINT = "11032500001301000000";
/** A multipoint control measure (Line of Contact). */
export const LINE_OF_CONTACT = "11032500001402000000";
/** A catalog header (Command and Control Lines): a folder, not a symbol. */
export const HEADER = "11032500001100000000";
/** A well-formed code no table knows. */
export const UNKNOWN = "11032599999999990000";
/** Cyberspace: in 2525D change 1, absent from APP-6D, stored as `10`. */
export const CYBER_10 = "10036000001101000000";
/** Not a SIDC at all — exercises the catch and return-false paths. */
export const GARBAGE = "this-is-not-a-sidc";
