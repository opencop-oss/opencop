// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension;

import com.opencop.core.api.general.business.model.Caller;
import com.opencop.core.api.general.business.model.connection.extension.ExtensionScope;
import com.opencop.core.api.general.ports.gateway.connection.ConnectionIntegrationSettingsGateway;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionExceptionCodes;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionManagementException;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.connection.settings.SettingsResolution;
import com.opencop.core.sdk.business.registry.integration.connection.extension.OperationContexts;
import com.opencop.core.sdk.business.registry.integration.connection.settings.ConnectionSettingsRegistry;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.model.datasource.DataSource;
import com.opencop.core.sdk.model.datasource.KafkaDataSource;
import com.opencop.core.sdk.model.datasource.SocketDataSource;
import com.opencop.core.sdk.ports.gateway.secrets.ConnectionStore;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionContext;
import com.opencop.core.sdk.ports.integration.connection.extension.ManagingExtensionContext;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;

/**
 * Builds what the host lends an extension about a connection, confined to that connection and the
 * extension: its settings, its setup, the secrets that setup references, and the facilities. An
 * invocation and a delete hook differ only in their {@link ExtensionScope}.
 */
public class ExtensionContexts {

  private final ConnectionSettingsRegistry settingsRegistry;
  private final ConnectionIntegrationSettingsGateway settingsGateway;
  private final ConnectionStore connectionStore;
  private final ExtensionFacilities facilities;

  public ExtensionContexts(
      ConnectionSettingsRegistry settingsRegistry,
      ConnectionIntegrationSettingsGateway settingsGateway,
      ConnectionStore connectionStore,
      ExtensionFacilities facilities) {
    this.settingsRegistry = settingsRegistry;
    this.settingsGateway = settingsGateway;
    this.connectionStore = connectionStore;
    this.facilities = facilities;
  }

  /**
   * The contexts of a request to the extension on a live connection: the reading one, which anyone
   * who can see the connection may be lent, and the managing one.
   *
   * @throws ConnectionManagementException when the connection's stored settings no longer resolve
   */
  OperationContexts forInvocation(
      DataSource connection,
      IntegrationConnectionSchemaReference integration,
      String extensionId,
      Caller actor) {
    var setup = setupOf(connection);
    var scope =
        new ExtensionScope(
            connection.id(),
            integration,
            effectiveSettings(connection, integration),
            setup,
            new SetupSecretsUsecase(Set.copyOf(setup.secretRefs()), connectionStore),
            extensionId,
            actor);
    return new ScopedContexts(scope);
  }

  /**
   * Reads now what the connection's extensions need once it is deleted: deleting it removes the
   * secret material its setup referenced, so that material is kept in memory for them.
   *
   * @throws ConnectionManagementException when the connection's stored settings no longer resolve
   */
  DeletedConnection captureBeforeDeletion(
      DataSource connection, IntegrationConnectionSchemaReference integration, Caller actor) {
    var setup = setupOf(connection);
    var refs = Set.copyOf(setup.secretRefs());
    var material = new HashMap<String, Map<String, String>>();
    for (var ref : refs) {
      var stored = connectionStore.read(ref);
      if (stored != null) {
        material.put(ref, Map.copyOf(stored));
      }
    }
    return new DeletedConnection(
        connection,
        integration,
        effectiveSettings(connection, integration),
        setup,
        new SetupSecretsUsecase(refs, Map.copyOf(material)::get),
        actor);
  }

  /** A deleted connection as its extensions see it once the deletion is final. */
  final class DeletedConnection {

    private final DataSource connection;
    private final IntegrationConnectionSchemaReference integration;
    private final Object settings;
    private final ConnectionSpec setup;
    private final SetupSecretsUsecase setupSecrets;
    private final Caller actor;

    private DeletedConnection(
        DataSource connection,
        IntegrationConnectionSchemaReference integration,
        Object settings,
        ConnectionSpec setup,
        SetupSecretsUsecase setupSecrets,
        Caller actor) {
      this.connection = connection;
      this.integration = integration;
      this.settings = settings;
      this.setup = setup;
      this.setupSecrets = setupSecrets;
      this.actor = actor;
    }

    /** What the extension's delete hook is lent: everything to read, nothing to write. */
    ConnectionExtensionContext<Object> contextFor(String extensionId) {
      return new LentExtensionContext(
          new ExtensionScope(
              connection.id(), integration, settings, setup, setupSecrets, extensionId, actor),
          facilities);
    }
  }

  /** The contexts of one scope, each built when an operation asks for it. */
  private final class ScopedContexts implements OperationContexts {

    private final ExtensionScope scope;

    private ScopedContexts(ExtensionScope scope) {
      this.scope = scope;
    }

    @Override
    public ConnectionExtensionContext<Object> reading() {
      return new LentExtensionContext(scope, facilities);
    }

    @Override
    public ManagingExtensionContext<Object> managing() {
      return new LentManagingExtensionContext(scope, facilities);
    }
  }

  /**
   * A connection's setup. Only a connection set up through a transport carries extensions, so
   * {@link ExtensionConnections} offers none on one the host provisions itself.
   */
  private static ConnectionSpec setupOf(DataSource connection) {
    return switch (connection) {
      case SocketDataSource socket -> socket.spec();
      case KafkaDataSource _ ->
          throw new IllegalStateException(
              "A connection the host provisions itself has no setup, and carries no extension");
    };
  }

  /**
   * The settings the connection's extensions run with. Stored overrides that no longer resolve,
   * after a deployment default changed for instance, leave the connection without any.
   */
  private Object effectiveSettings(
      DataSource connection, IntegrationConnectionSchemaReference integration) {
    var schema = settingsRegistry.find(integration).orElseThrow();
    return switch (settingsRegistry.resolve(schema, settingsGateway.find(connection.id()))) {
      case SettingsResolution.Resolved resolved -> resolved.effective();
      case SettingsResolution.Rejected _ ->
          throw new ConnectionManagementException(
              ConnectionExceptionCodes.CONNECTION_SETTINGS_UNRESOLVED);
    };
  }
}
