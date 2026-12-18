// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ComponentType } from "react";
import type { ListLayout, PlacementHint } from "./placement.ts";

/**
 * An HTTP method an extension operation is invoked with. Mirrors `ConnectionExtensionMethod` in
 * `@opencop/api`; this package cannot depend on it, so the two are kept in step by hand.
 */
export type DataSourceExtensionMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * One operation of a connection extension that the viewer may invoke, as the backend lists
 * it. The backend leaves out the operations the viewer may not invoke, so a section offers
 * an action only when its operation is here. Mirrors `ConnectionExtensionOperation` in
 * `@opencop/api`; this package cannot depend on it, so the two are kept in step by hand.
 */
export interface DataSourceExtensionOperation {
    readonly method: DataSourceExtensionMethod;
    /** The operation's path template within its extension, such as `/<resource>/{id}`. */
    readonly path: string;
    /** `READ` or `MANAGE`; kept as the backend sends it. */
    readonly access: string;
}

/** Options for one {@link DataSourceSectionInvoke} call. */
export interface DataSourceSectionInvokeOptions {
    /** Cancels the call, as React Query's `queryFn` context `signal` does on unmount. */
    readonly signal?: AbortSignal;
    /**
     * Query parameters for the call, such as `{ since: "2026-11-19T00:00:00Z" }`. The host
     * encodes each name and value and appends them to the path, so a value may hold any
     * character. Omitted or empty, the call has no query.
     */
    readonly query?: Readonly<Record<string, string>>;
}

/**
 * Calls one operation of the section's extension on its data source, at `path` within the
 * extension (a concrete path such as `/<resource>/<id>`, not a template), and resolves to
 * the parsed JSON answer, or `undefined` when there is none. Rejects with the host's API
 * error: read `status` and `body.code` from it, never test its class.
 *
 * `path` must stay inside the extension: it is one or more `/`-led segments, with no trailing
 * slash, using only ASCII letters, digits and `-._~`. No segment is `.` or `..`, and there is
 * no query, fragment or percent-encoding. Any
 * other path rejects with a `TypeError` before a request is made. Query parameters go in
 * `options.query`, never in `path`. The handle stays the same
 * function while the drawer shows the same data source, so it is safe in effect and memo
 * dependencies.
 */
export type DataSourceSectionInvoke = <T = unknown>(
    method: DataSourceExtensionMethod,
    path: string,
    body?: unknown,
    options?: DataSourceSectionInvokeOptions,
) => Promise<T>;

/** What a data source section receives. */
export interface DataSourceSectionProps {
    /** The data source the drawer shows. */
    readonly sourceId: string;
    /** The operations of the section's extension the viewer may invoke. */
    readonly operations: readonly DataSourceExtensionOperation[];
    /** Calls one of those operations, bound to this data source and the section's extension. */
    readonly invoke: DataSourceSectionInvoke;
}

/**
 * A data source drawer's contributed sections as a list. Each drawer lists its own sections
 * first; its single landmark, the point `extensions`, follows them, since the drawers' own
 * sections differ.
 */
export const DATA_SOURCE_SECTION_LAYOUT = {
    layout: [{ point: "extensions" }],
    defaultHint: { anchor: "extensions", side: "after" },
} as const satisfies ListLayout;

/**
 * A section in a data source's drawer, after the host's own, for the data sources of one
 * integration whose connection offers one extension. The drawer lists the section while
 * it learns which extensions the connection offers, and removes it if the connection turns
 * out not to offer this one; it never adds one late. Sections are listed by
 * {@link DATA_SOURCE_SECTION_LAYOUT}.
 *
 * The component fills the drawer's panel and draws its own heading. A throw from it, or
 * from the icon, renders nothing in its place; the drawer and its other sections keep
 * working.
 */
export interface DataSourceSectionContribution {
    /**
     * Short, unique among the owner's sections; the host stores it as `<ownerId>:<id>`.
     * Other owners name it by its stored id, so it never changes once shipped.
     */
    readonly id: string;
    /** The backend integration whose data sources show the section. */
    readonly integrationId: string;
    /** The connection extension the section needs; shown only while the connection offers it. */
    readonly extensionId: string;
    /** Translation key of the section's name in the drawer's side navigation. */
    readonly labelKey: string;
    /** The section's glyph in the side navigation. */
    readonly icon: ComponentType;
    /** Where the section goes among the contributed ones; after `extensions` when omitted. */
    readonly placement?: PlacementHint;
    readonly Component: ComponentType<DataSourceSectionProps>;
}
