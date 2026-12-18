// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { apiFetch, type FetchOptions } from "../client";

export interface AppMetadata {
    appVersion?: string;
    features?: RuntimeFeatureAvailability[];
    admin?: {
        bff?: {
            revision?: string;
            branch?: string;
            buildDate?: string;
        };
        runtimeFeatures?: RuntimeFeature[];
    };
    /** Absent in builds without licensing support (public source builds). */
    systemLicense?: SystemLicense;
}

/**
 * The installation's system license, as Core reports it on each request.
 *
 * `RESTRICTED` comes with a `reason`. `expiresAt` (ISO-8601 UTC) is present for `VALID` and for
 * `RESTRICTED` / `EXPIRED`. `licenseId` is sent to global admins only, and never for
 * `BUILD_CONFIGURATION`. The backend may add values later, so readers treat an unknown `state` or
 * `reason` as a license problem.
 */
export interface SystemLicense {
    state: "UNRESTRICTED" | "VALID" | "RESTRICTED";
    reason?: SystemLicenseReason;
    expiresAt?: string;
    licenseId?: string;
}

export type SystemLicenseReason = "EXPIRED" | "MISSING" | "INVALID" | "BUILD_CONFIGURATION";

export interface RuntimeFeatureAvailability {
    name: string;
    enabled: boolean;
}

export type RuntimeFeatureAudience =
    | { mode: "NONE" }
    | { mode: "ALL" }
    | { mode: "USER_GROUPS"; userGroupIds: string[] };

export interface RuntimeFeature {
    name: string;
    consumerClass: "BACKEND_ENFORCED" | "FRONTEND_ONLY";
    audience: RuntimeFeatureAudience;
    revision: number;
    updatedAt: string;
}

export async function getAppMetadata(options?: FetchOptions): Promise<AppMetadata> {
    return apiFetch<AppMetadata>("/app-metadata", { signal: options?.signal });
}
