// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.socket;

import com.opencop.api.connect.business.connector.ExtensionRecord;
import com.opencop.api.connect.technical.gateway.resource.ConnectionResources;
import com.opencop.api.connect.technical.gateway.resource.Lease;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.connection.extension.ConnectionRecord;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.ports.gateway.secrets.SecretReader;
import com.opencop.core.sdk.ports.integration.connection.ConnectionIngress;
import com.opencop.core.sdk.ports.integration.connection.GroupChangeReports;
import com.opencop.core.sdk.ports.integration.connection.behavior.action.OnConnectActionContext;
import com.opencop.core.sdk.ports.integration.connection.dataimport.ImportGroupChanges;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionRecords;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionTasks;
import com.opencop.core.sdk.ports.integration.connection.extension.ExtensionSecretEntry;
import com.opencop.core.sdk.ports.integration.connection.file.ConnectionFiles;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * What the host lends one connection's on-connect actions: the connection's resources, each attempt
 * under a lease of its own. Once an attempt's {@link Context#lease() lease} is revoked, every
 * facility it lent refuses.
 */
final class OnConnectActionHost {

  private final ConnectionResources resources;

  OnConnectActionHost(ConnectionResources resources) {
    this.resources = Objects.requireNonNull(resources, "resources");
  }

  /**
   * A context for one attempt of an action.
   *
   * @param records the records of the extensions actions read, as the attempt starts with them
   * @param recordsRead the extensions whose records the action declares it reads
   */
  <S> Context<S> context(S settings, List<ExtensionRecord> records, Set<String> recordsRead) {
    return new Context<>(settings, List.copyOf(records), Set.copyOf(recordsRead));
  }

  final class Context<S> implements OnConnectActionContext<S> {

    private final S settings;
    private final List<ExtensionRecord> records;
    private final Set<String> recordsRead;
    private final Lease lease;

    private Context(S settings, List<ExtensionRecord> records, Set<String> recordsRead) {
      this.settings = settings;
      this.records = records;
      this.recordsRead = recordsRead;
      this.lease =
          new Lease("The on-connect action's attempt for connection " + resources.sourceId());
    }

    /** The attempt's lease: revoked once the attempt ends, which stops it. */
    Lease lease() {
      return lease;
    }

    @Override
    public UUID sourceId() {
      return resources.sourceId();
    }

    @Override
    public IntegrationConnectionSchemaReference integration() {
      return resources.integration();
    }

    @Override
    public S settings() {
      return settings;
    }

    @Override
    public ConnectionSpec setup() {
      return resources.setup();
    }

    @Override
    public SecretReader setupSecrets() {
      return resources.setupSecrets(lease);
    }

    /**
     * A declared extension's records as the attempt started with them, which a change to runs the
     * action again; any other's as they are when read.
     */
    @Override
    public ConnectionRecords records(String extensionId) {
      if (!recordsRead.contains(extensionId)) {
        return resources.records(extensionId, lease);
      }
      return new KeptRecords(
          records.stream()
              .filter(kept -> kept.extensionId().equals(extensionId))
              .map(ExtensionRecord::stored)
              .toList(),
          lease);
    }

    @Override
    public ConnectionFiles files() {
      return resources.files(lease);
    }

    @Override
    public ExtensionSecretEntry secretEntry(String extensionId) {
      return resources.secretEntry(extensionId, lease);
    }

    @Override
    public GroupChangeReports groupChanges() {
      return resources.groupChanges(lease);
    }

    @Override
    public ImportGroupChanges importGroupChanges() {
      return resources.importGroupChanges(lease);
    }

    @Override
    public ConnectionIngress ingress() {
      return resources.ingress(lease);
    }

    @Override
    public ConnectionTasks tasks() {
      return resources.tasks(lease);
    }
  }

  /** One extension's records as an attempt was started with them, read under its lease. */
  private static final class KeptRecords implements ConnectionRecords {

    private final List<ConnectionRecord> kept;
    private final Lease lease;

    private KeptRecords(List<ConnectionRecord> kept, Lease lease) {
      this.kept = kept;
      this.lease = lease;
    }

    @Override
    public Optional<ConnectionRecord> get(String collection, String key) {
      lease.check();
      return kept.stream()
          .filter(stored -> stored.collection().equals(collection) && stored.key().equals(key))
          .findFirst();
    }

    @Override
    public List<ConnectionRecord> list(String collection) {
      lease.check();
      return kept.stream().filter(stored -> stored.collection().equals(collection)).toList();
    }
  }
}
