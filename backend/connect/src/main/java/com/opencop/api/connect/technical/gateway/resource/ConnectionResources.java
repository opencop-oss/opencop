// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.resource;

import com.opencop.api.connect.ports.gateway.dataimport.ImportPublisher;
import com.opencop.api.connect.ports.gateway.hostrecord.HostRecordPublisher;
import com.opencop.api.connect.ports.usecase.event.EventHandler;
import com.opencop.api.connect.ports.usecase.media.ConnectionMediaStores;
import com.opencop.api.connect.ports.usecase.record.ExtensionRecords;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.StableKeySyntax;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.model.dataimport.ImportInstruction;
import com.opencop.core.sdk.ports.gateway.secrets.SecretReader;
import com.opencop.core.sdk.ports.integration.connection.ConnectionChannel;
import com.opencop.core.sdk.ports.integration.connection.ConnectionIngress;
import com.opencop.core.sdk.ports.integration.connection.ConnectionRefusedException;
import com.opencop.core.sdk.ports.integration.connection.GroupChangeReports;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.TaskKind;
import com.opencop.core.sdk.ports.integration.connection.dataimport.ConnectionImports;
import com.opencop.core.sdk.ports.integration.connection.dataimport.ImportGroupChanges;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionTasks;
import com.opencop.core.sdk.ports.integration.connection.extension.ExtensionSecretEntry;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableConnectionRecords;
import com.opencop.core.sdk.ports.integration.connection.file.WritableConnectionFiles;
import com.opencop.core.sdk.ports.integration.connection.media.ConnectionMedia;
import com.opencop.core.sdk.technical.gateway.secrets.ExtensionSecretEntryPath;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * What Connect lends a running connection's capabilities, built once per connection: the secrets
 * its setup references, its ingress, its channel, its Group Change reports, its imports and the
 * Object Group changes made by import, its source's media, its integration's files, records and
 * extension secret entries, and task dispatch. Each is lent under a {@link Lease}, and refuses once
 * that lease is revoked. Everything here is confined to the connection and its integration.
 */
public final class ConnectionResources {

  private static final String IMPORT_ID = "importId";

  private final UUID sourceId;
  private final IntegrationConnectionSchemaReference integration;
  private final ConnectionSpec setup;
  private final Set<String> referencedSecrets;
  private final SecretReader secrets;
  private final EventHandler<byte[]> rawMessages;
  private final HostRecordPublisher hostRecords;
  private final ImportPublisher imports;
  private final WritableConnectionFiles files;
  private final ConnectionMediaStores media;
  private final ExtensionRecords records;
  private final ConnectionTasks tasks;
  private final ChannelWrites channel;

  ConnectionResources(
      UUID sourceId,
      IntegrationConnectionSchemaReference integration,
      ConnectionSpec setup,
      ConnectionResourceSupport support) {
    this.sourceId = Objects.requireNonNull(sourceId, "sourceId");
    this.integration = Objects.requireNonNull(integration, "integration");
    this.setup = Objects.requireNonNull(setup, "setup");
    this.referencedSecrets = Set.copyOf(setup.secretRefs());
    this.secrets = support.secrets();
    this.rawMessages = support.rawMessages();
    this.hostRecords = support.hostRecords();
    this.imports = support.imports();
    this.files = support.files().of(sourceId, integration.integrationId());
    this.media = support.media();
    this.records = support.records();
    this.tasks = support.tasks().of(sourceId, integration.integrationId());
    this.channel = support.channel();
  }

  public UUID sourceId() {
    return sourceId;
  }

  /** The integration schema version the connection binds to. */
  public IntegrationConnectionSchemaReference integration() {
    return integration;
  }

  /** How the connection reaches its upstream, its secret references included. */
  public ConnectionSpec setup() {
    return setup;
  }

  /** Reads the secret material the connection's setup references; any other ref reads nothing. */
  public SecretReader setupSecrets(Lease lease) {
    return ref -> {
      lease.check();
      return referencedSecrets.contains(ref) ? secrets.read(ref) : null;
    };
  }

  /** Publishes a payload as a message the connection received, under its source. */
  public ConnectionIngress ingress(Lease lease) {
    return payload -> {
      lease.check();
      rawMessages.handle(sourceId, Objects.requireNonNull(payload, "payload"));
    };
  }

  /** Reports Group Changes for the connection, as its integration's. */
  public GroupChangeReports groupChanges(Lease lease) {
    return changes -> {
      lease.check();
      hostRecords.reportGroupChanges(
          sourceId,
          integration.integrationId(),
          List.copyOf(Objects.requireNonNull(changes, "changes")));
    };
  }

  /**
   * Changes the connection's Object Group memberships by import, as its integration's, in order
   * with its messages and imports.
   */
  public ImportGroupChanges importGroupChanges(Lease lease) {
    return new ImportGroupChanges() {
      @Override
      public void join(UUID importId, String groupKey) {
        lease.check();
        hostRecords.instruct(
            sourceId,
            ImportInstruction.join(
                Objects.requireNonNull(importId, IMPORT_ID),
                groupKey,
                integration.integrationId()));
      }

      @Override
      public void leave(UUID importId, String groupKey) {
        lease.check();
        hostRecords.instruct(
            sourceId,
            ImportInstruction.leave(
                Objects.requireNonNull(importId, IMPORT_ID),
                groupKey,
                integration.integrationId()));
      }
    };
  }

  /**
   * Imports into the connection's source, in order with its messages: payloads, and the files its
   * integration keeps on it, acknowledged before it returns.
   */
  public ConnectionImports imports(Lease lease) {
    return (importId, payloads, fileImports) -> {
      lease.check();
      imports.publish(
          sourceId,
          integration.integrationId(),
          Objects.requireNonNull(importId, IMPORT_ID),
          List.copyOf(payloads),
          List.copyOf(fileImports));
    };
  }

  /**
   * Writes the integration's protocol messages on the connection's socket, through the connector
   * running it when each write starts. The access mode does not govern them.
   */
  public ConnectionChannel channel(Lease lease) {
    return payload -> {
      lease.check();
      channel.send(sourceId, Objects.requireNonNull(payload, "payload"));
    };
  }

  /** The files the connection's integration keeps on it, written under the write guard. */
  public WritableConnectionFiles files(Lease lease) {
    return new LeasedFiles(files, lease);
  }

  /**
   * Keeps files as media of the connection's source under the upload rules, and attaches them to
   * its objects through the host's records about it.
   */
  public ConnectionMedia media(Lease lease) {
    return new LeasedMedia(media, hostRecords, sourceId, integration.integrationId(), lease);
  }

  /**
   * The records an extension of the connection's integration keeps on it, written as every host
   * writer writes them.
   *
   * @throws IllegalArgumentException when the identifier is not lowercase kebab-case
   */
  public WritableConnectionRecords records(String extensionId, Lease lease) {
    StableKeySyntax.requireValid(extensionId, "Extension id");
    return new LeasedRecords(records.of(sourceId, integration, extensionId), lease);
  }

  /**
   * The secret entry an extension of the connection's integration keeps on it, to read.
   *
   * @throws IllegalArgumentException when the identifier is not lowercase kebab-case
   */
  public ExtensionSecretEntry secretEntry(String extensionId, Lease lease) {
    StableKeySyntax.requireValid(extensionId, "Extension id");
    var path = ExtensionSecretEntryPath.of(sourceId, integration.integrationId(), extensionId);
    return () -> {
      lease.check();
      var stored = secrets.read(path);
      return stored == null ? Map.of() : Map.copyOf(stored);
    };
  }

  /**
   * Asks for work on the connection, for its integration. A dispatch the host refuses, once the
   * connection is deleted or bound to another integration, throws {@link
   * ConnectionRefusedException}.
   */
  public ConnectionTasks tasks(Lease lease) {
    return new ConnectionTasks() {
      @Override
      public <P extends Record> void dispatch(TaskKind<P> kind, P payload) {
        lease.check();
        tasks.dispatch(kind, payload);
      }
    };
  }
}
