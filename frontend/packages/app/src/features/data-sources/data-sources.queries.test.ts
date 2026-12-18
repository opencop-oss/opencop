// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { ApiError } from "@opencop/api";
import { describe, expect, it } from "vitest";
import { dataSourceQueries } from "./data-sources.queries";

describe("dataSourceQueries.extensions retry", () => {
    const retry = dataSourceQueries.extensions("source-1").retry;
    const shouldRetry = (failureCount: number, error: unknown): boolean => {
        if (typeof retry !== "function") throw new Error("extensions sets no retry rule");
        return retry(failureCount, error as Error);
    };

    it("never retries a refusal, which answers the same on every try", () => {
        expect(shouldRetry(0, new ApiError(409, { code: "INTEGRATION_UNAVAILABLE" }))).toBe(false);
        expect(shouldRetry(0, new ApiError(400, {}))).toBe(false);
    });

    it("retries a timeout or a rate limit, which can clear on the next try", () => {
        expect(shouldRetry(0, new ApiError(408, {}))).toBe(true);
        expect(shouldRetry(0, new ApiError(429, {}))).toBe(true);
        expect(shouldRetry(2, new ApiError(429, {}))).toBe(false);
    });

    it("retries a server or network failure twice", () => {
        expect(shouldRetry(0, new ApiError(500, {}))).toBe(true);
        expect(shouldRetry(1, new TypeError("Failed to fetch"))).toBe(true);
        expect(shouldRetry(2, new ApiError(503, {}))).toBe(false);
    });
});
