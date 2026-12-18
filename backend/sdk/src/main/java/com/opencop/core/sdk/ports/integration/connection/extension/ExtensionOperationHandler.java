// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.extension;

/**
 * Serves one extension operation, given the context its access lends: a reading context to an
 * {@link ExtensionHandler}, a managing one to a {@link ManagingExtensionHandler}.
 *
 * <p>A handler reaching a remote system sets connect and read timeouts on its own client and
 * reports an expired one as {@link ExtensionFailure#UPSTREAM_TIMEOUT}; the host never interrupts a
 * handler.
 *
 * @param <S> the effective settings type of the connection's schema
 * @param <B> the type of the request body's value, {@link Void} when it takes none
 * @param <R> the type of the response body's value, {@link Void} when it returns none
 */
public sealed interface ExtensionOperationHandler<S, B, R>
    permits ExtensionHandler, ManagingExtensionHandler {}
