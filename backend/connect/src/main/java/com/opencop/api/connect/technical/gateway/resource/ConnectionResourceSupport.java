// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.resource;

import com.opencop.api.connect.ports.gateway.dataimport.ImportPublisher;
import com.opencop.api.connect.ports.gateway.hostrecord.HostRecordPublisher;
import com.opencop.api.connect.ports.usecase.event.EventHandler;
import com.opencop.api.connect.ports.usecase.file.ConnectionFileStores;
import com.opencop.api.connect.ports.usecase.media.ConnectionMediaStores;
import com.opencop.api.connect.ports.usecase.record.ExtensionRecords;
import com.opencop.api.connect.ports.usecase.task.TaskDispatch;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.ports.gateway.secrets.SecretReader;
import java.util.Objects;
import java.util.UUID;

/**
 * What every connection running here lends its capabilities from.
 *
 * @param secrets reads connections' secret material and their integrations' extension entries
 * @param rawMessages publishes a payload as a message a connection received, under its source
 * @param hostRecords publishes the host's records about a connection's source, the Group Changes a
 *     capability reported and its instructions about the source's imports, in order with what the
 *     connection received
 * @param imports publishes what a capability imports into its connection's source, in order with
 *     what the connection received
 * @param files the files integrations keep on their connections, written under the write guard
 * @param media the media connections keep for their sources, under the upload rules
 * @param records the records integrations' extensions keep, as every host writer writes them
 * @param tasks dispatches connection tasks, as every host dispatcher does
 * @param channel writes on connections' sockets, through the connectors running them
 */
public record ConnectionResourceSupport(
    SecretReader secrets,
    EventHandler<byte[]> rawMessages,
    HostRecordPublisher hostRecords,
    ImportPublisher imports,
    ConnectionFileStores files,
    ConnectionMediaStores media,
    ExtensionRecords records,
    TaskDispatch tasks,
    ChannelWrites channel) {

  public ConnectionResourceSupport {
    Objects.requireNonNull(secrets, "secrets");
    Objects.requireNonNull(rawMessages, "rawMessages");
    Objects.requireNonNull(hostRecords, "hostRecords");
    Objects.requireNonNull(imports, "imports");
    Objects.requireNonNull(files, "files");
    Objects.requireNonNull(media, "media");
    Objects.requireNonNull(records, "records");
    Objects.requireNonNull(tasks, "tasks");
    Objects.requireNonNull(channel, "channel");
  }

  /** The resources of one connection, built as it starts running here. */
  public ConnectionResources forConnection(
      UUID sourceId, IntegrationConnectionSchemaReference integration, ConnectionSpec setup) {
    return new ConnectionResources(sourceId, integration, setup, this);
  }
}
