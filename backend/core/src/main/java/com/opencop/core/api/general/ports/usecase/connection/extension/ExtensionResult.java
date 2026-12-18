// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.usecase.connection.extension;

import com.opencop.core.sdk.business.model.integration.connection.extension.ExtensionResponse;
import java.util.Objects;

/**
 * What an extension operation answered: the response it declares, which gives the status, and the
 * handler's value.
 *
 * @param body the handler's value, which a response without a body leaves unwritten
 */
public record ExtensionResult(ExtensionResponse<?> response, Object body) {

  public ExtensionResult {
    Objects.requireNonNull(response, "response");
  }

  public int status() {
    return response.status();
  }
}
