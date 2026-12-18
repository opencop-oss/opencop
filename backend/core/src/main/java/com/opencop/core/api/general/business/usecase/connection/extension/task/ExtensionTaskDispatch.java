// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension.task;

import com.opencop.core.api.general.business.model.connection.extension.ExtensionScope;
import com.opencop.core.api.general.business.usecase.connection.extension.ExtensionFacilityProvider;
import com.opencop.core.sdk.business.usecase.integration.connection.task.ConnectionTaskDispatcher;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionTasks;

/** Task dispatch, as a managing extension's context lends it. */
public final class ExtensionTaskDispatch implements ExtensionFacilityProvider<ConnectionTasks> {

  private final ConnectionTaskDispatcher dispatcher;

  public ExtensionTaskDispatch(ConnectionTaskDispatcher dispatcher) {
    this.dispatcher = dispatcher;
  }

  @Override
  public ConnectionTasks lend(ExtensionScope scope) {
    return new ConnectionTasksUsecase(scope.sourceId(), scope.integration(), dispatcher);
  }
}
