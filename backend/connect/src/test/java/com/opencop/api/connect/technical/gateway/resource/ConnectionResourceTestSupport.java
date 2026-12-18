// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.resource;

import static org.mockito.Mockito.RETURNS_MOCKS;
import static org.mockito.Mockito.mock;

import com.opencop.api.connect.ports.gateway.dataimport.ImportPublisher;
import com.opencop.api.connect.ports.gateway.hostrecord.HostRecordPublisher;
import com.opencop.api.connect.ports.usecase.connection.ConnectionWrites;
import com.opencop.api.connect.ports.usecase.event.EventHandler;
import com.opencop.api.connect.ports.usecase.file.ConnectionFileStores;
import com.opencop.api.connect.ports.usecase.media.ConnectionMediaStores;
import com.opencop.api.connect.ports.usecase.record.ExtensionRecords;
import com.opencop.api.connect.ports.usecase.task.TaskDispatch;
import com.opencop.core.sdk.ports.gateway.secrets.SecretReader;
import java.time.Duration;

/** What the connections of runtime tests lend their capabilities from. */
public final class ConnectionResourceTestSupport {

  /** How long a test connection's write may run before it restarts. */
  public static final Duration SEND_TIMEOUT = Duration.ofSeconds(5);

  private ConnectionResourceTestSupport() {}

  /**
   * Resources whose connections' capabilities read no secret, publish nothing and report nothing.
   */
  public static ConnectionResourceSupport noResources() {
    return resources(_ -> null, (_, _) -> {}, mock(HostRecordPublisher.class));
  }

  /**
   * Resources reading secrets, publishing payloads and reporting Group Changes as the test says.
   * Their files, records and task dispatch are mocks.
   */
  public static ConnectionResourceSupport resources(
      SecretReader secrets, EventHandler<byte[]> rawMessages, HostRecordPublisher hostRecords) {
    return resources(secrets, rawMessages, hostRecords, mock(ConnectionWrites.class));
  }

  /** The same, writing what is sent on the connections through the test's writes. */
  public static ConnectionResourceSupport resources(
      SecretReader secrets,
      EventHandler<byte[]> rawMessages,
      HostRecordPublisher hostRecords,
      ConnectionWrites writes) {
    return resources(secrets, rawMessages, hostRecords, mock(ImportPublisher.class), writes);
  }

  /** The same, publishing imports through the test's publisher. */
  public static ConnectionResourceSupport resources(
      SecretReader secrets,
      EventHandler<byte[]> rawMessages,
      HostRecordPublisher hostRecords,
      ImportPublisher imports,
      ConnectionWrites writes) {
    return new ConnectionResourceSupport(
        secrets,
        rawMessages,
        hostRecords,
        imports,
        mock(ConnectionFileStores.class, RETURNS_MOCKS),
        mock(ConnectionMediaStores.class),
        mock(ExtensionRecords.class),
        mock(TaskDispatch.class, RETURNS_MOCKS),
        new ChannelWrites(writes, SEND_TIMEOUT));
  }
}
