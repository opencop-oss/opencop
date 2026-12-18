// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { apiFetch, type FetchOptions } from "../client";

/**
 * An HTTP method a connection extension operation is invoked with. Kept in step with
 * `DataSourceExtensionMethod` in `@opencop/contributions`, which cannot depend on this package.
 */
export type ConnectionExtensionMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * One operation of an extension that the caller may invoke. Kept in step with
 * `DataSourceExtensionOperation` in `@opencop/contributions`, which cannot depend on this package.
 */
export interface ConnectionExtensionOperation {
    method: ConnectionExtensionMethod;
    /** The path template within the extension, such as `/<resource>/{id}`. */
    path: string;
    /** `READ` for anyone who can see the connection, `MANAGE` for its owner or a global admin. */
    access: "READ" | "MANAGE" | (string & {});
}

/**
 * One extension a connection's integration adds to it, with only the operations the caller
 * may invoke. An extension the caller can invoke nothing of is left out.
 */
export interface ConnectionExtension {
    id: string;
    label: string;
    description: string;
    operations: ConnectionExtensionOperation[];
}

/**
 * GET /v1/connections/{id}/extensions. 404 for a connection the caller cannot see or an
 * archived one; 409 `INTEGRATION_UNAVAILABLE` when this runtime does not run its integration.
 */
export async function getConnectionExtensions(
    connectionId: string,
    options?: FetchOptions,
): Promise<ConnectionExtension[]> {
    return apiFetch<ConnectionExtension[]>(`/connections/${connectionId}/extensions`, {
        signal: options?.signal,
    });
}

/** Options for {@link invokeConnectionExtension}. */
export interface ConnectionExtensionInvokeOptions extends FetchOptions {
    /** Query parameters, encoded here and appended to the path. Omitted or empty, none. */
    query?: Readonly<Record<string, string>>;
}

/**
 * Invoke one operation of a connection's extension, at `path` within it
 * (`/v1/connections/{id}/extensions/{extensionId}{path}`). Resolves to the parsed JSON
 * answer, or `undefined` when there is none; rejects with an `ApiError`.
 */
export async function invokeConnectionExtension<T = unknown>(
    connectionId: string,
    extensionId: string,
    method: ConnectionExtensionMethod,
    path: string,
    body?: unknown,
    options?: ConnectionExtensionInvokeOptions,
): Promise<T> {
    const query = new URLSearchParams(options?.query).toString();
    const search = query ? `?${query}` : "";
    return apiFetch<T>(`/connections/${connectionId}/extensions/${extensionId}${path}${search}`, {
        method,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: options?.signal,
    });
}
