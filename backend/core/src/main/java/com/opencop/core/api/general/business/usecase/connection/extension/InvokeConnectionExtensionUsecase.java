// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension;

import com.opencop.core.api.general.business.policy.connection.extension.ConnectionExtensionAccessPolicy;
import com.opencop.core.api.general.ports.gateway.authorization.ConnectionAuthorization;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionExceptionCodes;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionManagementException;
import com.opencop.core.api.general.ports.usecase.connection.extension.ExtensionResult;
import com.opencop.core.api.general.ports.usecase.connection.extension.InvokeConnectionExtension;
import com.opencop.core.api.general.ports.usecase.connection.extension.InvokeConnectionExtensionCommand;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.registry.integration.connection.extension.ConnectionExtensionRegistry;
import com.opencop.core.sdk.business.registry.integration.connection.extension.OperationMatch;
import com.opencop.core.sdk.model.datasource.DataSource;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;

/**
 * Serves one request to a connection extension: resolves the connection, checks the caller may see
 * it, that its integration runs here, that the extension answers the request and that the caller
 * may invoke that operation, then makes the {@link ExtensionOperationCall call}.
 *
 * <p>The connection is resolved as {@link ExtensionConnections} describes.
 */
public class InvokeConnectionExtensionUsecase implements InvokeConnectionExtension {

  private static final Logger log = LoggerFactory.getLogger(InvokeConnectionExtensionUsecase.class);

  private final ExtensionConnections extensionConnections;
  private final ConnectionAuthorization authorization;
  private final ConnectionExtensionRegistry extensions;
  private final ExtensionContexts contexts;

  public InvokeConnectionExtensionUsecase(
      ExtensionConnections extensionConnections,
      ConnectionAuthorization authorization,
      ConnectionExtensionRegistry extensions,
      ExtensionContexts contexts) {
    this.extensionConnections = extensionConnections;
    this.authorization = authorization;
    this.extensions = extensions;
    this.contexts = contexts;
  }

  @Override
  public ExtensionResult invoke(InvokeConnectionExtensionCommand command) {
    var connection =
        extensionConnections.readable(
            command.sourceId(), command.actor().userId(), command.actor().globalAdmin());
    var integration =
        extensionConnections
            .availableIntegration(connection)
            .orElseThrow(
                () ->
                    new ConnectionManagementException(
                        ConnectionExceptionCodes.CONNECTION_EXTENSION_NOT_FOUND,
                        command.extensionId()));
    var match = operation(integration, command);
    assertMayInvoke(match, command);
    try {
      var result = invokeOperation(connection, integration, match, command);
      logManaged(match, command, HttpStatus.valueOf(result.status()));
      return result;
    } catch (GlobalOpenCopException refused) {
      logManaged(match, command, refused.getHttpStatus());
      throw refused;
    } catch (RuntimeException unexpected) {
      logManaged(match, command, HttpStatus.INTERNAL_SERVER_ERROR);
      throw unexpected;
    }
  }

  private ExtensionResult invokeOperation(
      DataSource connection,
      IntegrationConnectionSchemaReference integration,
      OperationMatch match,
      InvokeConnectionExtensionCommand command) {
    return new ExtensionOperationCall(match, integration, command)
        .invoke(
            () ->
                contexts.forInvocation(
                    connection, integration, command.extensionId(), command.actor()));
  }

  /**
   * Requires the caller to administer the connection when the operation changes something. A
   * refusal is traced like any other end of such an operation, then answered by the authorization's
   * own refusal.
   */
  private void assertMayInvoke(OperationMatch match, InvokeConnectionExtensionCommand command) {
    if (ConnectionExtensionAccessPolicy.requiresAdministration(match.operation().access())
        && !authorization.isDirectOwnerOrAdmin(
            command.sourceId(), command.actor().userId(), command.actor().globalAdmin())) {
      logManaged(match, command, HttpStatus.FORBIDDEN);
      authorization.assertDirectOwnerOrAdmin(
          command.sourceId(), command.actor().userId(), command.actor().globalAdmin());
    }
  }

  private OperationMatch operation(
      IntegrationConnectionSchemaReference integration, InvokeConnectionExtensionCommand command) {
    var extension =
        extensions
            .find(integration, command.extensionId())
            .orElseThrow(
                () ->
                    new ConnectionManagementException(
                        ConnectionExceptionCodes.CONNECTION_EXTENSION_NOT_FOUND,
                        command.extensionId()));
    return extension
        .match(command.method(), command.path())
        .orElseThrow(
            () ->
                new ConnectionManagementException(
                    ConnectionExceptionCodes.CONNECTION_EXTENSION_OPERATION_NOT_FOUND,
                    command.extensionId(),
                    command.method(),
                    "/" + String.join("/", command.path())));
  }

  /**
   * Operations that change something leave a trace of who invoked them and how it ended, refusals
   * included.
   */
  private static void logManaged(
      OperationMatch match, InvokeConnectionExtensionCommand command, HttpStatus status) {
    if (ConnectionExtensionAccessPolicy.requiresAdministration(match.operation().access())) {
      log.info(
          "Connection extension operation invoked: userId={} sourceId={} extension={} operation={}"
              + " {} status={}",
          command.actor().userId(),
          command.sourceId(),
          command.extensionId(),
          match.operation().method(),
          match.operation().path(),
          status.value());
    }
  }
}
