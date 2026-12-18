// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.resource;

import com.opencop.api.connect.ports.gateway.hostrecord.HostRecordPublisher;
import com.opencop.api.connect.ports.usecase.media.ConnectionMediaStores;
import com.opencop.core.sdk.ports.integration.connection.media.ConnectionMedia;
import com.opencop.core.sdk.ports.integration.connection.media.KeptMedia;
import com.opencop.core.sdk.ports.integration.connection.media.MediaAttachment;
import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * A connection's media, as a context lends it under its lease: kept as media of its source under
 * the upload rules, and attached through the host's records about the source, in order with what
 * the connection published.
 */
final class LeasedMedia implements ConnectionMedia {

  private final ConnectionMediaStores stores;
  private final HostRecordPublisher hostRecords;
  private final UUID sourceId;
  private final UUID integrationId;
  private final Lease lease;

  LeasedMedia(
      ConnectionMediaStores stores,
      HostRecordPublisher hostRecords,
      UUID sourceId,
      UUID integrationId,
      Lease lease) {
    this.stores = stores;
    this.hostRecords = hostRecords;
    this.sourceId = sourceId;
    this.integrationId = integrationId;
    this.lease = lease;
  }

  @Override
  public KeptMedia keep(String filename, InputStream content) throws IOException {
    lease.check();
    return stores.keep(
        sourceId,
        integrationId,
        Objects.requireNonNull(filename, "filename"),
        Objects.requireNonNull(content, "content"));
  }

  /** Attaching nothing sends nothing. */
  @Override
  public void attach(List<MediaAttachment> attachments) {
    lease.check();
    var attached = List.copyOf(Objects.requireNonNull(attachments, "attachments"));
    if (!attached.isEmpty()) {
      hostRecords.reportAttachments(sourceId, integrationId, attached);
    }
  }
}
