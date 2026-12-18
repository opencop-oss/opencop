// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/** Whether `value` is a string with at least one character. */
export const isNonEmptyString = (value: unknown): value is string =>
    typeof value === "string" && value.length > 0;
