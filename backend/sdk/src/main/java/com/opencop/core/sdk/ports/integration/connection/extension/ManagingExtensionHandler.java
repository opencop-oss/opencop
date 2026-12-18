// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.extension;

/**
 * Serves an extension operation that manages the connection.
 *
 * @param <S> the effective settings type of the connection's schema
 * @param <B> the type of the request body's value, {@link Void} when it takes none
 * @param <R> the type of the response body's value, {@link Void} when it returns none
 */
@FunctionalInterface
public non-sealed interface ManagingExtensionHandler<S, B, R>
    extends ExtensionOperationHandler<S, B, R> {

  /**
   * @return the response body's value, or null when the operation returns none
   * @throws ConnectionExtensionException when the operation fails in a way the caller should see
   */
  R handle(ManagingExtensionContext<S> context, ExtensionRequest<B> request)
      throws ConnectionExtensionException;
}
