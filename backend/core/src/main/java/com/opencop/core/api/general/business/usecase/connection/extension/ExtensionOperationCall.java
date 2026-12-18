// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension;

import com.opencop.core.api.general.business.policy.connection.extension.ConnectionExtensionFailurePolicy;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionExceptionCodes;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionManagementException;
import com.opencop.core.api.general.ports.usecase.connection.extension.ExtensionResult;
import com.opencop.core.api.general.ports.usecase.connection.extension.InvokeConnectionExtensionCommand;
import com.opencop.core.api.general.ports.usecase.connection.extension.UnreadableExtensionBodyException;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExtensionBody;
import com.opencop.core.sdk.business.registry.integration.connection.extension.OperationContexts;
import com.opencop.core.sdk.business.registry.integration.connection.extension.OperationMatch;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionException;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.event.Level;

/**
 * One call of an extension operation: reads the request body the operation declares, hands it to
 * the handler with the contexts lent for the call, checks the value against the declared response,
 * and turns what the handler throws into the host's answers.
 */
final class ExtensionOperationCall {

  // The invocation's category, so filters set on extension invocations keep matching.
  private static final Logger log = LoggerFactory.getLogger(InvokeConnectionExtensionUsecase.class);

  private final OperationMatch match;
  private final IntegrationConnectionSchemaReference integration;
  private final InvokeConnectionExtensionCommand command;

  ExtensionOperationCall(
      OperationMatch match,
      IntegrationConnectionSchemaReference integration,
      InvokeConnectionExtensionCommand command) {
    this.match = match;
    this.integration = integration;
    this.command = command;
  }

  /**
   * @param contexts lends the call its contexts once its body is read, so a request refused for its
   *     body is lent nothing
   */
  ExtensionResult invoke(Supplier<OperationContexts> contexts) {
    var body = body();
    return handle(contexts.get(), body);
  }

  private Object body() {
    return switch (match.operation().request()) {
      case ExtensionBody.None _ -> null;
      case ExtensionBody.Json<?>(var type) -> {
        try {
          yield command.body().read(type);
        } catch (UnreadableExtensionBodyException _) {
          throw new ConnectionManagementException(ConnectionExceptionCodes.INVALID_REQUEST_BODY);
        }
      }
    };
  }

  private ExtensionResult handle(OperationContexts contexts, Object body) {
    try {
      var value = match.handle(contexts, command.query(), body);
      var response = match.operation().response();
      if (!response.accepts(value)) {
        throw new IllegalStateException(
            "The handler returned no value of its declared response type");
      }
      return new ExtensionResult(response, value);
    } catch (ConnectionExtensionException failure) {
      var error = ConnectionExtensionFailurePolicy.toError(failure);
      logReported(failure, error.getCode());
      throw error;
    } catch (GlobalOpenCopException hostRefusal) {
      // Raised by the host's own gateways the extension called, such as a connection archived
      // during the invocation: already a deliberate answer, so it keeps its status.
      throw hostRefusal;
    } catch (RuntimeException unexpected) {
      log.error(
          "Connection extension operation failed: integration={} extension={} operation={} {}"
              + " sourceId={}",
          integration,
          command.extensionId(),
          match.operation().method(),
          match.operation().path(),
          command.sourceId(),
          unexpected);
      throw new ConnectionManagementException(ConnectionExceptionCodes.EXTENSION_FAILED);
    }
  }

  /**
   * The caller sees only the extension's safe message, so the failure is logged with the cause the
   * extension attached: a remote system's failure for operators, a failure the request caused for
   * debugging only.
   */
  private void logReported(ConnectionExtensionException failure, String code) {
    log.atLevel(ConnectionExtensionFailurePolicy.isUpstream(failure) ? Level.WARN : Level.DEBUG)
        .setCause(failure)
        .log(
            "Connection extension operation reported a failure: integration={} extension={}"
                + " operation={} {} sourceId={} code={}",
            integration,
            command.extensionId(),
            match.operation().method(),
            match.operation().path(),
            command.sourceId(),
            code);
  }
}
