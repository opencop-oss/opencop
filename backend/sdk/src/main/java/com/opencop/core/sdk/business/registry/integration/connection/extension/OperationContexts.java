// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.registry.integration.connection.extension;

import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionContext;
import com.opencop.core.sdk.ports.integration.connection.extension.ManagingExtensionContext;

/**
 * The contexts the host can lend an operation on one connection. An invocation asks for the one its
 * operation's access allows, and only that one is built.
 */
public interface OperationContexts {

  /** The context of an operation that only reads. */
  ConnectionExtensionContext<?> reading();

  /** The context of an operation that manages the connection. */
  ManagingExtensionContext<?> managing();
}
